import http.server, json, os, re, socketserver, subprocess, sys, threading, time, urllib.error, urllib.request

WORKER_URL = os.environ.get("AISC_WORKER_URL", "").rstrip("/")
INTERNAL_SECRET = os.environ.get("AISC_INTERNAL_SECRET", "")
AUTH_TOKEN = os.environ.get("AISC_TOKEN", "").strip()
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")
IDLE_SAFETY_SEC = int(os.environ.get("AISC_IDLE_SEC", "300") or "300") + 90

UA = "Mozilla/5.0 (X11; Linux x86_64) AISC-Colab-Agent/2.2"

state = {
    "gpu_name": "GPU", "vram_used_mb": 0, "vram_total_mb": 0,
    "fast_model": "", "chat_model": "", "coder_model": "",
    "max_ctx": {"fast": 131072, "chat": 65536, "coder": 65536},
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
            with urllib.request.urlopen(req, timeout=12) as resp:
                resp.read()
            return
        except Exception as e:
            log(f"HB_ERR attempt={attempt + 1}: {e}")
            time.sleep(0.5)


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


t_boot = time.time()
gn, vu, vt, _ = gpu_stats()
state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = gn, vu, vt
heartbeat("installing", f"Préparation {gn.replace('Tesla ', '')}…", f"Installation parallèle sur {gn} ({vt // 1024} Go VRAM)…", 28)

# 1) Parallel install: cloudflared in background + zstd -> ollama (ollama installer requires zstd first!)
install_errors = []


def inst_cloudflared():
    if not os.path.exists("/usr/local/bin/cloudflared"):
        r = sh("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")
        if r.returncode != 0:
            install_errors.append(f"cloudflared: {r.stdout[-120:]}")


def inst_zstd_then_ollama():
    if not os.path.exists("/usr/bin/zstd"):
        sh("apt-get update -qq && apt-get install -y -qq zstd > /dev/null 2>&1")
    if not os.path.exists("/usr/local/bin/ollama"):
        r = sh("curl -fsSL https://ollama.com/install.sh | sh")
        if r.returncode != 0:
            install_errors.append(f"ollama: {r.stdout[-120:]}")


threads = [threading.Thread(target=fn) for fn in (inst_cloudflared, inst_zstd_then_ollama)]
for t in threads:
    t.start()
for t in threads:
    t.join()

if not os.path.exists("/usr/local/bin/ollama"):
    heartbeat("error", "Échec installation Ollama", "; ".join(install_errors)[:180] or "Binaire ollama introuvable", 0)
    sys.exit(1)

log(f"Install done in {time.time() - t_boot:.1f}s")
heartbeat("starting_ollama", "Démarrage Ollama & Tunnel…", "Flash Attention + KV Cache Q4 (contexte 64K–128K).", 42)

# 2) Start Ollama server
sh("pkill -f 'ollama serve' 2>/dev/null || true")
oenv = os.environ.copy()
oenv["OLLAMA_HOST"] = "127.0.0.1:11434"
oenv["OLLAMA_ORIGINS"] = "*"
oenv["OLLAMA_FLASH_ATTENTION"] = "1"
oenv["OLLAMA_KV_CACHE_TYPE"] = "q4_0"
oenv["OLLAMA_KEEP_ALIVE"] = "5m"
oenv["OLLAMA_MAX_LOADED_MODELS"] = "1"
subprocess.Popen(["ollama", "serve"], env=oenv, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)

# 3) Start VMProxy + cloudflared tunnel IMMEDIATELY in parallel with model pull!
class VMProxy(http.server.BaseHTTPRequestHandler):
    def _auth(self):
        return (not AUTH_TOKEN) or self.headers.get("Authorization", "") == f"Bearer {AUTH_TOKEN}"

    def do_GET(self):
        if not self._auth():
            self.send_response(401)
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
            self.end_headers()
            self.wfile.write(data)
            return
        self._fwd("GET")

    def do_POST(self):
        if not self._auth():
            self.send_response(401)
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
                        with lock:
                            state["last_activity"] = time.time()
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
                with lock:
                    state["active"] = max(0, state["active"] - 1)
                    state["last_activity"] = time.time()

    def log_message(self, *a):
        pass


class ThreadedHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


threading.Thread(target=ThreadedHTTP(("127.0.0.1", 11435), VMProxy).serve_forever, daemon=True).start()

sh("pkill -f cloudflared 2>/dev/null || true")
subprocess.Popen(
    ["cloudflared", "tunnel", "--url", "http://127.0.0.1:11435"],
    stdout=open("/tmp/cf_auto.log", "w"),
    stderr=subprocess.STDOUT,
)


def wait_tunnel():
    for _ in range(45):
        try:
            txt = open("/tmp/cf_auto.log").read()
            m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
            if m:
                state["tunnel_url"] = m.group(0)
                log(f"Tunnel ready: {state['tunnel_url']}")
                return
        except Exception:
            pass
        time.sleep(0.6)


tun_thread = threading.Thread(target=wait_tunnel, daemon=True)
tun_thread.start()

# Wait for Ollama daemon ready
for _ in range(40):
    try:
        urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=2).read()
        break
    except Exception:
        time.sleep(0.35)

# Choose uncensored model tiers based on VRAM
if vt >= 36000:
    state["max_ctx"] = {"fast": 131072, "chat": 131072, "coder": 131072}
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_cands = ["huihui_ai/Qwen3.8-abliterated:27b", "huihui_ai/qwen3.5-abliterated:27b", "huihui_ai/qwen3-abliterated:14b"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/Qwen3.6-abliterated:35b-a3b"]
elif vt >= 20000:
    state["max_ctx"] = {"fast": 131072, "chat": 65536, "coder": 65536}
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_cands = ["huihui_ai/Qwen3.8-abliterated:27b", "huihui_ai/qwen3.5-abliterated:27b", "huihui_ai/qwen3-abliterated:14b"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/Qwen3.6-abliterated:35b-a3b"]
else:
    state["max_ctx"] = {"fast": 65536, "chat": 32768, "coder": 32768}
    fast_cands = ["huihui_ai/qwen3.5-abliterated:9b", "huihui_ai/qwen3-abliterated:8b", "huihui_ai/qwen3-abliterated:4b"]
    chat_cands = ["huihui_ai/qwen3-abliterated:14b"]
    coder_cands = ["huihui_ai/qwen3-abliterated:14b"]


def pull_first(cands, label=None, prog=None):
    for m in cands:
        if label:
            heartbeat("downloading", label, f"Téléchargement rapide de {m.split('/')[-1]} sur {gn.replace('Tesla ', '')}…", prog)
        t0 = time.time()
        r = subprocess.run(["ollama", "pull", m])
        if r.returncode == 0:
            log(f"Pulled {m} in {time.time() - t0:.1f}s")
            return m
    return ""


# 4) FAST-FIRST: pull 9B uncensored (~12-18s on Colab 10Gbps!) so user gets READY in ~30s!
fast_m = pull_first(fast_cands, "Chargement modèle rapide sans filtre…", 65)
if not fast_m:
    heartbeat("error", "Échec téléchargement modèle", "Impossible de télécharger le modèle sans filtre.", 0)
    sys.exit(1)

state["fast_model"] = fast_m
state["chat_model"] = fast_m
state["coder_model"] = fast_m

heartbeat("connecting", "Finalisation du tunnel…", "Connexion HTTPS sécurisée…", 92)
tun_thread.join(timeout=20)
if not state["tunnel_url"]:
    heartbeat("error", "Échec tunnel Cloudflare", "cloudflared n'a pas renvoyé d'URL publique.", 0)
    sys.exit(1)

_, vu, vt, _ = gpu_stats()
state["vram_used_mb"], state["vram_total_mb"] = vu, vt
short_gn = gn.replace("Tesla ", "")
log(f"READY in {time.time() - t_boot:.1f}s! Tunnel={state['tunnel_url']} model={fast_m}")
heartbeat("ready", f"Colab {short_gn} prêt", f"{short_gn} ({vu / 1024:.1f}/{vt / 1024:.1f} Go) · {fast_m.split('/')[-1]} actif (27B/30B en chargement…)", 100)


# 5) Quietly pull flagship heavyweight uncensored models in background without blocking!
def pull_heavy_bg():
    time.sleep(10)
    cm = pull_first(chat_cands)
    if cm:
        state["chat_model"] = cm
        if not coder_cands or coder_cands[0] == cm:
            state["coder_model"] = cm
        heartbeat("ready", f"Colab {short_gn} prêt", f"{short_gn} · {fast_m.split('/')[-1]} + {cm.split('/')[-1]} prêts", 100)
    if coder_cands and coder_cands[0] != cm:
        cd = pull_first(coder_cands)
        if cd:
            state["coder_model"] = cd
            heartbeat("ready", f"Colab {short_gn} prêt", f"{short_gn} · 3 modèles sans filtre actifs (9B + 27B + 30B)", 100)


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
