"""All-in-one Google Colab server with instant status proxy (starts in 3s) + live boot phases."""

import http.server
import json
import os
import re
import socketserver
import subprocess
import threading
import time
import urllib.error
import urllib.request

INITIAL_CU = 197.7
IDLE_TIMEOUT_SEC = 5 * 60  # Auto-shutdown after 5 min idle

state = {
    "phase": "booting",
    "phase_label": "Démarrage Colab…",
    "detail": "Initialisation de l'environnement et détection du GPU…",
    "progress": 5,
    "session_start": time.time(),
    "last_activity": time.time(),
    "active_requests": 0,
    "initial_cu": INITIAL_CU,
    "cu_per_hour": 1.32,
    "idle_timeout_sec": IDLE_TIMEOUT_SEC,
    "gpu_name": "Détection…",
    "vram_total_mb": 0,
    "active_model": "",
}
lock = threading.Lock()


def set_phase(phase: str, label: str, detail: str, progress: int):
    with lock:
        state["phase"] = phase
        state["phase_label"] = label
        state["detail"] = detail
        state["progress"] = progress
    print(f"[{phase.upper()} {progress}%] {label} — {detail}", flush=True)


def run_shell(cmd: str):
    return subprocess.run(cmd, shell=True, check=False)


def trigger_colab_shutdown():
    set_phase("sleeping", "Mise en veille GPU", "Libération du runtime Colab pour économiser vos unités.", 0)
    time.sleep(1.2)
    try:
        from google.colab import runtime
        runtime.unassign()
    except Exception:
        os._exit(0)


def watchdog_loop():
    while True:
        time.sleep(10)
        with lock:
            idle = time.time() - state["last_activity"]
            active = state["active_requests"]
            timeout = state["idle_timeout_sec"]
            phase = state["phase"]
        if phase == "ready" and timeout > 0 and active == 0 and idle >= timeout:
            print("Inactivity timeout reached — terminating Colab runtime.", flush=True)
            trigger_colab_shutdown()
            break


def get_gpu_stats():
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
            timeout=5,
        ).decode().strip().splitlines()[0]
        p = [x.strip() for x in out.split(",")]
        return p[0], int(p[1]), int(p[2]), int(p[3])
    except Exception:
        with lock:
            return state["gpu_name"], 0, state["vram_total_mb"], 0


class WatchdogProxy(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if self.path == "/api/status":
            gname, vused, vtot, gutil = get_gpu_stats()
            now = time.time()
            with lock:
                elapsed_h = (now - state["session_start"]) / 3600.0
                used_cu = elapsed_h * state["cu_per_hour"]
                rem_cu = max(0.0, state["initial_cu"] - used_cu)
                hrs_left = rem_cu / state["cu_per_hour"] if state["cu_per_hour"] > 0 else 0.0
                idle_rem = (
                    max(0, int(state["idle_timeout_sec"] - (now - state["last_activity"])))
                    if (state["idle_timeout_sec"] > 0 and state["phase"] == "ready")
                    else -1
                )
                payload = {
                    "ok": True,
                    "phase": state["phase"],
                    "phase_label": state["phase_label"],
                    "detail": state["detail"],
                    "progress": state["progress"],
                    "gpu_name": gname,
                    "vram_used_mb": vused,
                    "vram_total_mb": vtot,
                    "gpu_util": gutil,
                    "active_model": state["active_model"],
                    "initial_cu": round(state["initial_cu"], 2),
                    "cu_per_hour": state["cu_per_hour"],
                    "used_cu": round(used_cu, 3),
                    "remaining_cu": round(rem_cu, 2),
                    "hours_left": round(hrs_left, 1),
                    "idle_timeout_sec": state["idle_timeout_sec"],
                    "idle_remaining_sec": idle_rem,
                    "active_requests": state["active_requests"],
                }
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self._proxy("GET")

    def do_POST(self):
        if self.path == "/api/shutdown":
            data = json.dumps({"status": "shutting_down"}).encode()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(data)
            threading.Thread(target=trigger_colab_shutdown, daemon=True).start()
            return
        if self.path == "/api/config":
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            with lock:
                if "idle_timeout_sec" in body:
                    state["idle_timeout_sec"] = max(0, int(body["idle_timeout_sec"]))
                    state["last_activity"] = time.time()
                elif "idle_timeout_min" in body:
                    state["idle_timeout_sec"] = max(0, int(float(body["idle_timeout_min"]) * 60))
                    state["last_activity"] = time.time()
                if "remaining_cu" in body:
                    state["initial_cu"] = float(body["remaining_cu"])
                    state["session_start"] = time.time()
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"ok":true}')
            return
        self._proxy("POST")

    def _proxy(self, method):
        is_chat = self.path.startswith("/api/chat") or self.path.startswith("/api/generate")
        if is_chat:
            with lock:
                state["active_requests"] += 1
                state["last_activity"] = time.time()
        try:
            body = self.rfile.read(int(self.headers.get("Content-Length", 0))) if method == "POST" else None
            req = urllib.request.Request(f"http://127.0.0.1:11434{self.path}", data=body, method=method)
            req.add_header("Content-Type", self.headers.get("Content-Type", "application/json"))
            with urllib.request.urlopen(req, timeout=300) as resp:
                self.send_response(resp.status)
                self._cors()
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/x-ndjson"))
                self.end_headers()
                while True:
                    chunk = resp.readline()
                    if not chunk:
                        break
                    if is_chat:
                        with lock:
                            state["last_activity"] = time.time()
                    self.wfile.write(chunk)
                    self.wfile.flush()
        except urllib.error.HTTPError as e:
            self.send_response(e.code)
            self._cors()
            self.end_headers()
            self.wfile.write(e.read())
        except Exception as e:
            self.send_response(502)
            self._cors()
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode())
        finally:
            if is_chat:
                with lock:
                    state["active_requests"] = max(0, state["active_requests"] - 1)
                    state["last_activity"] = time.time()

    def log_message(self, format, *args):
        pass


class ThreadedServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


# 1. Start WatchdogProxy + Cloudflared IMMEDIATELY so the app sees live install/download progress!
if not os.path.exists("/usr/local/bin/cloudflared"):
    run_shell("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")

run_shell("pkill -f cloudflared 2>/dev/null || true")
server = ThreadedServer(("127.0.0.1", 11435), WatchdogProxy)
threading.Thread(target=server.serve_forever, daemon=True).start()
threading.Thread(target=watchdog_loop, daemon=True).start()

subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:11435"],
    stdout=open("/tmp/cf_live.log", "w"),
    stderr=subprocess.STDOUT,
)
url = None
for _ in range(25):
    time.sleep(1)
    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", open("/tmp/cf_live.log").read())
    if m:
        url = m.group(0)
        break
print("=" * 60, flush=True)
print(f"TUNNEL_URL={url}", flush=True)
print("=" * 60, flush=True)


# 2. Run setup in background / main thread while status endpoint reports live progress
set_phase("installing", "Installation des outils…", "Vérification de zstd et Ollama sur la VM Colab.", 20)
if not os.path.exists("/usr/bin/zstd"):
    run_shell("apt-get update -qq && apt-get install -y -qq zstd > /dev/null 2>&1")
if not os.path.exists("/usr/local/bin/ollama"):
    run_shell("curl -fsSL https://ollama.com/install.sh | sh")

set_phase("starting_ollama", "Démarrage d'Ollama…", "Activation Flash Attention + KV Cache Q8.", 35)
run_shell("pkill -f 'ollama serve' 2>/dev/null || true")
env = os.environ.copy()
env["OLLAMA_HOST"] = "127.0.0.1:11434"
env["OLLAMA_ORIGINS"] = "*"
env["OLLAMA_FLASH_ATTENTION"] = "1"
env["OLLAMA_KV_CACHE_TYPE"] = "q8_0"
env["OLLAMA_KEEP_ALIVE"] = "10m"
subprocess.Popen(["ollama", "serve"], env=env, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)
time.sleep(3)

try:
    gpu_line = subprocess.check_output(
        ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"]
    ).decode().strip().splitlines()[0]
    gpu_name_init, vram_str = [p.strip() for p in gpu_line.split(",")]
    vram_mb = int(vram_str)
    cu_rate = 11.77 if "A100" in gpu_name_init else (4.82 if "L4" in gpu_name_init else 1.32)
    with lock:
        state["gpu_name"] = gpu_name_init
        state["vram_total_mb"] = vram_mb
        state["cu_per_hour"] = cu_rate
except Exception:
    gpu_name_init, vram_mb, cu_rate = "Aucun GPU", 0, 0.1
    set_phase("no_gpu", "Aucun GPU détecté", "Ce runtime Colab tourne sans GPU (CPU uniquement).", 0)

candidates = (
    ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/qwen3-abliterated:32b", "huihui_ai/qwen3.5-abliterated:27b"]
    if vram_mb >= 35000
    else (
        ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/qwen3.5-abliterated:27b", "huihui_ai/qwen3-abliterated:14b"]
        if vram_mb >= 20000
        else ["huihui_ai/qwen3.5-abliterated:14b", "huihui_ai/qwen3-abliterated:14b"]
    )
)

chosen_model = None
for m in candidates:
    set_phase("downloading", "Téléchargement du modèle…", f"Récupération de {m} ({gpu_name_init}).", 55)
    if subprocess.run(["ollama", "pull", m]).returncode == 0:
        chosen_model = m
        break

with lock:
    state["active_model"] = chosen_model or ""
    state["last_activity"] = time.time()

if chosen_model:
    set_phase("prewarming", "Pré-chargement en VRAM…", f"Chargement de {chosen_model} sur {gpu_name_init}.", 85)
    try:
        req = urllib.request.Request(
            "http://127.0.0.1:11434/api/generate",
            data=json.dumps({"model": chosen_model, "prompt": "hi", "options": {"num_predict": 1, "num_ctx": 16384}}).encode(),
            headers={"Content-Type": "application/json"},
        )
        urllib.request.urlopen(req, timeout=240).read()
        print("MODEL_PREWARMED=OK", flush=True)
    except Exception as e:
        print(f"PREWARM_WARN={e}", flush=True)

    with lock:
        state["last_activity"] = time.time()
    set_phase("ready", "Serveur prêt", f"{chosen_model} actif sur {gpu_name_init} (veille auto 5 min).", 100)
else:
    set_phase("error", "Échec du modèle", "Impossible de télécharger le modèle sur Colab.", 0)
