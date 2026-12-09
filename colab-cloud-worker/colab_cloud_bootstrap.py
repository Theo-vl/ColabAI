import http.server, json, os, re, socketserver, subprocess, sys, threading, time, urllib.error, urllib.request

WORKER_URL = os.environ.get("AISC_WORKER_URL", "").rstrip("/")
INTERNAL_SECRET = os.environ.get("AISC_INTERNAL_SECRET", "")
AUTH_TOKEN = os.environ.get("AISC_TOKEN", "").strip()
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")
IDLE_SAFETY_SEC = int(os.environ.get("AISC_IDLE_SEC", "300") or "300") + 90

UA = "Mozilla/5.0 (X11; Linux x86_64) AISC-Colab-Agent/3.5"

state = {
    "gpu_name": "GPU", "vram_used_mb": 0, "vram_total_mb": 0,
    "fast_model": "", "chat_model": "", "coder_model": "",
    "max_ctx": {"fast": 65536, "chat": 65536, "coder": 65536},
    "tunnel_url": "", "last_activity": time.time(), "active": 0,
}
lock = threading.Lock()


def log(msg):
    ts = time.strftime("%H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def heartbeat(phase, label, detail, progress, extra=None):
    payload = {
        "phase": phase, "phase_label": label, "detail": detail, "progress": progress,
        "gpu_name": state["gpu_name"], "vram_used_mb": state["vram_used_mb"], "vram_total_mb": state["vram_total_mb"],
        "fast_model": state["fast_model"], "chat_model": state["chat_model"], "coder_model": state["coder_model"],
        "max_ctx": state["max_ctx"], "tunnel_url": state["tunnel_url"], "session_token": AUTH_TOKEN,
    }
    if extra:
        payload.update(extra)
    log(f"HB phase={phase} prog={progress}% label={label} detail={detail}")
    if not WORKER_URL:
        return
    for attempt in range(2):
        try:
            req = urllib.request.Request(
                f"{WORKER_URL}/api/internal/heartbeat",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "X-Internal-Secret": INTERNAL_SECRET,
                    "User-Agent": UA,
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                resp.read()
            return
        except Exception as e:
            log(f"HB_ERR attempt={attempt + 1}: {e}")
            time.sleep(0.4)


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


# HTTP/1.1 Streaming-Safe VMProxy (starts immediately so tunnel can bind while Ollama installs!)
class VMProxy(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _auth(self):
        return (not AUTH_TOKEN) or self.headers.get("Authorization", "") == f"Bearer {AUTH_TOKEN}"

    def _read_body(self):
        te = (self.headers.get("Transfer-Encoding") or "").lower()
        if "chunked" in te:
            chunks = []
            while True:
                line = self.rfile.readline().strip()
                if not line:
                    break
                sz = int(line.split(b";", 1)[0], 16)
                if sz == 0:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(sz))
                self.rfile.readline()
            return b"".join(chunks)
        cl = int(self.headers.get("Content-Length", "0") or "0")
        return self.rfile.read(cl) if cl > 0 else None

    def do_GET(self):
        if not self._auth():
            self.send_response(401)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        if self.path == "/api/vm-stats":
            g, u, t, gu = gpu_stats()
            state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = g, u, t
            data = json.dumps({
                "gpu_name": g, "vram_used_mb": u, "vram_total_mb": t, "gpu_util": gu,
                "fast_model": state["fast_model"], "chat_model": state["chat_model"],
                "coder_model": state["coder_model"], "max_ctx": state["max_ctx"],
            }).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(data)
            return
        self._fwd("GET")

    def do_POST(self):
        if not self._auth():
            self.send_response(401)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self._fwd("POST")

    def _fwd(self, method):
        is_chat = self.path.startswith("/api/chat") or self.path.startswith("/api/generate")
        if is_chat:
            with lock:
                state["active"] += 1
                state["last_activity"] = time.time()
        try:
            body = self._read_body() if method == "POST" else None
            req = urllib.request.Request(f"http://127.0.0.1:11434{self.path}", data=body, method=method)
            req.add_header("Content-Type", self.headers.get("Content-Type", "application/json"))
            with urllib.request.urlopen(req, timeout=360) as resp:
                ctype = resp.headers.get("Content-Type", "application/x-ndjson")
                if is_chat:
                    self.send_response(resp.status)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Transfer-Encoding", "chunked")
                    self.send_header("Cache-Control", "no-cache")
                    self.send_header("Connection", "close")
                    self.end_headers()
                    while True:
                        ch = resp.readline()
                        if not ch:
                            break
                        with lock:
                            state["last_activity"] = time.time()
                        self.wfile.write(f"{len(ch):x}\r\n".encode() + ch + b"\r\n")
                        self.wfile.flush()
                    self.wfile.write(b"0\r\n\r\n")
                    self.wfile.flush()
                else:
                    raw = resp.read()
                    self.send_response(resp.status)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(len(raw)))
                    self.send_header("Connection", "close")
                    self.end_headers()
                    self.wfile.write(raw)
                    self.wfile.flush()
        except urllib.error.HTTPError as e:
            raw = e.read()
            self.send_response(e.code)
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(raw)
        except Exception as e:
            raw = json.dumps({"error": str(e)}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(raw)
        finally:
            if is_chat:
                with lock:
                    state["active"] = max(0, state["active"] - 1)
                    state["last_activity"] = time.time()

    def log_message(self, *a):
        pass


class ThreadedHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


t_boot = time.time()
gn, vu, vt, _ = gpu_stats()
short_gn = gn.replace("Tesla ", "")
state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = gn, vu, vt
heartbeat("installing", f"Préparation {short_gn}…", f"Démarrage ultra-rapide sur {gn} ({vt // 1024} Go VRAM)…", 24)

# Start local VMProxy IMMEDIATELY so cloudflared can connect in parallel with Ollama install!
threading.Thread(target=ThreadedHTTP(("127.0.0.1", 11435), VMProxy).serve_forever, daemon=True).start()

install_errors = []


def start_tunnel_async():
    if not os.path.exists("/usr/local/bin/cloudflared"):
        r = sh("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")
        if r.returncode != 0:
            install_errors.append(f"cloudflared: {r.stdout[-120:]}")
            return
    sh("pkill -f cloudflared 2>/dev/null || true")
    subprocess.Popen(
        ["cloudflared", "tunnel", "--url", "http://127.0.0.1:11435"],
        stdout=open("/tmp/cf_auto.log", "w"),
        stderr=subprocess.STDOUT,
    )
    for _ in range(60):
        try:
            txt = open("/tmp/cf_auto.log").read()
            m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
            if m:
                state["tunnel_url"] = m.group(0)
                log(f"Tunnel ready in {time.time() - t_boot:.1f}s: {state['tunnel_url']}")
                return
        except Exception:
            pass
        time.sleep(0.35)


def inst_zstd_then_ollama():
    if not os.path.exists("/usr/bin/zstd"):
        # Try cached apt first (saves ~8-12s vs apt-get update), fallback to update if needed
        r = sh("DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
        if r.returncode != 0 or not os.path.exists("/usr/bin/zstd"):
            sh("apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
    if not os.path.exists("/usr/local/bin/ollama"):
        # Direct binary extract skips systemd overhead (~5s faster); fallback to official install.sh
        r = sh("curl -fsSL https://ollama.com/download/ollama-linux-amd64.tar.zst | tar --zstd -xf - -C /usr/local")
        if r.returncode != 0 or not os.path.exists("/usr/local/bin/ollama"):
            r = sh("curl -fsSL https://ollama.com/install.sh | sh")
            if r.returncode != 0:
                install_errors.append(f"ollama: {r.stdout[-120:]}")


tun_thread = threading.Thread(target=start_tunnel_async, daemon=True)
ollama_thread = threading.Thread(target=inst_zstd_then_ollama)
tun_thread.start()
ollama_thread.start()
ollama_thread.join()

if not os.path.exists("/usr/local/bin/ollama"):
    heartbeat("error", "Échec installation Ollama", "; ".join(install_errors)[:180] or "Binaire ollama introuvable", 0)
    sys.exit(1)

log(f"Ollama binary ready in {time.time() - t_boot:.1f}s")
heartbeat("starting_ollama", f"Moteur GPU {short_gn}…", "Flash Attention + KV Cache optimisé + Parallélisme actif.", 42)

# 2) Start Ollama server tuned for maximum throughput & KV-cache reuse
sh("pkill -f 'ollama serve' 2>/dev/null || true")
oenv = os.environ.copy()
oenv["OLLAMA_HOST"] = "127.0.0.1:11434"
oenv["OLLAMA_ORIGINS"] = "*"
oenv["OLLAMA_FLASH_ATTENTION"] = "1"
oenv["OLLAMA_KV_CACHE_TYPE"] = "q8_0" if vt >= 22000 else "q4_0"
oenv["OLLAMA_KEEP_ALIVE"] = "-1"
oenv["OLLAMA_NUM_PARALLEL"] = "2"
oenv["OLLAMA_MAX_LOADED_MODELS"] = "2" if vt >= 22000 else "1"
subprocess.Popen(["ollama", "serve"], env=oenv, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)

# Wait for Ollama daemon ready
for _ in range(50):
    try:
        urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=1.5).read()
        break
    except Exception:
        time.sleep(0.25)

# 3) Verified 100% open-weight abliterated models (v2 + MoE 30B-A3B blazing fast on L4/A100!)
#    IMPORTANT: max_ctx["fast"] matches exact prewarm num_ctx so FIRST message has ZERO model reload!
if vt >= 36000:
    state["max_ctx"] = {"fast": 65536, "chat": 131072, "coder": 131072}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    chat_cands = ["huihui_ai/qwen3-abliterated:30b-a3b-instruct-2507-q4_K_M", "huihui_ai/qwen3-abliterated:14b-v2"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/qwen3-abliterated:14b-v2"]
elif vt >= 20000:
    state["max_ctx"] = {"fast": 65536, "chat": 65536, "coder": 65536}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    chat_cands = ["huihui_ai/qwen3-abliterated:30b-a3b-instruct-2507-q4_K_M", "huihui_ai/qwen3-abliterated:14b-v2"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/qwen3-abliterated:14b-v2"]
else:
    state["max_ctx"] = {"fast": 32768, "chat": 32768, "coder": 32768}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    chat_cands = ["huihui_ai/qwen3-abliterated:14b-v2", "huihui_ai/qwen3-abliterated:14b"]
    coder_cands = ["huihui_ai/qwen3-abliterated:14b-v2", "huihui_ai/qwen3-abliterated:14b"]


def pull_first(cands, label=None, prog=None):
    for m in cands:
        if label:
            heartbeat("downloading", label, f"Téléchargement rapide de {m.split('/')[-1]} sur {short_gn}…", prog)
        t0 = time.time()
        r = subprocess.run(["ollama", "pull", m])
        if r.returncode == 0:
            log(f"Pulled {m} in {time.time() - t0:.1f}s")
            return m
    return ""


# 4) Pull fast 8B-v2 abliterated (~5.2 GB) + exact-ctx 1-token prewarm so FIRST message streams in < 0.4s!
fast_m = pull_first(fast_cands, "Chargement modèle Libre 8B-v2…", 64)
if not fast_m:
    heartbeat("error", "Échec téléchargement modèle", "Impossible de télécharger le modèle open-weight abliterated.", 0)
    sys.exit(1)

state["fast_model"] = fast_m
state["chat_model"] = fast_m
state["coder_model"] = fast_m

warm_ctx = PREFERRED_CTX if PREFERRED_CTX > 0 else state["max_ctx"]["fast"]
heartbeat("prewarming", f"Préchauffage VRAM {short_gn}…", f"Verrouillage de {fast_m.split('/')[-1]} ({warm_ctx // 1024}K ctx)…", 84)
try:
    req = urllib.request.Request(
        "http://127.0.0.1:11434/api/chat",
        data=json.dumps({
            "model": fast_m,
            "messages": [{"role": "user", "content": "ok"}],
            "stream": False,
            "think": False,
            "keep_alive": -1,
            "options": {"num_predict": 1, "num_ctx": warm_ctx},
        }).encode(),
        headers={"Content-Type": "application/json"},
    )
    urllib.request.urlopen(req, timeout=75).read()
    log(f"Prewarm OK in {time.time() - t_boot:.1f}s total")
except Exception as e:
    log(f"Prewarm warn: {e}")

if not state["tunnel_url"]:
    heartbeat("connecting", "Finalisation tunnel sécurisé…", "Liaison HTTPS Cloudflare en cours…", 94)
    tun_thread.join(timeout=20)
if not state["tunnel_url"]:
    heartbeat("error", "Échec tunnel Cloudflare", "cloudflared n'a pas renvoyé d'URL publique.", 0)
    sys.exit(1)

_, vu, vt, _ = gpu_stats()
state["vram_used_mb"], state["vram_total_mb"] = vu, vt
log(f"READY in {time.time() - t_boot:.1f}s! Tunnel={state['tunnel_url']} model={fast_m}")
heartbeat("ready", f"Colab {short_gn} Libre prêt", f"{short_gn} ({vu / 1024:.1f}/{vt / 1024:.1f} Go) · {fast_m.split('/')[-1]} chaud (< 0.5 s)", 100)


# 5) Quietly pull flagship MoE 30B-A3B / 14B-v2 abliterated models ONLY while idle
def wait_idle_slot():
    for _ in range(30):
        with lock:
            if state["active"] == 0:
                return
        time.sleep(2)


def pull_heavy_bg():
    time.sleep(6)
    wait_idle_slot()
    cm = pull_first(chat_cands)
    if cm:
        state["chat_model"] = cm
        if not coder_cands or coder_cands[0] == cm:
            state["coder_model"] = cm
        heartbeat("ready", f"Colab {short_gn} Libre prêt", f"{short_gn} · {fast_m.split('/')[-1]} + {cm.split('/')[-1]} prêts", 100)
    if coder_cands and coder_cands[0] != cm:
        wait_idle_slot()
        cd = pull_first(coder_cands)
        if cd:
            state["coder_model"] = cd
            heartbeat("ready", f"Colab {short_gn} Libre prêt", f"{short_gn} · 3 modèles Libres prêts (8B-v2 + 30B-A3B + Coder 30B)", 100)


threading.Thread(target=pull_heavy_bg, daemon=True).start()

# Keep daemon alive + VM backup auto-shutdown watchdog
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
