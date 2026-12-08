"""Headless Google Colab GPU bootstrapper (flagship 3-tier uncensored models + max VRAM context + auth tunnel)."""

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

IDLE_SAFETY_SEC = 7 * 60
AUTH_TOKEN = os.environ.get("AISC_TOKEN", "").strip()
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")


def emit(phase: str, label: str, detail: str, progress: int):
    msg = json.dumps({"phase": phase, "label": label, "detail": detail, "progress": progress}, ensure_ascii=False)
    print(f"AISC_PHASE={msg}", flush=True)


def sh(cmd: str):
    return subprocess.run(cmd, shell=True, check=False, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)


# 1. Detect GPU & VRAM
emit("booting", "Détection du GPU…", "Inspection de la carte graphique allouée par Google Colab.", 12)
try:
    gline = subprocess.check_output(
        ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],
        timeout=10,
    ).decode().strip().splitlines()[0]
    gpu_name, vram_str = [x.strip() for x in gline.split(",")]
    vram_mb = int(vram_str)
except Exception as e:
    gpu_name, vram_mb = "CPU", 0
    emit("error", "Aucun GPU détecté", f"Erreur nvidia-smi : {e}", 0)

# 2. Install dependencies (zstd + cloudflared + ollama)
emit("installing", "Installation des outils…", f"Préparation d'Ollama et du tunnel sécurisé sur {gpu_name} ({vram_mb // 1024} Go).", 20)
if not os.path.exists("/usr/bin/zstd"):
    sh("apt-get update -qq && apt-get install -y -qq zstd > /dev/null 2>&1")
if not os.path.exists("/usr/local/bin/cloudflared"):
    sh("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")
if not os.path.exists("/usr/local/bin/ollama"):
    sh("curl -fsSL https://ollama.com/install.sh | sh")

# 3. Start Ollama tuned for MAXIMUM CONTEXT WINDOW
# - OLLAMA_FLASH_ATTENTION=1 : required for quantized KV cache & long context speed
# - OLLAMA_KV_CACHE_TYPE=q4_0 : 4x smaller KV cache vs FP16 -> unlocks 64K-128K+ ctx in 24GB VRAM!
# - OLLAMA_MAX_LOADED_MODELS=1 : dedicates 100% of GPU VRAM to the active model + giant KV cache
emit("starting_ollama", "Démarrage d'Ollama (Max Contexte)…", "Flash Attention + KV Cache Q4 + 100 % VRAM dédiée au contexte long.", 30)
sh("pkill -f 'ollama serve' 2>/dev/null || true")
env = os.environ.copy()
env["OLLAMA_HOST"] = "127.0.0.1:11434"
env["OLLAMA_ORIGINS"] = "*"
env["OLLAMA_FLASH_ATTENTION"] = "1"
env["OLLAMA_KV_CACHE_TYPE"] = "q4_0"
env["OLLAMA_KEEP_ALIVE"] = "5m"
env["OLLAMA_MAX_LOADED_MODELS"] = "1"
subprocess.Popen(["ollama", "serve"], env=env, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)

for _ in range(30):
    try:
        urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=2).read()
        break
    except Exception:
        time.sleep(0.5)

# 4. Select & pull best uncensored models for the detected GPU tier
# 3 tiers:
#   fast  : instant smart chat (9B abliterated, 256K native ctx)
#   chat  : elite general chat + reasoning (Qwen3.8 27B / Qwen3.5 27B abliterated, 262K native ctx)
#   coder : elite coding & autonomous agentic tool-calling (Qwen3-Coder 30B MoE, 256K native ctx)
if vram_mb >= 36000:
    # A100 (40-80 GB): 128K context across the board!
    max_ctx_fast = 131072
    max_ctx_chat = 131072
    max_ctx_coder = 131072
    fast_candidates = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_candidates = [
        "huihui_ai/Qwen3.8-abliterated:27b",
        "huihui_ai/qwen3.5-abliterated:27b",
        "huihui_ai/gemma-4-abliterated:26b",
        "huihui_ai/qwen3-abliterated:32b",
    ]
    coder_candidates = [
        "huihui_ai/qwen3-coder-abliterated:30b",
        "huihui_ai/Qwen3.6-abliterated:35b-a3b",
        "huihui_ai/Qwen3.8-abliterated:27b",
    ]
elif vram_mb >= 20000:
    # L4 (24 GB): 128K on 9B, 64K on 27B/30B (100% GPU-resident with q4_0 KV cache!)
    max_ctx_fast = 131072
    max_ctx_chat = 65536
    max_ctx_coder = 65536
    fast_candidates = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_candidates = [
        "huihui_ai/Qwen3.8-abliterated:27b",
        "huihui_ai/qwen3.5-abliterated:27b",
        "huihui_ai/gemma-4-abliterated:26b",
        "huihui_ai/qwen3-abliterated:14b",
    ]
    coder_candidates = [
        "huihui_ai/qwen3-coder-abliterated:30b",
        "huihui_ai/Qwen3.6-abliterated:35b-a3b",
        "huihui_ai/qwen3-abliterated:14b",
    ]
else:
    # T4 (15 GB): 64K on 9B, 32K on 14B
    max_ctx_fast = 65536
    max_ctx_chat = 32768
    max_ctx_coder = 32768
    fast_candidates = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_candidates = ["huihui_ai/qwen3-abliterated:14b", "huihui_ai/gemma-4-abliterated:12b", "huihui_ai/qwen3.5-abliterated:9b"]
    coder_candidates = ["huihui_ai/qwen3-abliterated:14b", "huihui_ai/qwen3.5-abliterated:9b"]


def pull_first(candidates, label, base_progress):
    for m in candidates:
        emit("downloading", label, f"Récupération de {m} sur {gpu_name}…", base_progress)
        if subprocess.run(["ollama", "pull", m]).returncode == 0:
            return m
    return None


fast_model = pull_first(fast_candidates, "Téléchargement modèle Rapide (9B)…", 42)
chat_model = pull_first(chat_candidates, "Téléchargement modèle Chat & Raisonnement (27B)…", 62)

# Avoid pulling duplicate if coder top choice already equals chat_model
coder_model = None
if coder_candidates and coder_candidates[0] == chat_model:
    coder_model = chat_model
else:
    coder_model = pull_first(coder_candidates, "Téléchargement modèle Code & Agent (30B)…", 80)

chat_model = chat_model or coder_model or fast_model
coder_model = coder_model or chat_model or fast_model
fast_model = fast_model or chat_model or coder_model

# 5. Pre-warm flagship chat model into VRAM at target high context
prewarm_ctx = PREFERRED_CTX if PREFERRED_CTX > 0 else max_ctx_chat
if chat_model:
    emit("prewarming", "Chargement en VRAM (contexte max)…", f"Pré-chargement de {chat_model} ({prewarm_ctx // 1024}K ctx) sur {gpu_name}.", 90)
    try:
        req = urllib.request.Request(
            "http://127.0.0.1:11434/api/generate",
            data=json.dumps({
                "model": chat_model,
                "prompt": "ok",
                "options": {"num_predict": 1, "num_ctx": prewarm_ctx},
            }).encode(),
            headers={"Content-Type": "application/json"},
        )
        urllib.request.urlopen(req, timeout=240).read()
    except Exception:
        pass

# 6. Start authenticated VM proxy on 127.0.0.1:11435 + Cloudflare HTTPS tunnel
vm_state = {"last_activity": time.time(), "active": 0}
vm_lock = threading.Lock()


def vm_safety_watchdog():
    while True:
        time.sleep(15)
        with vm_lock:
            idle = time.time() - vm_state["last_activity"]
            act = vm_state["active"]
        if act == 0 and idle >= IDLE_SAFETY_SEC:
            try:
                from google.colab import runtime
                runtime.unassign()
            except Exception:
                pass
            break


def gpu_stats():
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
            timeout=5,
        ).decode().strip().splitlines()[0]
        p = [x.strip() for x in out.split(",")]
        return p[0], int(p[1]), int(p[2]), int(p[3])
    except Exception:
        return gpu_name, 0, vram_mb, 0


class VMProxy(http.server.BaseHTTPRequestHandler):
    def _authorized(self) -> bool:
        if not AUTH_TOKEN:
            return True
        return self.headers.get("Authorization", "") == f"Bearer {AUTH_TOKEN}"

    def _reject(self):
        self.send_response(401)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"error":"Unauthorized"}')

    def do_GET(self):
        if not self._authorized():
            self._reject()
            return
        if self.path == "/api/vm-stats":
            gn, vu, vt, gu = gpu_stats()
            data = json.dumps({
                "gpu_name": gn,
                "vram_used_mb": vu,
                "vram_total_mb": vt,
                "gpu_util": gu,
                "fast_model": fast_model,
                "chat_model": chat_model,
                "coder_model": coder_model,
                "heavy_model": coder_model,
                "max_ctx": {
                    "fast": max_ctx_fast,
                    "chat": max_ctx_chat,
                    "coder": max_ctx_coder,
                },
            }).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return
        self._fwd("GET")

    def do_POST(self):
        if not self._authorized():
            self._reject()
            return
        self._fwd("POST")

    def _fwd(self, method):
        is_chat = self.path.startswith("/api/chat") or self.path.startswith("/api/generate")
        if is_chat:
            with vm_lock:
                vm_state["active"] += 1
                vm_state["last_activity"] = time.time()
        try:
            body = self.rfile.read(int(self.headers.get("Content-Length", 0))) if method == "POST" else None
            req = urllib.request.Request(f"http://127.0.0.1:11434{self.path}", data=body, method=method)
            req.add_header("Content-Type", self.headers.get("Content-Type", "application/json"))
            with urllib.request.urlopen(req, timeout=360) as resp:
                self.send_response(resp.status)
                self.send_header("Content-Type", resp.headers.get("Content-Type", "application/x-ndjson"))
                self.end_headers()
                while True:
                    ch = resp.readline()
                    if not ch:
                        break
                    if is_chat:
                        with vm_lock:
                            vm_state["last_activity"] = time.time()
                    self.wfile.write(ch)
                    self.wfile.flush()
        except urllib.error.HTTPError as e:
            self.send_response(e.code)
            self.end_headers()
            self.wfile.write(e.read())
        except Exception as e:
            self.send_response(502)
            self.end_headers()
            self.wfile.write(json.dumps({"error": str(e)}).encode())
        finally:
            if is_chat:
                with vm_lock:
                    vm_state["active"] = max(0, vm_state["active"] - 1)
                    vm_state["last_activity"] = time.time()

    def log_message(self, *a):
        pass


class ThreadedHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


try:
    urllib.request.urlopen(
        urllib.request.Request("http://127.0.0.1:11435/api/vm-stats", headers={"Authorization": f"Bearer {AUTH_TOKEN}"}),
        timeout=1,
    ).read()
except Exception:
    threading.Thread(target=ThreadedHTTP(("127.0.0.1", 11435), VMProxy).serve_forever, daemon=True).start()
    threading.Thread(target=vm_safety_watchdog, daemon=True).start()

emit("connecting", "Ouverture du tunnel sécurisé…", "Création d'un tunnel HTTPS protégé par clé secrète de session.", 95)
sh("pkill -f cloudflared 2>/dev/null || true")
subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:11435"],
    stdout=open("/tmp/cf_auto.log", "w"),
    stderr=subprocess.STDOUT,
)
tunnel_url = ""
for _ in range(25):
    time.sleep(1)
    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", open("/tmp/cf_auto.log").read())
    if m:
        tunnel_url = m.group(0)
        break

result = {
    "tunnel_url": tunnel_url,
    "gpu_name": gpu_name,
    "vram_total_mb": vram_mb,
    "fast_model": fast_model,
    "chat_model": chat_model,
    "coder_model": coder_model,
    "heavy_model": coder_model,
    "max_ctx": {
        "fast": max_ctx_fast,
        "chat": max_ctx_chat,
        "coder": max_ctx_coder,
    },
}
emit(
    "ready",
    "Serveur prêt",
    f"{gpu_name} · Chat ({chat_model}) · Code ({coder_model}) · Rapide ({fast_model}) · jusqu'à {max_ctx_chat // 1024}K–{max_ctx_fast // 1024}K ctx",
    100,
)
print(f"AISC_READY={json.dumps(result)}", flush=True)
