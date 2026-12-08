import http.server, json, os, re, socketserver, subprocess, threading, time, urllib.error, urllib.request

WORKER_URL = os.environ.get("AISC_WORKER_URL", "").rstrip("/")
INTERNAL_SECRET = os.environ.get("AISC_INTERNAL_SECRET", "")
AUTH_TOKEN = os.environ.get("AISC_TOKEN", "").strip()
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")
IDLE_SAFETY_SEC = int(os.environ.get("AISC_IDLE_SEC", "300") or "300") + 90

state = {
    "gpu_name": "GPU", "vram_used_mb": 0, "vram_total_mb": 0,
    "fast_model": "", "chat_model": "", "coder_model": "",
    "max_ctx": {"fast": 131072, "chat": 65536, "coder": 65536},
    "tunnel_url": "", "last_activity": time.time(), "active": 0,
}
lock = threading.Lock()

def heartbeat(phase, label, detail, progress, extra=None):
    payload = {
        "phase": phase, "phase_label": label, "detail": detail, "progress": progress,
        "gpu_name": state["gpu_name"], "vram_used_mb": state["vram_used_mb"], "vram_total_mb": state["vram_total_mb"],
        "fast_model": state["fast_model"], "chat_model": state["chat_model"], "coder_model": state["coder_model"],
        "max_ctx": state["max_ctx"], "tunnel_url": state["tunnel_url"], "session_token": AUTH_TOKEN,
    }
    if extra:
        payload.update(extra)
    if not WORKER_URL:
        return
    try:
        req = urllib.request.Request(
            f"{WORKER_URL}/api/internal/heartbeat",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "X-Internal-Secret": INTERNAL_SECRET},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=10).read()
    except Exception:
        pass

def sh(cmd):
    return subprocess.run(cmd, shell=True, check=False, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)

def gpu_stats():
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
            timeout=5,
        ).decode().strip().splitlines()[0]
        p = [x.strip() for x in out.split(",")]
        return p[0], int(p[1]), int(p[2]), int(p[3])
    except Exception:
        return state["gpu_name"], 0, state["vram_total_mb"], 0

heartbeat("booting", "Détection du GPU…", "Inspection du GPU Google Colab Pro…", 18)
gn, vu, vt, _ = gpu_stats()
state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = gn, vu, vt

heartbeat("installing", "Installation d'Ollama…", f"Préparation sur {gn} ({vt // 1024} Go VRAM)…", 28)
if not os.path.exists("/usr/bin/zstd"):
    sh("apt-get update -qq && apt-get install -y -qq zstd > /dev/null 2>&1")
if not os.path.exists("/usr/local/bin/cloudflared"):
    sh("wget -q https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -O /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")
if not os.path.exists("/usr/local/bin/ollama"):
    sh("curl -fsSL https://ollama.com/install.sh | sh")

heartbeat("starting_ollama", "Démarrage d'Ollama…", "Flash Attention + KV Cache Q4 (contexte max 64K–128K).", 38)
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

if vt >= 36000:
    state["max_ctx"] = {"fast": 131072, "chat": 131072, "coder": 131072}
    chat_cands = ["huihui_ai/Qwen3.8-abliterated:27b", "huihui_ai/qwen3.5-abliterated:27b", "huihui_ai/qwen3-abliterated:14b"]
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/Qwen3.6-abliterated:35b-a3b"]
elif vt >= 20000:
    state["max_ctx"] = {"fast": 131072, "chat": 65536, "coder": 65536}
    chat_cands = ["huihui_ai/Qwen3.8-abliterated:27b", "huihui_ai/qwen3.5-abliterated:27b", "huihui_ai/qwen3-abliterated:14b"]
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/Qwen3.6-abliterated:35b-a3b"]
else:
    state["max_ctx"] = {"fast": 65536, "chat": 32768, "coder": 32768}
    chat_cands = ["huihui_ai/qwen3-abliterated:14b", "huihui_ai/qwen3.5-abliterated:9b"]
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:4b"]
    coder_cands = ["huihui_ai/qwen3-abliterated:14b"]

def pull_first(cands, label=None, prog=None):
    for m in cands:
        if label:
            heartbeat("downloading", label, f"Téléchargement de {m} sur {gn}…", prog)
        if subprocess.run(["ollama", "pull", m]).returncode == 0:
            return m
    return ""

# Pull primary flagship chat model FIRST so user can chat quickly!
primary = pull_first(chat_cands, "Téléchargement du modèle IA…", 58)
state["chat_model"] = primary
state["fast_model"] = primary
state["coder_model"] = primary

prewarm_ctx = PREFERRED_CTX if PREFERRED_CTX > 0 else state["max_ctx"]["chat"]
if primary:
    heartbeat("prewarming", "Chargement en VRAM…", f"Chargement de {primary} ({prewarm_ctx // 1024}K ctx)…", 82)
    try:
        req = urllib.request.Request(
            "http://127.0.0.1:11434/api/generate",
            data=json.dumps({"model": primary, "prompt": "ok", "options": {"num_predict": 1, "num_ctx": prewarm_ctx}}).encode(),
            headers={"Content-Type": "application/json"},
        )
        urllib.request.urlopen(req, timeout=240).read()
    except Exception:
        pass

class VMProxy(http.server.BaseHTTPRequestHandler):
    def _auth(self):
        return (not AUTH_TOKEN) or self.headers.get("Authorization", "") == f"Bearer {AUTH_TOKEN}"
    def do_GET(self):
        if not self._auth():
            self.send_response(401); self.end_headers(); return
        if self.path == "/api/vm-stats":
            g, u, t, gu = gpu_stats()
            state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = g, u, t
            data = json.dumps({
                "gpu_name": g, "vram_used_mb": u, "vram_total_mb": t, "gpu_util": gu,
                "fast_model": state["fast_model"], "chat_model": state["chat_model"],
                "coder_model": state["coder_model"], "max_ctx": state["max_ctx"],
            }).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data); return
        self._fwd("GET")
    def do_POST(self):
        if not self._auth():
            self.send_response(401); self.end_headers(); return
        self._fwd("POST")
    def _fwd(self, method):
        is_chat = self.path.startswith("/api/chat") or self.path.startswith("/api/generate")
        if is_chat:
            with lock:
                state["active"] += 1; state["last_activity"] = time.time()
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
                    if not ch: break
                    if is_chat:
                        with lock: state["last_activity"] = time.time()
                    self.wfile.write(ch); self.wfile.flush()
        except urllib.error.HTTPError as e:
            self.send_response(e.code); self.end_headers(); self.wfile.write(e.read())
        except Exception as e:
            self.send_response(502); self.end_headers(); self.wfile.write(json.dumps({"error": str(e)}).encode())
        finally:
            if is_chat:
                with lock:
                    state["active"] = max(0, state["active"] - 1); state["last_activity"] = time.time()
    def log_message(self, *a): pass

class ThreadedHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True; allow_reuse_address = True

threading.Thread(target=ThreadedHTTP(("127.0.0.1", 11435), VMProxy).serve_forever, daemon=True).start()

heartbeat("connecting", "Ouverture du tunnel sécurisé…", "Connexion HTTPS chiffrée vers le cloud…", 94)
sh("pkill -f cloudflared 2>/dev/null || true")
subprocess.Popen(["cloudflared", "tunnel", "--url", "http://127.0.0.1:11435"], stdout=open("/tmp/cf_auto.log", "w"), stderr=subprocess.STDOUT)
for _ in range(30):
    time.sleep(1)
    try:
        m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", open("/tmp/cf_auto.log").read())
        if m:
            state["tunnel_url"] = m.group(0)
            break
    except Exception:
        pass

_, vu, vt, _ = gpu_stats()
state["vram_used_mb"], state["vram_total_mb"] = vu, vt
heartbeat("ready", "Serveur prêt", f"{gn} ({vu / 1024:.1f}/{vt / 1024:.1f} Go) · {state['max_ctx']['chat'] // 1024}K ctx · Prêt", 100)

# Background pull of fast (9B) + coder (30B) models without blocking user!
def pull_extra_models():
    fm = pull_first(fast_cands)
    if fm:
        state["fast_model"] = fm
        heartbeat("ready", "Serveur prêt", f"{gn} · Rapide ({fm.split('/')[-1]}) + Chat prêts", 100)
    if coder_cands and coder_cands[0] != primary:
        cm = pull_first(coder_cands)
        if cm:
            state["coder_model"] = cm
            heartbeat("ready", "Serveur prêt", f"{gn} · 3 modèles actifs (9B + 27B + 30B)", 100)

threading.Thread(target=pull_extra_models, daemon=True).start()

# Keep process alive + VM backup auto-shutdown watchdog
while True:
    time.sleep(20)
    with lock:
        idle = time.time() - state["last_activity"]
        act = state["active"]
    if act == 0 and idle >= IDLE_SAFETY_SEC:
        try:
            from google.colab import runtime
            runtime.unassign()
        except Exception:
            pass
        break
