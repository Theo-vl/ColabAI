import http.server, json, os, re, socketserver, subprocess, sys, threading, time, urllib.error, urllib.request

WORKER_URL = os.environ.get("AISC_WORKER_URL", "").rstrip("/")
INTERNAL_SECRET = os.environ.get("AISC_INTERNAL_SECRET", "")
AUTH_TOKEN = os.environ.get("AISC_TOKEN", "").strip()
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")
IDLE_SAFETY_SEC = int(os.environ.get("AISC_IDLE_SEC", "300") or "300") + 90

UA = "Mozilla/5.0 (X11; Linux x86_64) AISC-Colab-Agent/4.0"

state = {
    "gpu_name": "GPU",
    "vram_used_mb": 0,
    "vram_total_mb": 0,
    "fast_model": "",
    "chat_model": "",
    "coder_model": "",
    "puissant_ready": False,
    "max_ctx": {"fast": 65536, "chat": 65536, "coder": 65536},
    "tunnel_url": "",
    "last_activity": time.time(),
    "active": 0,
}
lock = threading.Lock()
cf_proc = None
ollama_proc = None
oenv = None


def log(msg):
    ts = time.strftime("%H:%M:%S")
    print(f"[{ts}] {msg}", flush=True)


def heartbeat(phase, label, detail, progress, extra=None):
    with lock:
        payload = {
            "phase": phase,
            "phase_label": label,
            "detail": detail,
            "progress": progress,
            "gpu_name": state["gpu_name"],
            "vram_used_mb": state["vram_used_mb"],
            "vram_total_mb": state["vram_total_mb"],
            "fast_model": state["fast_model"],
            "chat_model": state["chat_model"],
            "coder_model": state["coder_model"],
            "puissant_ready": state["puissant_ready"],
            "max_ctx": state["max_ctx"],
            "tunnel_url": state["tunnel_url"],
            "session_token": AUTH_TOKEN,
        }
    if extra:
        payload.update(extra)
    log(f"HB phase={phase} prog={progress}% label={label} detail={detail}")
    if not WORKER_URL:
        return
    for attempt in range(3):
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
            time.sleep(0.6)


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


# HTTP/1.1 Streaming-Safe VMProxy (starts immediately so tunnel binds while Ollama installs!)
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
            with lock:
                state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = g, u, t
                data = json.dumps({
                    "gpu_name": g,
                    "vram_used_mb": u,
                    "vram_total_mb": t,
                    "gpu_util": gu,
                    "fast_model": state["fast_model"],
                    "chat_model": state["chat_model"],
                    "coder_model": state["coder_model"],
                    "puissant_ready": state["puissant_ready"],
                    "max_ctx": state["max_ctx"],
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


boot_stage = {"phase": "installing", "label": "Préparation du serveur…", "detail": "Initialisation…", "progress": 22, "active": True}


def boot_keepalive_loop():
    """Sends a heartbeat every 12s during boot/download so the Worker never thinks a live download stalled."""
    while boot_stage["active"]:
        time.sleep(12)
        if not boot_stage["active"]:
            break
        heartbeat(boot_stage["phase"], boot_stage["label"], boot_stage["detail"], boot_stage["progress"])


def set_boot_stage(phase, label, detail, progress):
    boot_stage.update({"phase": phase, "label": label, "detail": detail, "progress": progress})
    heartbeat(phase, label, detail, progress)


t_boot = time.time()
gn, vu, vt, _ = gpu_stats()
short_gn = gn.replace("Tesla ", "").replace("NVIDIA ", "")
state["gpu_name"], state["vram_used_mb"], state["vram_total_mb"] = gn, vu, vt
set_boot_stage("installing", "Préparation du serveur…", f"Initialisation rapide sur {short_gn}…", 22)
threading.Thread(target=boot_keepalive_loop, daemon=True).start()

# Start local VMProxy IMMEDIATELY so cloudflared can connect in parallel with Ollama install
threading.Thread(target=ThreadedHTTP(("127.0.0.1", 11435), VMProxy).serve_forever, daemon=True).start()

install_errors = []


def start_cloudflared():
    global cf_proc
    if not os.path.exists("/usr/local/bin/cloudflared"):
        r = sh("curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o /usr/local/bin/cloudflared && chmod +x /usr/local/bin/cloudflared")
        if r.returncode != 0:
            install_errors.append(f"cloudflared: {r.stdout[-120:]}")
            return ""
    sh("pkill -x cloudflared 2>/dev/null || true")
    time.sleep(0.3)
    log_path = "/tmp/cf_auto.log"
    cf_proc = subprocess.Popen(
        ["/usr/local/bin/cloudflared", "tunnel", "--protocol", "http2", "--edge-ip-version", "4", "--no-autoupdate", "--url", "http://127.0.0.1:11435"],
        stdout=open(log_path, "w"),
        stderr=subprocess.STDOUT,
    )
    found_url = ""
    # Wait up to 45s for BOTH the URL AND exact "Registered tunnel connection" so we NEVER poison negative DNS cache!
    for _ in range(130):
        try:
            txt = open(log_path).read()
            if not found_url:
                m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
                if m:
                    found_url = m.group(0)
            if found_url and "Registered tunnel connection" in txt:
                time.sleep(3.5)
                with lock:
                    state["tunnel_url"] = found_url
                log(f"Tunnel HTTP2 registered in {time.time() - t_boot:.1f}s: {found_url}")
                return found_url
        except Exception:
            pass
        time.sleep(0.35)
    if found_url:
        with lock:
            state["tunnel_url"] = found_url
        log(f"Tunnel URL found (reg timeout) in {time.time() - t_boot:.1f}s: {found_url}")
        return found_url
    return ""


def start_ollama():
    global ollama_proc, oenv
    sh("pkill -f 'ollama serve' 2>/dev/null || true")
    oenv = os.environ.copy()
    oenv["OLLAMA_HOST"] = "127.0.0.1:11434"
    oenv["OLLAMA_ORIGINS"] = "*"
    oenv["OLLAMA_FLASH_ATTENTION"] = "1"
    oenv["OLLAMA_KV_CACHE_TYPE"] = "q8_0" if vt >= 20000 else "q4_0"
    oenv["OLLAMA_KEEP_ALIVE"] = "-1"
    # CRITICAL v4.0 FIX: NUM_PARALLEL=1 on T4/L4 halves KV-cache VRAM so layers NEVER spill to CPU!
    oenv["OLLAMA_NUM_PARALLEL"] = "2" if vt >= 36000 else "1"
    # Keep 1 model loaded on T4/L4 so switching Rapide <-> Puissant NEVER OOMs or thrashes VRAM!
    oenv["OLLAMA_MAX_LOADED_MODELS"] = "2" if vt >= 36000 else "1"
    ollama_proc = subprocess.Popen(["ollama", "serve"], env=oenv, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)
    for _ in range(60):
        try:
            urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=1.5).read()
            return True
        except Exception:
            time.sleep(0.25)
    return False


def inst_zstd_then_ollama():
    if not os.path.exists("/usr/bin/zstd"):
        r = sh("DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
        if r.returncode != 0 or not os.path.exists("/usr/bin/zstd"):
            sh("apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
    if not os.path.exists("/usr/local/bin/ollama"):
        r = sh("curl -fsSL https://ollama.com/download/ollama-linux-amd64.tar.zst | tar --zstd -xf - -C /usr/local")
        if r.returncode != 0 or not os.path.exists("/usr/local/bin/ollama"):
            r = sh("curl -fsSL https://ollama.com/install.sh | sh")
            if r.returncode != 0:
                install_errors.append(f"ollama: {r.stdout[-120:]}")


tun_thread = threading.Thread(target=start_cloudflared, daemon=True)
ollama_thread = threading.Thread(target=inst_zstd_then_ollama)
tun_thread.start()
ollama_thread.start()
ollama_thread.join()

if not os.path.exists("/usr/local/bin/ollama"):
    heartbeat("error", "Échec installation serveur", "; ".join(install_errors)[:180] or "Binaire Ollama introuvable", 0)
    sys.exit(1)

log(f"Ollama binary ready in {time.time() - t_boot:.1f}s")
set_boot_stage("starting_ollama", "Démarrage du moteur IA…", "Optimisation mémoire vidéo & accélération GPU…", 42)

if not start_ollama():
    heartbeat("error", "Moteur IA indisponible", "Ollama n'a pas démarré sur le GPU.", 0)
    sys.exit(1)

# v4.0 Clean, Zero-OOM, 100% Uncensored Open-Weight Model Roster:
# - T4 (15 Go) & L4 (24 Go): Rapide = 8B-v2 (~5.2 Go), Puissant/Code = 14B-v2 (~9.3 Go, pulls in ~15s, zero OOM!)
# - A100 (40 Go+): Rapide = 8B-v2, Puissant = 30B-A3B MoE, Code = Coder 30B
if vt >= 36000:
    state["max_ctx"] = {"fast": 65536, "chat": 65536, "coder": 65536}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    puissant_cands = ["huihui_ai/qwen3-abliterated:30b-a3b-instruct-2507-q4_K_M", "huihui_ai/qwen3-abliterated:14b-v2"]
    coder_cands = ["huihui_ai/qwen3-coder-abliterated:30b", "huihui_ai/qwen3-abliterated:14b-v2"]
elif vt >= 20000:
    state["max_ctx"] = {"fast": 32768, "chat": 32768, "coder": 32768}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    puissant_cands = ["huihui_ai/qwen3-abliterated:14b-v2", "huihui_ai/qwen3-abliterated:14b"]
    coder_cands = puissant_cands
else:
    # T4 (15 Go VRAM): 16K ctx + q4_0 KV + NUM_PARALLEL=1 guarantees 100% GPU residency (0 CPU spill, 50+ tok/s!)
    state["max_ctx"] = {"fast": 16384, "chat": 16384, "coder": 16384}
    fast_cands = ["huihui_ai/qwen3-abliterated:8b-v2", "huihui_ai/qwen3-abliterated:8b"]
    puissant_cands = ["huihui_ai/qwen3-abliterated:14b-v2", "huihui_ai/qwen3-abliterated:14b"]
    coder_cands = puissant_cands


def pull_first(cands, label=None, prog=None):
    for m in cands:
        if label:
            set_boot_stage("downloading", label, "Téléchargement du modèle sans filtre sur le GPU…", prog)
        t0 = time.time()
        r = subprocess.run(["ollama", "pull", m])
        if r.returncode == 0:
            log(f"Pulled {m} in {time.time() - t0:.1f}s")
            return m
    return ""


# 1) Pull & prewarm Rapide (8B-v2, ~5.2 Go) so FIRST message streams immediately!
fast_m = pull_first(fast_cands, "Chargement du modèle Rapide…", 64)
if not fast_m:
    boot_stage["active"] = False
    heartbeat("error", "Échec chargement modèle", "Impossible de télécharger le modèle Rapide.", 0)
    sys.exit(1)

with lock:
    state["fast_model"] = fast_m
    state["chat_model"] = fast_m
    state["coder_model"] = fast_m

warm_ctx = PREFERRED_CTX if PREFERRED_CTX > 0 else state["max_ctx"]["fast"]
set_boot_stage("prewarming", "Finalisation…", "Mise en mémoire du modèle pour des réponses instantanées…", 84)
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

last_probe_err = ""


def check_tunnel_reachable(url):
    global last_probe_err
    if not url:
        last_probe_err = "empty url"
        return False
    try:
        req = urllib.request.Request(f"{url}/api/vm-stats", headers={"Authorization": f"Bearer {AUTH_TOKEN}", "User-Agent": UA})
        with urllib.request.urlopen(req, timeout=6) as resp:
            last_probe_err = ""
            return resp.status == 200
    except Exception as e:
        last_probe_err = str(e)[:120]
        return False


if not state["tunnel_url"]:
    set_boot_stage("connecting", "Connexion sécurisée…", "Ouverture du lien chiffré vers le serveur…", 94)
    tun_thread.join(timeout=45)
if not state["tunnel_url"]:
    boot_stage["active"] = False
    heartbeat("error", "Échec connexion sécurisée", "Le tunnel Cloudflare n'a pas répondu.", 0)
    sys.exit(1)

# Wait until trycloudflare.com DNS & HTTP2 edge routing returns HTTP 200 before declaring ready!
set_boot_stage("connecting", "Vérification de la connexion…", "Test du tunnel HTTPS (HTTP2)…", 96)
tun_ok = False
for i in range(12):
    if check_tunnel_reachable(state["tunnel_url"]):
        tun_ok = True
        break
    time.sleep(2.0)
if not tun_ok:
    log(f"Tunnel HTTP2 probe failed ({last_probe_err}); restarting cloudflared once...")
    start_cloudflared()
    for i in range(12):
        if check_tunnel_reachable(state["tunnel_url"]):
            tun_ok = True
            break
        time.sleep(2.0)
if not tun_ok:
    boot_stage["active"] = False
    cf_tail = ""
    try:
        cf_tail = open("/tmp/cf_auto.log").read().strip().replace("\n", " | ")[-220:]
    except Exception:
        pass
    heartbeat("error", "Échec tunnel Cloudflare", f"probe={last_probe_err} | {cf_tail}", 0)
    sys.exit(1)

boot_stage["active"] = False
_, vu, vt, _ = gpu_stats()
with lock:
    state["vram_used_mb"], state["vram_total_mb"] = vu, vt
log(f"READY in {time.time() - t_boot:.1f}s! Tunnel={state['tunnel_url']} model={fast_m}")
heartbeat("ready", "Prêt", "Mode Rapide prêt · chargement du mode Puissant en arrière-plan…", 100)


# 2) Quietly pull Puissant (14B-v2 on T4/L4, ~9.3 Go in ~15s) ONLY while idle
def wait_idle_slot():
    for _ in range(45):
        with lock:
            if state["active"] == 0:
                return
        time.sleep(2)


def pull_puissant_bg():
    time.sleep(4)
    wait_idle_slot()
    pm = pull_first(puissant_cands)
    if pm:
        with lock:
            state["chat_model"] = pm
            state["coder_model"] = pm
            state["puissant_ready"] = True
        heartbeat("ready", "Prêt", "Modes Rapide et Puissant prêts · 100 % sans filtre", 100)
    if coder_cands is not puissant_cands and coder_cands and coder_cands[0] != pm:
        wait_idle_slot()
        cd = pull_first(coder_cands)
        if cd:
            with lock:
                state["coder_model"] = cd
            heartbeat("ready", "Prêt", "Modes Rapide, Puissant et Code prêts · 100 % sans filtre", 100)


threading.Thread(target=pull_puissant_bg, daemon=True).start()


# 3) Keep daemon alive + Auto-heal cloudflared/Ollama + Idle auto-shutdown watchdog
bad_tunnel_strikes = 0
last_probe = time.time()

while True:
    time.sleep(15)
    now = time.time()

    # Auto-heal Ollama if it ever crashes
    if ollama_proc and ollama_proc.poll() is not None:
        log("WATCHDOG: ollama crashed, restarting...")
        start_ollama()

    # Auto-heal cloudflared if process died or tunnel became unreachable twice in a row
    need_tunnel_restart = False
    if cf_proc and cf_proc.poll() is not None:
        log("WATCHDOG: cloudflared process exited, restarting...")
        need_tunnel_restart = True
    elif now - last_probe >= 45:
        last_probe = now
        if check_tunnel_reachable(state["tunnel_url"]):
            bad_tunnel_strikes = 0
        else:
            bad_tunnel_strikes += 1
            log(f"WATCHDOG: tunnel probe failed ({bad_tunnel_strikes}/2)")
            if bad_tunnel_strikes >= 2:
                need_tunnel_restart = True

    if need_tunnel_restart:
        bad_tunnel_strikes = 0
        new_url = start_cloudflared()
        if new_url:
            det = "Modes Rapide et Puissant prêts · 100 % sans filtre" if state["puissant_ready"] else "Mode Rapide prêt · reconnexion automatique effectuée"
            heartbeat("ready", "Prêt", det, 100)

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
