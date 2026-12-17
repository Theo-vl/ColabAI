import json, os, subprocess, sys, threading, time, urllib.error, urllib.request

WORKER_URL = os.environ.get("AISC_WORKER_URL", "").rstrip("/")
INTERNAL_SECRET = os.environ.get("AISC_INTERNAL_SECRET", "")
PREFERRED_CTX = int(os.environ.get("AISC_NUM_CTX", "0") or "0")
IDLE_SAFETY_SEC = int(os.environ.get("AISC_IDLE_SEC", "300") or "300") + 120

UA = "Mozilla/5.0 (X11; Linux x86_64) AISC-Colab-Agent/4.1"

state = {
    "gpu_name": "GPU",
    "vram_used_mb": 0,
    "vram_total_mb": 0,
    "fast_model": "",
    "chat_model": "",
    "coder_model": "",
    "puissant_ready": False,
    "max_ctx": {"fast": 32768, "chat": 32768, "coder": 32768},
    "last_activity": time.time(),
}
lock = threading.Lock()
ollama_proc = None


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


boot_stage = {"phase": "installing", "label": "Préparation du serveur…", "detail": "Initialisation…", "progress": 22, "active": True}


def boot_keepalive_loop():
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
set_boot_stage("installing", "Préparation du serveur…", f"Initialisation rapide sur {short_gn}…", 24)
threading.Thread(target=boot_keepalive_loop, daemon=True).start()

# 1) Install Ollama binary (no cloudflared needed — direct authenticated Colab proxy!)
if not os.path.exists("/usr/local/bin/ollama"):
    if not os.path.exists("/usr/bin/zstd"):
        r = sh("DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
        if r.returncode != 0 or not os.path.exists("/usr/bin/zstd"):
            sh("apt-get update -qq && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends zstd > /dev/null 2>&1")
    r = sh("curl -fsSL https://ollama.com/download/ollama-linux-amd64.tar.zst | tar --zstd -xf - -C /usr/local")
    if r.returncode != 0 or not os.path.exists("/usr/local/bin/ollama"):
        r = sh("curl -fsSL https://ollama.com/install.sh | sh")
        if r.returncode != 0 or not os.path.exists("/usr/local/bin/ollama"):
            boot_stage["active"] = False
            heartbeat("error", "Échec installation serveur", (r.stdout or "Ollama introuvable")[-160:], 0)
            sys.exit(1)

log(f"Ollama binary ready in {time.time() - t_boot:.1f}s")
set_boot_stage("starting_ollama", "Démarrage du moteur IA…", "Optimisation mémoire vidéo & accélération GPU…", 44)


def start_ollama():
    global ollama_proc
    sh("pkill -x ollama 2>/dev/null || true")
    time.sleep(0.3)
    oenv = os.environ.copy()
    oenv["OLLAMA_HOST"] = "127.0.0.1:11434"
    oenv["OLLAMA_ORIGINS"] = "*"
    oenv["OLLAMA_FLASH_ATTENTION"] = "1"
    oenv["OLLAMA_KV_CACHE_TYPE"] = "q8_0" if vt >= 20000 else "q4_0"
    oenv["OLLAMA_KEEP_ALIVE"] = "-1"
    # NUM_PARALLEL=1 & MAX_LOADED_MODELS=1 on T4/L4 guarantees 100% GPU VRAM residency (zero CPU spill!)
    oenv["OLLAMA_NUM_PARALLEL"] = "2" if vt >= 36000 else "1"
    oenv["OLLAMA_MAX_LOADED_MODELS"] = "2" if vt >= 36000 else "1"
    ollama_proc = subprocess.Popen(["ollama", "serve"], env=oenv, stdout=open("/tmp/ollama.log", "w"), stderr=subprocess.STDOUT)
    for _ in range(60):
        try:
            urllib.request.urlopen("http://127.0.0.1:11434/api/tags", timeout=1.5).read()
            return True
        except Exception:
            time.sleep(0.25)
    return False


if not start_ollama():
    boot_stage["active"] = False
    heartbeat("error", "Moteur IA indisponible", "Ollama n'a pas démarré sur le GPU.", 0)
    sys.exit(1)

# 2) Verified 100% Uncensored Open-Weight Models (100% GPU-resident ctx!)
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


# 3) Pull & Prewarm Rapide (8B-v2) -> READY IMMEDIATELY (ZERO TUNNEL DELAY!)
fast_m = pull_first(fast_cands, "Chargement du modèle Rapide…", 65)
if not fast_m:
    boot_stage["active"] = False
    heartbeat("error", "Échec chargement modèle", "Impossible de télécharger le modèle Rapide.", 0)
    sys.exit(1)

with lock:
    state["fast_model"] = fast_m
    state["chat_model"] = fast_m
    state["coder_model"] = fast_m

warm_ctx = PREFERRED_CTX if PREFERRED_CTX > 0 else state["max_ctx"]["fast"]
set_boot_stage("prewarming", "Finalisation…", "Mise en mémoire du modèle pour des réponses instantanées…", 86)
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

boot_stage["active"] = False
_, vu, vt, _ = gpu_stats()
with lock:
    state["vram_used_mb"], state["vram_total_mb"] = vu, vt
log(f"READY in {time.time() - t_boot:.1f}s! VRAM={vu}/{vt}MB model={fast_m}")
heartbeat("ready", "Prêt", "Mode Rapide prêt · chargement du mode Puissant en arrière-plan…", 100)


# 4) Quietly pull Puissant (14B-v2) in background
def pull_puissant_bg():
    time.sleep(5)
    pm = pull_first(puissant_cands)
    if pm:
        with lock:
            state["chat_model"] = pm
            state["coder_model"] = pm
            state["puissant_ready"] = True
        _, vu2, vt2, _ = gpu_stats()
        with lock:
            state["vram_used_mb"], state["vram_total_mb"] = vu2, vt2
        heartbeat("ready", "Prêt", "Modes Rapide et Puissant prêts · 100 % sans filtre", 100)
    if coder_cands is not puissant_cands and coder_cands and coder_cands[0] != pm:
        cd = pull_first(coder_cands)
        if cd:
            with lock:
                state["coder_model"] = cd
            heartbeat("ready", "Prêt", "Modes Rapide, Puissant et Code prêts · 100 % sans filtre", 100)


threading.Thread(target=pull_puissant_bg, daemon=True).start()

# 5) Keep Ollama healthy + local backup idle unassign
while True:
    time.sleep(20)
    if ollama_proc and ollama_proc.poll() is not None:
        log("WATCHDOG: ollama exited, restarting...")
        start_ollama()
    try:
        # Touch last_activity if GPU is currently busy (> 15% util)
        _, vu3, vt3, gu = gpu_stats()
        if gu >= 15:
            state["last_activity"] = time.time()
    except Exception:
        pass
    if time.time() - state["last_activity"] >= IDLE_SAFETY_SEC:
        try:
            from google.colab import runtime
            runtime.unassign()
        except Exception:
            pass
        break
