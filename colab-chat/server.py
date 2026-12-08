"""Autonomous Google Colab Wake-On-Message Orchestrator + 3-Tier Router + Web Search + Friends Sharing + Work IDE Server."""

import difflib
import hmac
import html
import http.cookies
import http.server
import json
import mimetypes
import os
import re
import secrets
import shutil
import socketserver
import subprocess
import sysconfig
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime

PORT = int(os.environ.get("PORT", "8765"))
SESSION_NAME = "aisc"
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BOOTSTRAP_PATH = os.path.join(BASE_DIR, "colab_bootstrap.py")
STATE_FILE = os.path.join(BASE_DIR, "backend_state.json")
LOCAL_CLOUDFLARED = os.path.join(BASE_DIR, "cloudflared.exe")
DEFAULT_WORKSPACE = os.path.abspath(os.path.join(BASE_DIR, ".."))
SKIP_DIRS = {".git", "node_modules", "__pycache__", ".gradle", "build", "dist", ".venv", "venv", ".idea"}

SCRIPTS_DIR = sysconfig.get_path("scripts", "nt_user") or os.path.expanduser(r"~\AppData\Roaming\Python\Python314\Scripts")
COLAB_EXE = os.path.join(SCRIPTS_DIR, "colab.exe")

CODE_KEYWORDS = (
    "code", "script", "site", "html", "css", "javascript", "typescript", "python", "kotlin", "java",
    "sql", "c++", "rust", "react", "vue", "node", "bug", "erreur", "corrige", "debug", "refactor",
    "algorithme", "fonction", "classe", "api", "crée un site", "cree un site", "application",
    "android", "serveur", "regex", "json", "bash", "powershell", "docker", "github", "git ",
)
COMPLEX_CHAT_KEYWORDS = (
    "explique en détail", "analyse", "compare", "étape par étape", "plan", "stratégie",
    "raisonnement", "optimise", "rédige", "redige", "dissertation", "rapport", "résume",
    "resume", "traduis", "architecture", "pourquoi", "comment fonctionne", "avantages",
    "inconvénients", "scénario", "histoire", "démonstration", "math", "physique", "droit",
)


def classify_prompt(payload: dict, space: str) -> str:
    """3-tier adaptive router: 'fast' (9B), 'chat' (27B reasoning), or 'coder' (30B coding/agentic)."""
    if space == "work" or payload.get("tools"):
        return "coder"
    messages = payload.get("messages") or []
    user_msgs = [m.get("content", "") for m in messages if m.get("role") == "user"]
    last_text = (user_msgs[-1] if user_msgs else "").strip()
    low = last_text.lower()

    if "```" in last_text or any(k in low for k in CODE_KEYWORDS):
        return "coder"
    if payload.get("web_search") or "--- " in last_text or "--- Fichier joint" in last_text:
        return "chat"
    if len(last_text) > 150 or "\n" in last_text or len(user_msgs) >= 4:
        return "chat"
    if any(k in low for k in COMPLEX_CHAT_KEYWORDS):
        return "chat"
    return "fast"


def strip_html(raw: str) -> str:
    cleaned = re.sub(r"(?is)<(script|style|noscript|svg|head)[^>]*>.*?</\1>", " ", raw)
    cleaned = re.sub(r"(?is)<br\s*/?>|</p>|</div>|</li>|</tr>|</h[1-6]>", "\n", cleaned)
    cleaned = re.sub(r"(?is)<[^>]+>", " ", cleaned)
    cleaned = html.unescape(cleaned)
    cleaned = re.sub(r"[ \t\r]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def web_search(query: str, max_results: int = 6) -> list[dict]:
    """Keyless live web search via DuckDuckGo HTML endpoint."""
    q = (query or "").strip()
    if not q:
        return []
    url = "https://html.duckduckgo.com/html/?q=" + urllib.parse.quote_plus(q)
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        },
    )
    results = []
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            page = resp.read().decode("utf-8", errors="replace")

        blocks = re.findall(
            r'(?is)<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?(?:<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>(.*?)</div>)',
            page,
        )
        for href, raw_title, snip1, snip2 in blocks:
            target_url = html.unescape(href)
            if "uddg=" in target_url:
                qs = urllib.parse.parse_qs(urllib.parse.urlparse(target_url).query)
                if qs.get("uddg"):
                    target_url = qs["uddg"][0]
            if not target_url.startswith(("http://", "https://")):
                continue
            title = strip_html(raw_title)
            snippet = strip_html(snip1 or snip2 or "")
            if title:
                results.append({"title": title[:160], "url": target_url, "snippet": snippet[:340]})
            if len(results) >= max_results:
                break
    except Exception as e:
        return [{"title": "Erreur recherche web", "url": "", "snippet": str(e)}]
    return results


def fetch_url_text(url: str, max_chars: int = 16000) -> dict:
    u = (url or "").strip()
    if not u.startswith(("http://", "https://")):
        return {"error": "URL invalide (doit commencer par http:// ou https://)."}
    try:
        req = urllib.request.Request(
            u,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
                "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
            },
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read(600_000).decode("utf-8", errors="replace")
        text = strip_html(raw)
        return {"url": u, "length": len(text), "content": text[:max_chars]}
    except Exception as e:
        return {"error": f"Impossible de lire l'URL : {e}"}


def compute_unified_diff(rel_path: str, before: str, after: str) -> tuple[str, int, int]:
    b_lines = before.splitlines(keepends=True)
    a_lines = after.splitlines(keepends=True)
    diff_lines = list(difflib.unified_diff(b_lines, a_lines, fromfile=f"a/{rel_path}", tofile=f"b/{rel_path}", n=3))
    added = sum(1 for ln in diff_lines if ln.startswith("+") and not ln.startswith("+++"))
    removed = sum(1 for ln in diff_lines if ln.startswith("-") and not ln.startswith("---"))
    return "".join(diff_lines)[:14000], added, removed


class PublicTunnelManager:
    """Optional 1-click Cloudflare public HTTPS tunnel so friends can reach this server on PC & Android."""

    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None
        self.url = ""
        self.status = "stopped"
        self.error = ""

    def _find_or_download_cloudflared(self) -> str:
        existing = shutil.which("cloudflared")
        if existing:
            return existing
        if os.path.isfile(LOCAL_CLOUDFLARED):
            return LOCAL_CLOUDFLARED
        dl_url = "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
        urllib.request.urlretrieve(dl_url, LOCAL_CLOUDFLARED)
        return LOCAL_CLOUDFLARED

    def start(self) -> dict:
        with self.lock:
            if self.proc and self.proc.poll() is None and self.url:
                return self.snapshot()
            self.status = "starting"
            self.error = ""
            self.url = ""
        try:
            exe = self._find_or_download_cloudflared()
            log_path = os.path.join(BASE_DIR, "public_tunnel.log")
            log_f = open(log_path, "w", encoding="utf-8", errors="replace")
            proc = subprocess.Popen(
                [exe, "tunnel", "--url", f"http://127.0.0.1:{PORT}"],
                stdout=log_f,
                stderr=subprocess.STDOUT,
            )
            with self.lock:
                self.proc = proc
            found = ""
            for _ in range(25):
                time.sleep(0.8)
                if proc.poll() is not None:
                    break
                try:
                    txt = open(log_path, "r", encoding="utf-8", errors="replace").read()
                    m = re.search(r"https://[a-zA-Z0-9-]+\.trycloudflare\.com", txt)
                    if m:
                        found = m.group(0)
                        break
                except Exception:
                    pass
            with self.lock:
                if found:
                    self.url = found
                    self.status = "running"
                else:
                    self.status = "error"
                    self.error = "Impossible d'obtenir un lien Cloudflare. Vérifiez votre connexion."
                    try:
                        proc.terminate()
                    except Exception:
                        pass
            return self.snapshot()
        except Exception as e:
            with self.lock:
                self.status = "error"
                self.error = str(e)
            return self.snapshot()

    def stop(self) -> dict:
        with self.lock:
            if self.proc and self.proc.poll() is None:
                try:
                    self.proc.terminate()
                except Exception:
                    pass
            self.proc = None
            self.url = ""
            self.status = "stopped"
            self.error = ""
            return self.snapshot()

    def snapshot(self) -> dict:
        with self.lock:
            if self.proc and self.proc.poll() is not None:
                self.status = "stopped"
                self.url = ""
                self.proc = None
            return {"status": self.status, "url": self.url, "error": self.error}


class ColabOrchestrator:
    """Manages headless Google Colab GPU lifecycle: Wake-on-Message, Auth Tunnel, Real Quota, 5-min Auto-Sleep."""

    def __init__(self):
        self.lock = threading.Lock()
        self.wake_lock = threading.Lock()

        self.idle_timeout_sec = 5 * 60
        self.preferred_gpu = "auto"  # auto -> tries L4, then T4
        self.preferred_ctx = 0       # 0 = Auto (max VRAM safe: 64K-128K)
        self.access_password = ""    # optional shared password for remote friends
        self.allow_remote_work = False
        self.github_repo = "Theo-vl/ColabAI"
        self.valid_cookies = set()

        self.phase = "sleeping"
        self.phase_label = "En veille (0.00 CU/h)"
        self.detail = "GPU Google Colab éteint pour économiser vos crédits. Envoyez un message pour le réveiller automatiquement."
        self.progress = 0
        self.latency_ms = None

        self.gpu_name = ""
        self.vram_used_mb = 0
        self.vram_total_mb = 0
        self.fast_model = "huihui_ai/qwen3.5-abliterated:9b"
        self.chat_model = "huihui_ai/Qwen3.8-abliterated:27b"
        self.coder_model = "huihui_ai/qwen3-coder-abliterated:30b"
        self.max_ctx = {"fast": 131072, "chat": 65536, "coder": 65536}
        self.models = []

        self.cu_balance = None
        self.cu_rate = 0.0
        self.active_assignments = 0

        self.last_activity = 0.0
        self.active_requests = 0
        self.tunnel_url = ""
        self.session_token = ""
        self.events = []

        self._load_config()
        self._log("Orchestrateur Colab v2 initialisé (3 modèles + contexte max).")
        threading.Thread(target=self._background_loop, daemon=True).start()

    def _load_config(self):
        try:
            if os.path.isfile(STATE_FILE):
                d = json.loads(open(STATE_FILE, "r", encoding="utf-8").read())
                if isinstance(d.get("idle_timeout_sec"), int):
                    self.idle_timeout_sec = max(0, d["idle_timeout_sec"])
                if d.get("preferred_gpu"):
                    self.preferred_gpu = d["preferred_gpu"]
                if isinstance(d.get("preferred_ctx"), int):
                    self.preferred_ctx = max(0, d["preferred_ctx"])
                if isinstance(d.get("access_password"), str):
                    self.access_password = d["access_password"]
                if isinstance(d.get("github_repo"), str) and d["github_repo"].strip():
                    self.github_repo = d["github_repo"].strip()
        except Exception:
            pass

    def _save_config(self):
        try:
            with open(STATE_FILE, "w", encoding="utf-8") as f:
                json.dump(
                    {
                        "idle_timeout_sec": self.idle_timeout_sec,
                        "preferred_gpu": self.preferred_gpu,
                        "preferred_ctx": self.preferred_ctx,
                        "access_password": self.access_password,
                        "github_repo": self.github_repo,
                    },
                    f,
                    indent=2,
                )
        except Exception:
            pass

    def _log(self, msg: str):
        stamp = datetime.now().strftime("%H:%M:%S")
        self.events.insert(0, f"{stamp} · {msg}")
        self.events = self.events[:25]

    def _set_phase(self, phase: str, label: str, detail: str, progress: int):
        with self.lock:
            changed = self.phase != phase or self.phase_label != label
            self.phase = phase
            self.phase_label = label
            self.detail = detail
            self.progress = progress
            if changed:
                self._log(f"{label}")

    def _run_colab(self, args: list, timeout: int = 90) -> subprocess.CompletedProcess:
        return subprocess.run(
            [COLAB_EXE] + args,
            capture_output=True,
            text=True,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
        )

    def refresh_usage(self):
        try:
            proc = self._run_colab(["usage"], timeout=25)
            out = (proc.stdout or "") + "\n" + (proc.stderr or "")
            m_bal = re.search(r"Current balance:\s*([0-9.]+)", out)
            m_rate = re.search(r"Usage rate:\s*([0-9.]+)", out)
            m_act = re.search(r"Active assignments:\s*(\d+)", out)
            with self.lock:
                if m_bal:
                    self.cu_balance = float(m_bal.group(1))
                if m_rate:
                    self.cu_rate = float(m_rate.group(1))
                if m_act:
                    self.active_assignments = int(m_act.group(1))
        except Exception:
            pass

    def _tunnel_headers(self) -> dict:
        h = {"User-Agent": "AISC-Orchestrator/5.0"}
        if self.session_token:
            h["Authorization"] = f"Bearer {self.session_token}"
        return h

    def _is_tunnel_alive(self) -> bool:
        with self.lock:
            url = self.tunnel_url
        if not url:
            return False
        try:
            t0 = time.perf_counter()
            req = urllib.request.Request(f"{url}/api/vm-stats", headers=self._tunnel_headers(), method="GET")
            with urllib.request.urlopen(req, timeout=5) as r:
                d = json.loads(r.read().decode("utf-8", errors="replace"))
            lat = int((time.perf_counter() - t0) * 1000)
            with self.lock:
                self.latency_ms = lat
                self.gpu_name = d.get("gpu_name") or self.gpu_name
                self.vram_used_mb = int(d.get("vram_used_mb") or 0)
                self.vram_total_mb = int(d.get("vram_total_mb") or 0)
                if d.get("fast_model"):
                    self.fast_model = d["fast_model"]
                if d.get("chat_model"):
                    self.chat_model = d["chat_model"]
                if d.get("coder_model") or d.get("heavy_model"):
                    self.coder_model = d.get("coder_model") or d.get("heavy_model")
                if isinstance(d.get("max_ctx"), dict):
                    self.max_ctx.update(d["max_ctx"])
            return True
        except Exception:
            return False

    def _refresh_models_list(self):
        with self.lock:
            url = self.tunnel_url
        if not url:
            return
        try:
            req = urllib.request.Request(f"{url}/api/tags", headers=self._tunnel_headers(), method="GET")
            with urllib.request.urlopen(req, timeout=8) as r:
                d = json.loads(r.read().decode("utf-8", errors="replace"))
            names = [m.get("name") for m in d.get("models", []) if m.get("name")]
            with self.lock:
                self.models = names
        except Exception:
            pass

    def ensure_ready(self, on_progress=None) -> tuple[bool, str]:
        if self._is_tunnel_alive():
            with self.lock:
                self.last_activity = time.time()
                if self.phase != "ready":
                    self.phase = "ready"
                    self.phase_label = "Serveur prêt"
                    self.progress = 100
            return True, ""

        with self.wake_lock:
            if self._is_tunnel_alive():
                with self.lock:
                    self.last_activity = time.time()
                return True, ""

            def report(phase, label, detail, prog):
                self._set_phase(phase, label, detail, prog)
                if on_progress:
                    try:
                        on_progress(phase, label, detail, prog)
                    except Exception:
                        pass

            report("booting", "Réveil de Google Colab…", "Vérification des sessions GPU actives sur votre compte Colab Pro.", 8)
            sess_proc = self._run_colab(["sessions"], timeout=25)
            sess_out = (sess_proc.stdout or "") + "\n" + (sess_proc.stderr or "")
            has_session = re.search(rf"\b{SESSION_NAME}\b", sess_out) is not None

            if not has_session:
                gpu_order = (
                    ["A100", "L4", "T4"] if self.preferred_gpu == "A100"
                    else (["L4", "T4"] if self.preferred_gpu in ("auto", "L4") else ["T4"])
                )
                allocated_gpu = None
                last_err = ""
                for gpu in gpu_order:
                    report("booting", f"Allocation GPU {gpu}…", f"Demande d'un GPU {gpu} sur Google Colab Pro (sans navigateur).", 14)
                    p = self._run_colab(["new", "-s", SESSION_NAME, "--gpu", gpu], timeout=120)
                    out = ((p.stdout or "") + "\n" + (p.stderr or "")).strip()
                    if p.returncode == 0:
                        allocated_gpu = gpu
                        with self.lock:
                            self.gpu_name = gpu
                        self._log(f"GPU {gpu} alloué avec succès.")
                        break
                    last_err = out[-260:]
                    self._log(f"GPU {gpu} indisponible, essai suivant…")

                if not allocated_gpu:
                    msg = f"Aucun GPU disponible sur Google Colab pour le moment. ({last_err})"
                    report("no_gpu", "Aucun GPU disponible", msg, 0)
                    self.refresh_usage()
                    return False, msg

            session_token = secrets.token_urlsafe(32)
            ready_info = None
            tail_lines = []
            last_rc = 1
            for attempt in range(1, 4):
                report("installing", "Initialisation du serveur IA…", f"Connexion au noyau GPU Colab (essai {attempt}/3)…", 22)
                if attempt > 1:
                    time.sleep(6)
                cmd = [
                    COLAB_EXE, "exec", "-s", SESSION_NAME, "--timeout", "900",
                    "--env", f"AISC_TOKEN={session_token}",
                    "--env", f"AISC_NUM_CTX={self.preferred_ctx}",
                    "-f", BOOTSTRAP_PATH,
                ]
                proc = subprocess.Popen(
                    cmd,
                    stdout=subprocess.PIPE,
                    stderr=subprocess.STDOUT,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                )
                tail_lines = []
                for raw_line in proc.stdout:
                    line = raw_line.strip()
                    if not line:
                        continue
                    tail_lines.append(line)
                    tail_lines = tail_lines[-20:]
                    if line.startswith("AISC_PHASE="):
                        try:
                            p = json.loads(line[len("AISC_PHASE="):])
                            report(p.get("phase", "installing"), p.get("label", "Préparation…"), p.get("detail", ""), int(p.get("progress", 50)))
                        except Exception:
                            pass
                    elif line.startswith("AISC_READY="):
                        try:
                            ready_info = json.loads(line[len("AISC_READY="):])
                        except Exception:
                            pass
                proc.wait(timeout=30)
                last_rc = proc.returncode
                if ready_info or last_rc == 0:
                    break
                joined = " ".join(tail_lines)
                if "ReadTimeout" not in joined and "ConnectionError" not in joined and "502" not in joined and "503" not in joined:
                    break

            if last_rc != 0 and not ready_info:
                err_txt = " | ".join(tail_lines[-3:]) or f"Code {last_rc}"
                report("error", "Erreur démarrage Colab", err_txt[:260], 0)
                return False, err_txt

            if not ready_info or not ready_info.get("tunnel_url"):
                report("error", "Tunnel indisponible", "Colab n'a pas renvoyé d'URL de tunnel valide.", 0)
                return False, "Tunnel Colab introuvable."

            with self.lock:
                self.tunnel_url = ready_info["tunnel_url"]
                self.session_token = session_token
                self.gpu_name = ready_info.get("gpu_name") or self.gpu_name
                self.vram_total_mb = int(ready_info.get("vram_total_mb") or 0)
                if ready_info.get("fast_model"):
                    self.fast_model = ready_info["fast_model"]
                if ready_info.get("chat_model"):
                    self.chat_model = ready_info["chat_model"]
                if ready_info.get("coder_model") or ready_info.get("heavy_model"):
                    self.coder_model = ready_info.get("coder_model") or ready_info.get("heavy_model")
                if isinstance(ready_info.get("max_ctx"), dict):
                    self.max_ctx.update(ready_info["max_ctx"])

            report("connecting", "Vérification du tunnel sécurisé…", "Validation de la connexion protégée par clé de session.", 96)
            tunnel_ok = False
            for _ in range(15):
                if self._is_tunnel_alive():
                    tunnel_ok = True
                    break
                time.sleep(1)

            if not tunnel_ok:
                report("error", "Tunnel injoignable", "Le tunnel HTTPS n'a pas répondu à temps.", 0)
                return False, "Tunnel HTTPS injoignable."

            self._refresh_models_list()
            self.refresh_usage()
            with self.lock:
                self.last_activity = time.time()
                g = self.gpu_name or "GPU"
                v_used = self.vram_used_mb / 1024.0
                v_tot = self.vram_total_mb / 1024.0
                ctx_k = (self.preferred_ctx or self.max_ctx.get("chat", 65536)) // 1024
                det = f"{g} ({v_used:.1f}/{v_tot:.1f} Go VRAM) · Contexte {ctx_k}K · Veille auto {self.idle_timeout_sec // 60} min."
            report("ready", "Serveur prêt", det, 100)
            return True, ""

    def sleep_now(self, reason: str = "Arrêt manuel du GPU"):
        with self.wake_lock:
            self._set_phase("sleeping", "Mise en veille GPU…", f"{reason} — libération du runtime Colab…", 0)
            try:
                self._run_colab(["stop", "-s", SESSION_NAME], timeout=30)
                self._run_colab(["stop", "--all"], timeout=30)
            except Exception:
                pass
            with self.lock:
                self.tunnel_url = ""
                self.session_token = ""
                self.latency_ms = None
                self.vram_used_mb = 0
                self.gpu_name = ""
                self.models = []
                self.last_activity = 0.0
            self.refresh_usage()
            self._set_phase(
                "sleeping",
                "En veille (0.00 CU/h)",
                f"{reason}. GPU Google Colab coupé. Envoyez un message pour le réveiller automatiquement.",
                0,
            )

    def update_config(self, idle_min=None, preferred_gpu=None, preferred_ctx=None, access_password=None, github_repo=None):
        with self.lock:
            if idle_min is not None:
                self.idle_timeout_sec = max(0, int(float(idle_min) * 60))
                if self.phase == "ready":
                    self.last_activity = time.time()
            if preferred_gpu in ("auto", "L4", "T4", "A100"):
                self.preferred_gpu = preferred_gpu
            if preferred_ctx is not None:
                c_val = int(preferred_ctx)
                if c_val in (0, 16384, 32768, 65536, 131072, 262144):
                    self.preferred_ctx = c_val
            if access_password is not None:
                self.access_password = str(access_password).strip()
                self.valid_cookies.clear()
            if github_repo is not None and str(github_repo).strip():
                self.github_repo = str(github_repo).strip()
            self._save_config()
            ctx_lbl = "Max GPU" if self.preferred_ctx == 0 else f"{self.preferred_ctx // 1024}K"
            self._log(f"Config MAJ (veille={self.idle_timeout_sec // 60}m, gpu={self.preferred_gpu}, ctx={ctx_lbl}).")

    def _background_loop(self):
        last_usage_ts = 0.0
        while True:
            now = time.time()
            if now - last_usage_ts >= 45:
                self.refresh_usage()
                last_usage_ts = time.time()

            with self.lock:
                phase = self.phase
                active = self.active_requests
                last_act = self.last_activity
                timeout = self.idle_timeout_sec

            if phase == "ready":
                alive = self._is_tunnel_alive()
                if not alive:
                    self.refresh_usage()
                    with self.lock:
                        self.tunnel_url = ""
                        self.session_token = ""
                    self._set_phase(
                        "sleeping",
                        "En veille (0.00 CU/h)",
                        "Le runtime Colab s'est arrêté. Envoyez un message pour le réveiller automatiquement.",
                        0,
                    )
                elif timeout > 0 and active == 0 and last_act > 0 and (time.time() - last_act) >= timeout:
                    self.sleep_now(f"Veille automatique après {timeout // 60} min d'inactivité")

            time.sleep(5)

    def resolve_num_ctx(self, tier: str, client_ctx: int | None = None) -> int:
        with self.lock:
            pref = self.preferred_ctx
            max_map = dict(self.max_ctx)
        if client_ctx and client_ctx > 0:
            return min(max(client_ctx, 8192), 262144)
        if pref > 0:
            return pref
        return int(max_map.get(tier, max_map.get("chat", 65536)))

    def snapshot(self) -> dict:
        with self.lock:
            idle_rem = (
                max(0, int(self.idle_timeout_sec - (time.time() - self.last_activity)))
                if (self.phase == "ready" and self.idle_timeout_sec > 0 and self.last_activity > 0)
                else -1
            )
            eff_rate = self.cu_rate if self.cu_rate > 0 else (4.82 if "L4" in self.gpu_name else (11.77 if "A100" in self.gpu_name else 1.32))
            hrs_left = round(self.cu_balance / eff_rate, 1) if (self.cu_balance is not None and eff_rate > 0) else None
            uniq_models = []
            for m in [self.chat_model, self.coder_model, self.fast_model, *self.models]:
                if m and m not in uniq_models:
                    uniq_models.append(m)
            return {
                "mode": "auto-colab-cli",
                "phase": self.phase,
                "phase_label": self.phase_label,
                "detail": self.detail,
                "progress": self.progress,
                "latency_ms": self.latency_ms,
                "fast_model": self.fast_model,
                "chat_model": self.chat_model,
                "coder_model": self.coder_model,
                "heavy_model": self.coder_model,
                "max_ctx": dict(self.max_ctx),
                "preferred_ctx": self.preferred_ctx,
                "models": uniq_models,
                "preferred_gpu": self.preferred_gpu,
                "idle_timeout_sec": self.idle_timeout_sec,
                "password_enabled": bool(self.access_password),
                "github_repo": self.github_repo,
                "public_tunnel": public_tunnel.snapshot(),
                "quota": {
                    "gpu_name": self.gpu_name or ("Arrêté" if self.phase == "sleeping" else "GPU"),
                    "vram_used_mb": self.vram_used_mb,
                    "vram_total_mb": self.vram_total_mb,
                    "initial_cu": 200.0,
                    "remaining_cu": self.cu_balance,
                    "cu_per_hour": self.cu_rate,
                    "hours_left": hrs_left,
                    "active_assignments": self.active_assignments,
                    "idle_timeout_sec": self.idle_timeout_sec,
                    "idle_remaining_sec": idle_rem,
                },
                "events": list(self.events),
            }


public_tunnel = PublicTunnelManager()
orchestrator = ColabOrchestrator()


def resolve_safe_path(workspace: str, rel_path: str) -> str:
    ws = os.path.abspath(workspace or DEFAULT_WORKSPACE)
    if not os.path.isdir(ws):
        raise ValueError(f"Dossier introuvable : {ws}")
    rel = (rel_path or ".").strip().lstrip("/\\")
    target = os.path.abspath(os.path.join(ws, rel))
    if os.path.commonpath([ws, target]) != ws:
        raise ValueError("Accès refusé : chemin en dehors du dossier de travail.")
    return target


def list_directory(workspace: str, rel_path: str = ".", recursive: bool = False) -> dict:
    ws = os.path.abspath(workspace or DEFAULT_WORKSPACE)
    target = resolve_safe_path(ws, rel_path)
    if not os.path.isdir(target):
        return {"error": f"Dossier introuvable : {rel_path}"}
    if not recursive:
        dirs, files = [], []
        for item in sorted(os.listdir(target), key=lambda s: s.lower()):
            if item in SKIP_DIRS:
                continue
            full = os.path.join(target, item)
            rel = os.path.relpath(full, ws).replace("\\", "/")
            if os.path.isdir(full):
                dirs.append({"name": item, "path": rel, "type": "dir"})
            else:
                files.append({"name": item, "path": rel, "type": "file", "size": os.path.getsize(full)})
        return {"workspace": ws, "path": rel_path, "entries": (dirs + files)[:300]}

    entries = []
    base_depth = target.rstrip(os.sep).count(os.sep)
    for root, dirs, files in os.walk(target):
        depth = root.rstrip(os.sep).count(os.sep) - base_depth
        dirs[:] = sorted([d for d in dirs if d not in SKIP_DIRS], key=str.lower)
        if depth >= 3:
            dirs[:] = []
        for d in dirs:
            full = os.path.join(root, d)
            entries.append({"name": d, "path": os.path.relpath(full, ws).replace("\\", "/"), "type": "dir"})
        for f in sorted(files, key=str.lower):
            full = os.path.join(root, f)
            entries.append({"name": f, "path": os.path.relpath(full, ws).replace("\\", "/"), "type": "file", "size": os.path.getsize(full)})
        if len(entries) >= 300:
            break
    return {"workspace": ws, "path": rel_path, "entries": entries[:300], "recursive": True}


def execute_agent_tool(workspace: str, name: str, args: dict) -> dict:
    ws = os.path.abspath(workspace or DEFAULT_WORKSPACE)
    if name == "web_search":
        res = web_search(args.get("query", ""), max_results=int(args.get("max_results") or 6))
        return {"query": args.get("query", ""), "results": res}
    if name == "fetch_url":
        return fetch_url_text(args.get("url", ""))
    if name == "update_plan":
        steps = args.get("steps") or []
        return {"ok": True, "steps": steps}

    if not os.path.isdir(ws):
        return {"error": f"Workspace introuvable : {ws}"}
    try:
        if name == "list_files":
            return list_directory(ws, args.get("path", "."), bool(args.get("recursive", False)))
        if name == "read_file":
            rel = args.get("path", "")
            target = resolve_safe_path(ws, rel)
            if not os.path.isfile(target):
                return {"error": f"Fichier introuvable : {rel}"}
            with open(target, "r", encoding="utf-8", errors="replace") as f:
                lines = f.readlines()
            total = len(lines)
            start = max(1, int(args.get("start_line") or 1))
            end = min(total, int(args.get("end_line") or min(total, start + 399)))
            snippet = "".join(f"{i}: {lines[i - 1]}" for i in range(start, end + 1))
            return {"path": rel, "start_line": start, "end_line": end, "total_lines": total, "content": snippet[:48000]}
        if name == "write_file":
            rel = args.get("path", "")
            content = args.get("content", "")
            target = resolve_safe_path(ws, rel)
            before = ""
            is_new = not os.path.isfile(target)
            if not is_new:
                try:
                    before = open(target, "r", encoding="utf-8", errors="replace").read()
                except Exception:
                    before = ""
            os.makedirs(os.path.dirname(target), exist_ok=True)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(content)
            diff_txt, added, removed = compute_unified_diff(rel, before, content)
            return {
                "ok": True,
                "path": rel,
                "is_new": is_new,
                "lines": content.count("\n") + (1 if content else 0),
                "added": added,
                "removed": removed,
                "diff": diff_txt,
            }
        if name == "edit_file":
            rel = args.get("path", "")
            old_str = args.get("target", "")
            new_str = args.get("replacement", "")
            replace_all = bool(args.get("replace_all", False))
            target = resolve_safe_path(ws, rel)
            if not os.path.isfile(target):
                return {"error": f"Fichier introuvable : {rel}"}
            with open(target, "r", encoding="utf-8") as f:
                original = f.read()
            if not old_str or old_str not in original:
                return {"error": "Bloc cible (target) introuvable exactement dans le fichier. Relis le fichier avec read_file."}
            updated = original.replace(old_str, new_str) if replace_all else original.replace(old_str, new_str, 1)
            with open(target, "w", encoding="utf-8", newline="\n") as f:
                f.write(updated)
            diff_txt, added, removed = compute_unified_diff(rel, original, updated)
            return {"ok": True, "path": rel, "replaced": True, "added": added, "removed": removed, "diff": diff_txt}
        if name == "delete_file":
            rel = args.get("path", "")
            target = resolve_safe_path(ws, rel)
            if os.path.isfile(target):
                os.remove(target)
                return {"ok": True, "path": rel, "deleted": True}
            return {"error": f"Fichier introuvable : {rel}"}
        if name == "search_files":
            query = (args.get("query") or "").strip()
            use_regex = bool(args.get("regex", False))
            if not query:
                return {"error": "Requête vide."}
            rx = re.compile(query, re.IGNORECASE) if use_regex else None
            q_low = query.lower()
            matches = []
            for root, dirs, files in os.walk(ws):
                dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
                for fname in files:
                    full = os.path.join(root, fname)
                    if os.path.getsize(full) > 512_000:
                        continue
                    try:
                        with open(full, "r", encoding="utf-8", errors="ignore") as f:
                            for idx, line in enumerate(f, 1):
                                hit = rx.search(line) if rx else (q_low in line.lower())
                                if hit:
                                    matches.append({"path": os.path.relpath(full, ws).replace("\\", "/"), "line": idx, "text": line.strip()[:180]})
                                    if len(matches) >= 60:
                                        return {"matches": matches, "truncated": True}
                    except Exception:
                        pass
            return {"matches": matches, "truncated": False}
        if name == "run_command":
            cmd = (args.get("command") or "").strip()
            if not cmd:
                return {"error": "Commande vide."}
            proc = subprocess.run(["powershell", "-NoProfile", "-Command", cmd], cwd=ws, capture_output=True, text=True, timeout=90)
            return {"exit_code": proc.returncode, "stdout": (proc.stdout or "")[:16000], "stderr": (proc.stderr or "")[:8000]}
        return {"error": f"Outil inconnu : {name}"}
    except subprocess.TimeoutExpired:
        return {"error": "Commande interrompue (timeout 90 s)."}
    except Exception as e:
        return {"error": str(e)}


class ChatHandler(http.server.BaseHTTPRequestHandler):
    def _is_localhost(self) -> bool:
        # Must be direct loopback AND NOT forwarded via cloudflared / reverse proxy!
        if self.headers.get("CF-Connecting-IP") or self.headers.get("X-Forwarded-For"):
            return False
        ip = self.client_address[0] if self.client_address else ""
        return ip in ("127.0.0.1", "::1", "::ffff:127.0.0.1")

    def _is_authenticated(self) -> bool:
        if self._is_localhost():
            return True
        with orchestrator.lock:
            pwd = orchestrator.access_password
            cookies_ok = set(orchestrator.valid_cookies)
        if not pwd:
            return True
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            tok = auth[7:].strip()
            if hmac.compare_digest(tok, pwd) or tok in cookies_ok:
                return True
        raw_cookie = self.headers.get("Cookie", "")
        if raw_cookie:
            c = http.cookies.SimpleCookie()
            try:
                c.load(raw_cookie)
                if "aisc_auth" in c and c["aisc_auth"].value in cookies_ok:
                    return True
            except Exception:
                pass
        return False

    def _require_auth(self) -> bool:
        if self._is_authenticated():
            return True
        self._send_json(401, {"error": "Authentification requise", "auth_required": True})
        return False

    def _require_admin(self) -> bool:
        if self._is_localhost() or orchestrator.allow_remote_work:
            return True
        self._send_json(403, {"error": "Espace Work et réglages serveur réservés à l'administrateur local."})
        return False

    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Space, X-Colab-Url")

    def _send_json(self, code: int, obj: dict, extra_headers: dict | None = None):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", 0))
        return json.loads(self.rfile.read(length) or b"{}")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        if path == "/" or path == "/index.html":
            self._serve_file("index.html", "text/html; charset=utf-8")
            return
        if path == "/api/auth/me":
            self._send_json(200, {
                "is_admin": self._is_localhost(),
                "authenticated": self._is_authenticated(),
                "password_required": bool(orchestrator.access_password) and not self._is_localhost(),
                "public_tunnel": public_tunnel.snapshot(),
                "github_repo": orchestrator.github_repo,
            })
            return

        # Workspace live web preview (admin localhost only)
        if path.startswith("/agent/preview/"):
            if not self._require_admin():
                return
            qs = urllib.parse.parse_qs(parsed.query)
            ws = (qs.get("ws") or [DEFAULT_WORKSPACE])[0]
            rel = urllib.parse.unquote(path[len("/agent/preview/"):])
            try:
                target = resolve_safe_path(ws, rel)
                if not os.path.isfile(target):
                    self.send_error(404, "Not Found")
                    return
                ctype, _ = mimetypes.guess_type(target)
                with open(target, "rb") as f:
                    data = f.read()
                self.send_response(200)
                self.send_header("Content-Type", ctype or "application/octet-stream")
                self.send_header("Content-Length", str(len(data)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(data)
            except Exception as e:
                self.send_error(400, str(e))
            return

        if not self._require_auth():
            return

        if path == "/agent/info":
            if not self._require_admin():
                return
            self._send_json(200, {"default_workspace": DEFAULT_WORKSPACE})
        elif path in ("/backend/status", "/api/status", "/proxy/api/status"):
            snap = orchestrator.snapshot()
            snap["is_admin"] = self._is_localhost()
            self._send_json(200, snap)
        elif path in ("/api/tags", "/proxy/api/tags"):
            snap = orchestrator.snapshot()
            models = [
                {"name": "auto"},
                {"name": "fast"},
                {"name": "chat"},
                {"name": "coder"},
            ] + [{"name": m} for m in snap["models"]]
            self._send_json(200, {"models": models})
        else:
            self.send_error(404, "Not Found")

    def do_POST(self):
        try:
            path = urllib.parse.urlparse(self.path).path

            if path == "/api/auth/login":
                body = self._read_json()
                supplied = str(body.get("password") or "").strip()
                with orchestrator.lock:
                    pwd = orchestrator.access_password
                if not pwd or hmac.compare_digest(supplied, pwd):
                    tok = secrets.token_urlsafe(32)
                    with orchestrator.lock:
                        orchestrator.valid_cookies.add(tok)
                    self._send_json(
                        200,
                        {"ok": True, "token": tok, "is_admin": self._is_localhost()},
                        extra_headers={"Set-Cookie": f"aisc_auth={tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000"},
                    )
                else:
                    self._send_json(401, {"error": "Mot de passe incorrect."})
                return

            if not self._require_auth():
                return

            if path in ("/backend/wake", "/api/wake"):
                threading.Thread(target=orchestrator.ensure_ready, daemon=True).start()
                self._send_json(200, orchestrator.snapshot())
            elif path in ("/backend/sleep", "/api/shutdown", "/proxy/api/shutdown"):
                if not self._require_admin():
                    return
                threading.Thread(target=orchestrator.sleep_now, args=("Arrêt demandé par l'utilisateur",), daemon=True).start()
                self._send_json(200, {"status": "sleeping"})
            elif path in ("/backend/config", "/api/config", "/proxy/api/config"):
                if not self._require_admin():
                    return
                body = self._read_json()
                idle_min = body.get("idle_timeout_min")
                if idle_min is None and "idle_timeout_sec" in body:
                    idle_min = float(body["idle_timeout_sec"]) / 60.0
                orchestrator.update_config(
                    idle_min=idle_min,
                    preferred_gpu=body.get("preferred_gpu"),
                    preferred_ctx=body.get("preferred_ctx"),
                    access_password=body.get("access_password") if "access_password" in body else None,
                    github_repo=body.get("github_repo"),
                )
                self._send_json(200, orchestrator.snapshot())
            elif path == "/backend/public-tunnel":
                if not self._require_admin():
                    return
                body = self._read_json()
                action = body.get("action", "start")
                res = public_tunnel.start() if action == "start" else public_tunnel.stop()
                self._send_json(200, res)
            elif path == "/backend/retry":
                threading.Thread(target=orchestrator.refresh_usage, daemon=True).start()
                self._send_json(200, orchestrator.snapshot())
            elif path == "/api/web-search":
                body = self._read_json()
                res = web_search(body.get("query", ""), int(body.get("max_results") or 6))
                self._send_json(200, {"results": res})
            elif path == "/api/fetch-url":
                body = self._read_json()
                self._send_json(200, fetch_url_text(body.get("url", "")))
            elif path in ("/proxy/api/chat", "/api/chat"):
                self._handle_auto_wake_chat()
            elif path == "/agent/tool":
                if not self._require_admin():
                    return
                body = self._read_json()
                self._send_json(200, execute_agent_tool(body.get("workspace", DEFAULT_WORKSPACE), body.get("name", ""), body.get("arguments") or {}))
            elif path == "/agent/tree":
                if not self._require_admin():
                    return
                body = self._read_json()
                self._send_json(200, list_directory(body.get("workspace", DEFAULT_WORKSPACE), body.get("path", ".")))
            elif path == "/agent/file/read":
                if not self._require_admin():
                    return
                body = self._read_json()
                target = resolve_safe_path(body.get("workspace", DEFAULT_WORKSPACE), body.get("path", ""))
                if not os.path.isfile(target):
                    self._send_json(404, {"error": "Fichier introuvable."})
                    return
                if os.path.getsize(target) > 2_000_000:
                    self._send_json(400, {"error": "Fichier trop volumineux (> 2 Mo)."})
                    return
                with open(target, "r", encoding="utf-8", errors="replace") as f:
                    self._send_json(200, {"path": body.get("path", ""), "content": f.read()})
            elif path == "/agent/file/write":
                if not self._require_admin():
                    return
                body = self._read_json()
                target = resolve_safe_path(body.get("workspace", DEFAULT_WORKSPACE), body.get("path", ""))
                os.makedirs(os.path.dirname(target), exist_ok=True)
                with open(target, "w", encoding="utf-8", newline="\n") as f:
                    f.write(body.get("content", ""))
                self._send_json(200, {"ok": True, "path": body.get("path", "")})
            elif path == "/agent/file/delete":
                if not self._require_admin():
                    return
                body = self._read_json()
                target = resolve_safe_path(body.get("workspace", DEFAULT_WORKSPACE), body.get("path", ""))
                if os.path.isfile(target):
                    os.remove(target)
                    self._send_json(200, {"ok": True})
                else:
                    self._send_json(404, {"error": "Fichier introuvable."})
            elif path == "/agent/pick-folder":
                if not self._require_admin():
                    return
                proc = subprocess.run(
                    [
                        "powershell", "-NoProfile", "-STA", "-Command",
                        "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Choisir le dossier de travail'; if ($d.ShowDialog() -eq 'OK') { Write-Output $d.SelectedPath }",
                    ],
                    capture_output=True, text=True, timeout=120,
                )
                self._send_json(200, {"path": (proc.stdout or "").strip()})
            else:
                self.send_error(404, "Not Found")
        except Exception as e:
            self._send_json(400, {"error": str(e)})

    def _handle_auto_wake_chat(self):
        payload = self._read_json()
        space = self.headers.get("X-Space", "chat")
        use_web = bool(payload.pop("web_search", False))
        client_ctx = None
        if isinstance(payload.get("options"), dict) and payload["options"].get("num_ctx"):
            try:
                client_ctx = int(payload["options"]["num_ctx"])
            except Exception:
                client_ctx = None

        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()

        def emit_chunk(obj: dict):
            self.wfile.write((json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8"))
            self.wfile.flush()

        with orchestrator.lock:
            orchestrator.active_requests += 1
            orchestrator.last_activity = time.time()

        try:
            # 0. Optional live Web Search grounding (runs immediately before/while Colab wakes)
            if use_web and space != "work":
                messages = payload.get("messages") or []
                user_msgs = [m.get("content", "") for m in messages if m.get("role") == "user"]
                q_text = (user_msgs[-1] if user_msgs else "").strip()[:220]
                if q_text:
                    emit_chunk({
                        "status_phase": "searching",
                        "status_label": "Recherche Web en cours…",
                        "status_detail": f"Recherche d'informations récentes pour : {q_text}",
                        "status_progress": 50,
                    })
                    sources = web_search(q_text, max_results=6)
                    valid_sources = [s for s in sources if s.get("url")]
                    if valid_sources:
                        emit_chunk({"web_sources": valid_sources})
                        today = datetime.now().strftime("%Y-%m-%d")
                        context_lines = [
                            f"[RÉSULTATS WEB EN DIRECT — {today}]",
                            "Utilise ces sources récentes pour répondre avec précision et cite les sources pertinentes :",
                        ]
                        for idx, s in enumerate(valid_sources, 1):
                            context_lines.append(f"[{idx}] {s['title']} ({s['url']})\n{s['snippet']}")
                        web_block = "\n\n".join(context_lines)
                        # Inject right before the last user message
                        msgs = list(messages)
                        msgs.insert(max(0, len(msgs) - 1), {"role": "system", "content": web_block})
                        payload["messages"] = msgs

            # 1. Auto-wake Google Colab if asleep
            if not orchestrator._is_tunnel_alive():
                ok, err = orchestrator.ensure_ready(
                    on_progress=lambda ph, lb, det, pr: emit_chunk({
                        "status_phase": ph, "status_label": lb, "status_detail": det, "status_progress": pr
                    })
                )
                if not ok:
                    emit_chunk({"message": {"role": "assistant", "content": f"Impossible de réveiller Google Colab : {err}"}, "done": True})
                    return

            # 2. 3-Tier Adaptive Multi-Model Routing + Max VRAM Context
            req_model = (payload.get("model") or "auto").strip()
            with orchestrator.lock:
                fast_m = orchestrator.fast_model
                chat_m = orchestrator.chat_model
                coder_m = orchestrator.coder_model

            if req_model == "auto":
                tier = classify_prompt(payload, space)
                chosen = fast_m if tier == "fast" else (coder_m if tier == "coder" else chat_m)
                if tier == "fast" and space != "work":
                    payload["think"] = False
            elif req_model == "fast":
                tier, chosen = "fast", fast_m
                payload["think"] = False
            elif req_model == "chat":
                tier, chosen = "chat", chat_m
            elif req_model in ("coder", "heavy"):
                tier, chosen = "coder", coder_m
            else:
                tier = "fast" if req_model == fast_m else ("coder" if req_model == coder_m else "chat")
                chosen = req_model

            eff_ctx = orchestrator.resolve_num_ctx(tier, client_ctx)
            payload["model"] = chosen
            opts = payload.setdefault("options", {})
            opts["num_ctx"] = eff_ctx

            emit_chunk({"routed_model": chosen, "route_tier": tier, "num_ctx": eff_ctx})

            # 3. Stream directly from Colab over per-session authenticated HTTPS tunnel
            with orchestrator.lock:
                t_url = orchestrator.tunnel_url
            headers = {"Content-Type": "application/json", **orchestrator._tunnel_headers()}
            req = urllib.request.Request(
                f"{t_url}/api/chat",
                data=json.dumps(payload).encode("utf-8"),
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=360) as resp:
                while True:
                    chunk = resp.readline()
                    if not chunk:
                        break
                    with orchestrator.lock:
                        orchestrator.last_activity = time.time()
                    self.wfile.write(chunk)
                    self.wfile.flush()
        except Exception as e:
            try:
                emit_chunk({"message": {"role": "assistant", "content": f"Erreur lors de la communication avec Colab : {e}"}, "done": True})
            except Exception:
                pass
        finally:
            with orchestrator.lock:
                orchestrator.active_requests = max(0, orchestrator.active_requests - 1)
                orchestrator.last_activity = time.time()

    def _serve_file(self, filename, content_type):
        path = os.path.join(BASE_DIR, filename)
        with open(path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, format, *args):
        pass


class ThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", PORT), ChatHandler)
    print(f"Colab Private AI v2 Orchestrator running at http://127.0.0.1:{PORT} (LAN: http://0.0.0.0:{PORT})")
    server.serve_forever()
