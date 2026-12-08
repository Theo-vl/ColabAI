import { INDEX_HTML, MOBILE_LOGIN_HTML } from "./frontend.js";

const COLAB_DOMAIN = "https://colab.research.google.com";
const TUN_ENDPOINT = "/tun/m";
const XSSI_PREFIX = ")]}'\n";

const CODE_KEYWORDS = [
  "code", "script", "site", "html", "css", "javascript", "typescript", "python", "kotlin", "java",
  "sql", "c++", "rust", "react", "vue", "node", "bug", "erreur", "corrige", "debug", "refactor",
  "algorithme", "fonction", "classe", "api", "crée un site", "cree un site", "application",
  "android", "serveur", "regex", "json", "bash", "powershell", "docker", "github", "git "
];

const COMPLEX_CHAT_KEYWORDS = [
  "explique en détail", "analyse", "compare", "étape par étape", "plan", "stratégie",
  "raisonnement", "optimise", "rédige", "redige", "dissertation", "rapport", "résume",
  "resume", "traduis", "architecture", "pourquoi", "comment fonctionne", "avantages",
  "inconvénients", "scénario", "histoire", "démonstration", "math", "physique", "droit"
];

// Fast-wake Colab bootstrap script: pulls flagship 27B first -> signals READY immediately -> pulls 9B + 30B in background
const COLAB_BOOTSTRAP_PY = String.raw`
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
`;

// ================= HELPERS =================

const encoder = new TextEncoder();

function jsonResp(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Space",
      ...extraHeaders,
    },
  });
}

function monthYM() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function b64urlEncode(bytes) {
  let bin = "";
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signJwt(payload, secret, ttlSec = 30 * 86400) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlEncode(encoder.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const body = b64urlEncode(encoder.encode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec })));
  const data = `${header}.${body}`;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return `${data}.${b64urlEncode(sig)}`;
}

async function verifyJwt(token, secret) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const data = `${parts[0]}.${parts[1]}`;
    const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("HMAC", key, b64urlDecode(parts[2]), encoder.encode(data));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function hashPassword(password, saltHex = null) {
  const salt = saltHex ? new Uint8Array(saltHex.match(/.{2}/g).map(h => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, keyMat, 256);
  const sHex = [...salt].map(b => b.toString(16).padStart(2, "0")).join("");
  const hHex = [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${sHex}:${hHex}`;
}

async function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [saltHex, expected] = stored.split(":");
  const computed = (await hashPassword(password, saltHex)).split(":")[1];
  if (computed.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) diff |= computed.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

// Verify Firebase ID Token (Google Sign-In / Email) against Google's official JWKS
let cachedJwks = { keys: null, exp: 0 };
async function verifyFirebaseIdToken(idToken, projectId) {
  if (!idToken || !projectId) return null;
  const parts = idToken.split(".");
  if (parts.length !== 3) return null;
  const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1])));
  const now = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (!payload.sub || !payload.exp || payload.exp < now) return null;

  if (!cachedJwks.keys || Date.now() > cachedJwks.exp) {
    const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (!r.ok) return null;
    const data = await r.json();
    cachedJwks = { keys: data.keys || [], exp: Date.now() + 3600_000 };
  }
  let jwk = cachedJwks.keys.find(k => k.kid === header.kid);
  if (!jwk) {
    const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (r.ok) {
      const data = await r.json();
      cachedJwks = { keys: data.keys || [], exp: Date.now() + 3600_000 };
      jwk = cachedJwks.keys.find(k => k.kid === header.kid);
    }
  }
  if (!jwk) return null;
  const pubKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pubKey, b64urlDecode(parts[2]), encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!ok) return null;
  return payload;
}

function getTokenFromRequest(request) {
  const auth = request.headers.get("Authorization") || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/(?:^|;\s*)aisc_jwt=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

async function getAuthUser(request, env) {
  const tok = getTokenFromRequest(request);
  if (!tok) return null;
  const claims = await verifyJwt(tok, env.JWT_SECRET);
  if (!claims?.sub) return null;
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(claims.sub).first();
  return user || null;
}

async function getUserMonthlyUsage(env, userId) {
  const ym = monthYM();
  const row = await env.DB.prepare("SELECT used_seconds, messages_count, tokens_count FROM usage_monthly WHERE user_id = ? AND month_ym = ?").bind(userId, ym).first();
  return {
    month_ym: ym,
    used_seconds: row?.used_seconds || 0,
    messages_count: row?.messages_count || 0,
    tokens_count: row?.tokens_count || 0,
  };
}

async function addUserUsage(env, userId, addSec, addTokens = 0) {
  const ym = monthYM();
  const now = Date.now();
  await env.DB.prepare(`
    INSERT INTO usage_monthly (user_id, month_ym, used_seconds, messages_count, tokens_count, updated_at)
    VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT(user_id, month_ym) DO UPDATE SET
      used_seconds = used_seconds + excluded.used_seconds,
      messages_count = messages_count + 1,
      tokens_count = tokens_count + excluded.tokens_count,
      updated_at = excluded.updated_at
  `).bind(userId, ym, Math.max(1, Math.round(addSec)), Math.max(0, Math.round(addTokens)), now).run();
}

function classifyPrompt(payload) {
  const msgs = payload.messages || [];
  const userMsgs = msgs.filter(m => m.role === "user").map(m => m.content || "");
  const last = (userMsgs[userMsgs.length - 1] || "").trim();
  const low = last.toLowerCase();
  if (last.includes("```") || CODE_KEYWORDS.some(k => low.includes(k))) return "coder";
  if (payload.web_search || last.includes("--- Fichier joint")) return "chat";
  if (last.length > 150 || last.includes("\n") || userMsgs.length >= 4) return "chat";
  if (COMPLEX_CHAT_KEYWORDS.some(k => low.includes(k))) return "chat";
  return "fast";
}

function stripHtml(raw) {
  return raw
    .replace(/<(script|style|noscript|svg|head)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/tr>|<\/h[1-6]>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/[ \t\r]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function webSearch(query, maxResults = 6) {
  const q = (query || "").trim();
  if (!q) return [];
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
      },
    });
    const page = await r.text();
    const rx = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)/gi;
    const out = [];
    let m;
    while ((m = rx.exec(page)) !== null && out.length < maxResults) {
      let href = m[1].replace(/&amp;/g, "&");
      if (href.includes("uddg=")) {
        try {
          const u = new URL(href.startsWith("http") ? href : `https://duckduckgo.com${href}`);
          if (u.searchParams.get("uddg")) href = u.searchParams.get("uddg");
        } catch {}
      }
      if (!href.startsWith("http")) continue;
      const title = stripHtml(m[2]).slice(0, 160);
      const snippet = stripHtml(m[3] || m[4] || "").slice(0, 340);
      if (title) out.push({ title, url: href, snippet });
    }
    return out;
  } catch {
    return [];
  }
}

// ================= GOOGLE COLAB PRO DIRECT ORCHESTRATOR =================

async function getRuntimeState(env) {
  return await env.DB.prepare("SELECT * FROM runtime_state WHERE id = 1").first();
}

async function updateRuntimeState(env, fields, logMsg = null) {
  const cur = await getRuntimeState(env);
  let events = [];
  try { events = JSON.parse(cur.events_json || "[]"); } catch {}
  if (logMsg) {
    const d = new Date();
    const hh = String((d.getUTCHours() + 1) % 24).padStart(2, "0");
    const mm = String(d.getUTCMinutes()).padStart(2, "0");
    const ss = String(d.getUTCSeconds()).padStart(2, "0");
    events.unshift(`${hh}:${mm}:${ss} · ${logMsg}`);
    events = events.slice(0, 25);
  }
  const merged = { ...fields, events_json: JSON.stringify(events), updated_at: Date.now() };
  const keys = Object.keys(merged);
  const sets = keys.map(k => `${k} = ?`).join(", ");
  await env.DB.prepare(`UPDATE runtime_state SET ${sets} WHERE id = 1`).bind(...keys.map(k => merged[k])).run();
}

async function getColabAccessToken(env) {
  if (!env.COLAB_OAUTH_JSON) throw new Error("Secret COLAB_OAUTH_JSON manquant.");
  const cfg = JSON.parse(env.COLAB_OAUTH_JSON);
  const body = new URLSearchParams({
    client_id: cfg.client_id,
    client_secret: cfg.client_secret,
    refresh_token: cfg.refresh_token,
    grant_type: "refresh_token",
  });
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!r.ok) throw new Error(`OAuth Google Colab erreur ${r.status}: ${await r.text()}`);
  const data = await r.json();
  return data.access_token;
}

async function colabApiFetch(accessToken, path, { method = "GET", headers = {}, params = {}, body = null } = {}) {
  const url = new URL(path, COLAB_DOMAIN);
  url.searchParams.set("authuser", "0");
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
  }
  const reqHeaders = {
    "Authorization": `Bearer ${accessToken}`,
    "Accept": "application/json",
    "X-Colab-Client-Agent": "colab-cli",
    ...headers,
  };
  const init = { method, headers: reqHeaders };
  if (method === "POST") init.body = body ?? "{}";
  const r = await fetch(url.toString(), init);
  const raw = await r.text();
  if (!r.ok) throw new Error(`Colab ${method} ${path} -> ${r.status}: ${raw.slice(0, 220)}`);
  const clean = raw.startsWith(XSSI_PREFIX) ? raw.slice(XSSI_PREFIX.length) : raw;
  return clean ? JSON.parse(clean) : {};
}

function uuidWebSafeB64() {
  return crypto.randomUUID().replace(/-/g, "_") + "........";
}

async function refreshColabUsage(env) {
  try {
    const token = await getColabAccessToken(env);
    const ccu = await colabApiFetch(token, `${TUN_ENDPOINT}/ccu-info`);
    const bal = typeof ccu.currentBalance === "number" ? ccu.currentBalance : null;
    const rate = typeof ccu.consumptionRateHourly === "number" ? ccu.consumptionRateHourly : 0;
    const assigned = Array.isArray(ccu.assignmentsCount) ? ccu.assignmentsCount.length : (typeof ccu.assignmentsCount === "number" ? ccu.assignmentsCount : 0);
    const upd = { cu_rate: rate, active_assignments: assigned };
    if (bal !== null) upd.cu_balance = bal;
    await updateRuntimeState(env, upd);
  } catch {}
}

async function checkTunnelAlive(rt) {
  if (!rt?.tunnel_url) return null;
  try {
    const t0 = Date.now();
    const r = await fetch(`${rt.tunnel_url}/api/vm-stats`, {
      headers: rt.session_token ? { "Authorization": `Bearer ${rt.session_token}` } : {},
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return null;
    const d = await r.json();
    return { ...d, latency_ms: Date.now() - t0 };
  } catch {
    return null;
  }
}

async function launchDetachedBootstrapOnColab(proxyUrl, proxyToken, env, sessionToken, rt) {
  const base = proxyUrl.replace(/\/$/, "");
  const hdrs = {
    "X-Colab-Runtime-Proxy-Token": proxyToken,
    "X-Colab-Client-Agent": "colab-cli",
    "Content-Type": "application/json",
  };
  // 1. Start or reuse a Jupyter kernel
  let kernelId = "";
  const listR = await fetch(`${base}/api/kernels`, { headers: hdrs });
  if (listR.ok) {
    const kernels = await listR.json();
    if (Array.isArray(kernels) && kernels.length > 0) kernelId = kernels[0].id;
  }
  if (!kernelId) {
    const startR = await fetch(`${base}/api/kernels`, { method: "POST", headers: hdrs, body: JSON.stringify({ name: "python3" }) });
    if (!startR.ok) throw new Error(`Jupyter kernel start ${startR.status}`);
    const kd = await startR.json();
    kernelId = kd.id;
  }

  // 2. Open WebSocket to kernel channels & launch detached bootstrap via nohup
  const wsUrl = new URL(`${base}/api/kernels/${kernelId}/channels`);
  wsUrl.searchParams.set("colab-runtime-proxy-token", proxyToken);
  const wsResp = await fetch(wsUrl.toString(), {
    headers: {
      "Upgrade": "websocket",
      "X-Colab-Runtime-Proxy-Token": proxyToken,
      "X-Colab-Client-Agent": "colab-cli",
    },
  });
  const ws = wsResp.webSocket;
  if (!ws) throw new Error(`WebSocket Jupyter refusé (HTTP ${wsResp.status})`);
  ws.accept();

  const b64Script = btoa(unescape(encodeURIComponent(COLAB_BOOTSTRAP_PY)));
  const launcherCode = `
import base64, os, subprocess
subprocess.run("pkill -f aisc_cloud_boot.py 2>/dev/null || true", shell=True)
open("/tmp/aisc_cloud_boot.py", "wb").write(base64.b64decode("${b64Script}"))
env = os.environ.copy()
env["AISC_WORKER_URL"] = ${JSON.stringify(env.WORKER_ORIGIN || "https://colab-ai.casimir9189.workers.dev")}
env["AISC_INTERNAL_SECRET"] = ${JSON.stringify(env.INTERNAL_SECRET)}
env["AISC_TOKEN"] = ${JSON.stringify(sessionToken)}
env["AISC_NUM_CTX"] = "${rt.preferred_ctx || 0}"
env["AISC_IDLE_SEC"] = "${rt.idle_timeout_sec || 300}"
subprocess.Popen(["nohup", "python3", "/tmp/aisc_cloud_boot.py"], env=env, stdout=open("/tmp/aisc_boot.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)
print("AISC_DETACHED_OK")
`;
  const msgId = crypto.randomUUID();
  const sessId = crypto.randomUUID();
  const execMsg = {
    header: { msg_id: msgId, username: "colab", session: sessId, msg_type: "execute_request", version: "5.3" },
    parent_header: {},
    metadata: {},
    content: { code: launcherCode, silent: false, store_history: false, user_expressions: {}, allow_stdin: false },
    channel: "shell",
  };
  ws.send(JSON.stringify(execMsg));

  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 6000);
    ws.addEventListener("message", (ev) => {
      try {
        const m = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        if (m.parent_header?.msg_id === msgId && m.header?.msg_type === "status" && m.content?.execution_state === "idle") {
          clearTimeout(timer);
          try { ws.close(); } catch {}
          resolve();
        }
      } catch {}
    });
  });
}

async function triggerWakeColab(env) {
  const rt = await getRuntimeState(env);
  const alive = await checkTunnelAlive(rt);
  if (alive) {
    await updateRuntimeState(env, {
      phase: "ready", phase_label: "Serveur prêt", progress: 100,
      gpu_name: alive.gpu_name || rt.gpu_name,
      vram_used_mb: alive.vram_used_mb || 0, vram_total_mb: alive.vram_total_mb || rt.vram_total_mb,
      fast_model: alive.fast_model || rt.fast_model,
      chat_model: alive.chat_model || rt.chat_model,
      coder_model: alive.coder_model || rt.coder_model,
      last_activity_ts: Date.now(),
    });
    return { ok: true, alreadyReady: true };
  }

  // Prevent concurrent wake storms (if booting updated < 180s ago, let it finish!)
  const busyPhases = ["booting", "installing", "starting_ollama", "downloading", "prewarming", "connecting"];
  if (busyPhases.includes(rt.phase) && Date.now() - (rt.updated_at || 0) < 180_000) {
    return { ok: true, waking: true };
  }

  await updateRuntimeState(env, {
    phase: "booting", phase_label: "Réveil de Google Colab…",
    detail: "Connexion OAuth2 et vérification du GPU…", progress: 10,
    last_activity_ts: Date.now(),
  }, "Réveil automatique Colab déclenché");

  try {
    const accessToken = await getColabAccessToken(env);
    // Check existing assignments
    let proxyInfo = null;
    let endpoint = "";
    let gpuAssigned = "";
    const listed = await colabApiFetch(accessToken, `${TUN_ENDPOINT}/assignments`);
    const existing = (listed.assignments || []).find(a => a.variant === 1 || a.accelerator !== "NONE");
    if (existing) {
      proxyInfo = existing.runtimeProxyInfo;
      endpoint = existing.endpoint;
      gpuAssigned = existing.accelerator || "GPU";
    } else {
      const pref = rt.preferred_gpu || "auto";
      const order = pref === "A100" ? ["A100", "L4", "T4"] : (pref === "T4" ? ["T4"] : ["L4", "T4"]);
      let lastErr = "";
      for (const acc of order) {
        await updateRuntimeState(env, {
          phase: "booting", phase_label: `Allocation GPU ${acc}…`,
          detail: `Demande d'un GPU ${acc} sur Google Colab Pro…`, progress: 14,
        }, `Demande GPU ${acc}`);
        try {
          const nbh = uuidWebSafeB64();
          const g = await colabApiFetch(accessToken, `${TUN_ENDPOINT}/assign`, {
            params: { nbh, variant: "GPU", accelerator: acc },
          });
          if (g.runtimeProxyInfo) {
            proxyInfo = g.runtimeProxyInfo; endpoint = g.endpoint; gpuAssigned = acc; break;
          }
          const p = await colabApiFetch(accessToken, `${TUN_ENDPOINT}/assign`, {
            method: "POST",
            params: { nbh, variant: "GPU", accelerator: acc },
            headers: { "X-Goog-Colab-Token": g.token },
          });
          if (p.runtimeProxyInfo) {
            proxyInfo = p.runtimeProxyInfo; endpoint = p.endpoint; gpuAssigned = p.accelerator || acc; break;
          }
        } catch (e) {
          lastErr = e.message;
        }
      }
      if (!proxyInfo) {
        await updateRuntimeState(env, {
          phase: "error", phase_label: "Aucun GPU disponible",
          detail: `Colab Pro n'a pas pu allouer de GPU : ${lastErr.slice(0, 180)}`, progress: 0,
        }, "Échec allocation GPU");
        return { ok: false, error: lastErr || "Aucun GPU disponible" };
      }
    }

    const sessionToken = b64urlEncode(crypto.getRandomValues(new Uint8Array(24)));
    await updateRuntimeState(env, {
      phase: "installing", phase_label: `Démarrage sur ${gpuAssigned}…`,
      detail: "Lancement du serveur IA en arrière-plan sur Colab…", progress: 22,
      endpoint, gpu_name: gpuAssigned, session_token: sessionToken, tunnel_url: "",
      last_activity_ts: Date.now(),
    }, `GPU ${gpuAssigned} alloué — bootstrap lancé`);

    await launchDetachedBootstrapOnColab(proxyInfo.url, proxyInfo.token, env, sessionToken, rt);
    return { ok: true, waking: true };
  } catch (e) {
    await updateRuntimeState(env, {
      phase: "error", phase_label: "Erreur réveil Colab",
      detail: e.message.slice(0, 220), progress: 0,
    }, `Erreur: ${e.message.slice(0, 80)}`);
    return { ok: false, error: e.message };
  }
}

async function stopColabRuntime(env, reason = "Mise en veille automatique") {
  await updateRuntimeState(env, {
    phase: "sleeping", phase_label: "Mise en veille GPU…",
    detail: `${reason} — libération du GPU Colab…`, progress: 0,
  }, reason);
  try {
    const token = await getColabAccessToken(env);
    const listed = await colabApiFetch(token, `${TUN_ENDPOINT}/assignments`);
    for (const a of (listed.assignments || [])) {
      try {
        const g = await colabApiFetch(token, `${TUN_ENDPOINT}/unassign/${a.endpoint}`);
        await colabApiFetch(token, `${TUN_ENDPOINT}/unassign/${a.endpoint}`, {
          method: "POST",
          headers: { "X-Goog-Colab-Token": g.token },
        });
      } catch {}
    }
  } catch {}
  await updateRuntimeState(env, {
    phase: "sleeping", phase_label: "En veille (0.00 CU/h)",
    detail: `${reason}. GPU éteint. Envoyez un message pour le réveiller automatiquement.`,
    progress: 0, tunnel_url: "", session_token: "", endpoint: "",
    gpu_name: "", vram_used_mb: 0, last_activity_ts: 0,
  }, "GPU coupé (0.00 CU/h)");
  await refreshColabUsage(env);
}

function formatStatusSnapshot(rt, user = null, usage = null) {
  let maxCtx = { fast: 131072, chat: 65536, coder: 65536 };
  let events = [];
  try { maxCtx = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
  try { events = JSON.parse(rt.events_json || "[]"); } catch {}

  const now = Date.now();
  const idleRem = (rt.phase === "ready" && rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0)
    ? Math.max(0, Math.floor(rt.idle_timeout_sec - (now - rt.last_activity_ts) / 1000))
    : -1;
  const effRate = rt.cu_rate > 0 ? rt.cu_rate : ((rt.gpu_name || "").includes("L4") ? 4.82 : ((rt.gpu_name || "").includes("A100") ? 11.77 : 1.32));
  const hrsLeft = (typeof rt.cu_balance === "number" && effRate > 0) ? Math.round((rt.cu_balance / effRate) * 10) / 10 : null;
  const uniqModels = [...new Set([rt.chat_model, rt.coder_model, rt.fast_model].filter(Boolean))];

  return {
    mode: "cloudflare-24-7",
    phase: rt.phase,
    phase_label: rt.phase_label,
    detail: rt.detail,
    progress: rt.progress,
    latency_ms: rt.phase === "ready" ? 80 : null,
    fast_model: rt.fast_model,
    chat_model: rt.chat_model,
    coder_model: rt.coder_model,
    heavy_model: rt.coder_model,
    max_ctx: maxCtx,
    preferred_ctx: rt.preferred_ctx || 0,
    models: uniqModels,
    preferred_gpu: rt.preferred_gpu || "auto",
    idle_timeout_sec: rt.idle_timeout_sec || 300,
    is_admin: user?.role === "admin",
    user: user ? {
      id: user.id, email: user.email, name: user.name, photo_url: user.photo_url,
      role: user.role, monthly_limit_min: user.monthly_limit_min,
      used_seconds: usage?.used_seconds || 0, month_ym: usage?.month_ym || monthYM(),
    } : null,
    quota: {
      gpu_name: rt.gpu_name || (rt.phase === "sleeping" ? "Arrêté" : "GPU"),
      vram_used_mb: rt.vram_used_mb || 0,
      vram_total_mb: rt.vram_total_mb || 0,
      initial_cu: 200.0,
      remaining_cu: rt.cu_balance,
      cu_per_hour: rt.cu_rate || 0,
      hours_left: hrsLeft,
      active_assignments: rt.active_assignments || 0,
      idle_timeout_sec: rt.idle_timeout_sec || 300,
      idle_remaining_sec: idleRem,
    },
    events,
  };
}

// ================= MAIN WORKER FETCH + CRON =================

export default {
  async scheduled(event, env, ctx) {
    const rt = await getRuntimeState(env);
    if (!rt) return;
    const now = Date.now();
    if (rt.phase === "ready") {
      const alive = await checkTunnelAlive(rt);
      if (!alive) {
        await updateRuntimeState(env, {
          phase: "sleeping", phase_label: "En veille (0.00 CU/h)",
          detail: "Le runtime Colab s'est arrêté. Envoyez un message pour le réveiller.",
          progress: 0, tunnel_url: "", session_token: "", gpu_name: "", vram_used_mb: 0, last_activity_ts: 0,
        }, "Runtime arrêté détecté");
        await refreshColabUsage(env);
      } else if (rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0 && (now - rt.last_activity_ts) >= rt.idle_timeout_sec * 1000) {
        await stopColabRuntime(env, `Veille auto après ${Math.round(rt.idle_timeout_sec / 60)} min d'inactivité`);
      }
    } else if (rt.phase !== "sleeping" && rt.phase !== "error" && (now - (rt.updated_at || 0)) > 10 * 60 * 1000) {
      await stopColabRuntime(env, "Nettoyage démarrage expiré");
    } else if ((now - (rt.updated_at || 0)) > 5 * 60 * 1000) {
      await refreshColabUsage(env);
    }
  },

  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return jsonResp({}, 204);
    const url = new URL(request.url);
    const path = url.pathname;
    const fbCfg = env.FIREBASE_CONFIG_JSON ? JSON.parse(env.FIREBASE_CONFIG_JSON) : null;

    // 1. Public pages
    if (request.method === "GET" && (path === "/" || path === "/index.html")) {
      return new Response(INDEX_HTML.replace("__FIREBASE_CONFIG__", JSON.stringify(fbCfg)), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (request.method === "GET" && path === "/mobile-login") {
      return new Response(MOBILE_LOGIN_HTML.replace("__FIREBASE_CONFIG__", JSON.stringify(fbCfg)), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    // 2. Internal Colab VM heartbeat
    if (request.method === "POST" && path === "/api/internal/heartbeat") {
      if (request.headers.get("X-Internal-Secret") !== env.INTERNAL_SECRET) return jsonResp({ error: "Forbidden" }, 403);
      const b = await request.json();
      const fields = {
        phase: b.phase || "installing",
        phase_label: b.phase_label || "Préparation…",
        detail: b.detail || "",
        progress: Number(b.progress || 0),
        gpu_name: b.gpu_name || "",
        vram_used_mb: Number(b.vram_used_mb || 0),
        vram_total_mb: Number(b.vram_total_mb || 0),
        fast_model: b.fast_model || "huihui_ai/qwen3.5-abliterated:9b",
        chat_model: b.chat_model || "huihui_ai/Qwen3.8-abliterated:27b",
        coder_model: b.coder_model || "huihui_ai/qwen3-coder-abliterated:30b",
        max_ctx_json: JSON.stringify(b.max_ctx || { fast: 131072, chat: 65536, coder: 65536 }),
      };
      if (b.tunnel_url) fields.tunnel_url = b.tunnel_url;
      if (b.session_token) fields.session_token = b.session_token;
      if (b.phase === "ready") fields.last_activity_ts = Date.now();
      await updateRuntimeState(env, fields, b.phase_label);
      if (b.phase === "ready") ctx.waitUntil(refreshColabUsage(env));
      return jsonResp({ ok: true });
    }

    // 3. Authentication endpoints (Google via Firebase ID Token + Email/Password)
    if (request.method === "GET" && path === "/api/auth/config") {
      return jsonResp({ firebase: fbCfg, google_enabled: Boolean(fbCfg?.apiKey) });
    }

    if (request.method === "POST" && path === "/api/auth/firebase") {
      const { idToken } = await request.json();
      if (!fbCfg?.projectId) return jsonResp({ error: "Firebase Auth non configuré." }, 500);
      const claims = await verifyFirebaseIdToken(idToken, fbCfg.projectId);
      if (!claims?.email) return jsonResp({ error: "Jeton Google invalide ou expiré." }, 401);
      const email = claims.email.toLowerCase();
      const isAdmin = email === (env.ADMIN_EMAIL || "casimir9189@gmail.com").toLowerCase();
      let user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (!user) {
        const uid = crypto.randomUUID();
        await env.DB.prepare(`
          INSERT INTO users (id, email, name, photo_url, auth_provider, role, monthly_limit_min, blocked, created_at)
          VALUES (?, ?, ?, ?, 'google', ?, ?, 0, ?)
        `).bind(uid, email, claims.name || email.split("@")[0], claims.picture || "", isAdmin ? "admin" : "user", isAdmin ? -1 : 1200, Date.now()).run();
        user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(uid).first();
      } else {
        await env.DB.prepare("UPDATE users SET name = ?, photo_url = ? WHERE id = ?")
          .bind(claims.name || user.name, claims.picture || user.photo_url, user.id).run();
      }
      if (user.blocked) return jsonResp({ error: "Compte suspendu par l'administrateur." }, 403);
      const jwt = await signJwt({ sub: user.id, email: user.email, role: user.role }, env.JWT_SECRET);
      const usage = await getUserMonthlyUsage(env, user.id);
      return jsonResp(
        { ok: true, token: jwt, user: { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, ...usage } },
        200,
        { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` }
      );
    }

    if (request.method === "POST" && path === "/api/auth/register") {
      const b = await request.json();
      const email = String(b.email || "").trim().toLowerCase();
      const password = String(b.password || "");
      const name = String(b.name || email.split("@")[0]).trim().slice(0, 60);
      if (!email.includes("@") || password.length < 6) return jsonResp({ error: "Email valide et mot de passe (6+ car.) requis." }, 400);
      const exists = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
      if (exists) return jsonResp({ error: "Un compte existe déjà avec cet email." }, 409);
      const isAdmin = email === (env.ADMIN_EMAIL || "casimir9189@gmail.com").toLowerCase();
      const uid = crypto.randomUUID();
      const pHash = await hashPassword(password);
      await env.DB.prepare(`
        INSERT INTO users (id, email, name, photo_url, password_hash, auth_provider, role, monthly_limit_min, blocked, created_at)
        VALUES (?, ?, ?, '', ?, 'email', ?, ?, 0, ?)
      `).bind(uid, email, name, pHash, isAdmin ? "admin" : "user", isAdmin ? -1 : 1200, Date.now()).run();
      const jwt = await signJwt({ sub: uid, email, role: isAdmin ? "admin" : "user" }, env.JWT_SECRET);
      return jsonResp(
        { ok: true, token: jwt, user: { id: uid, email, name, photo_url: "", role: isAdmin ? "admin" : "user", monthly_limit_min: isAdmin ? -1 : 1200, used_seconds: 0, month_ym: monthYM() } },
        200,
        { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` }
      );
    }

    if (request.method === "POST" && path === "/api/auth/login") {
      const b = await request.json();
      const email = String(b.email || "").trim().toLowerCase();
      const password = String(b.password || "");
      const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (!user || !user.password_hash || !(await verifyPassword(password, user.password_hash))) {
        return jsonResp({ error: "Email ou mot de passe incorrect." }, 401);
      }
      if (user.blocked) return jsonResp({ error: "Compte suspendu par l'administrateur." }, 403);
      const jwt = await signJwt({ sub: user.id, email: user.email, role: user.role }, env.JWT_SECRET);
      const usage = await getUserMonthlyUsage(env, user.id);
      return jsonResp(
        { ok: true, token: jwt, user: { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, ...usage } },
        200,
        { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` }
      );
    }

    if (request.method === "POST" && path === "/api/auth/logout") {
      return jsonResp({ ok: true }, 200, { "Set-Cookie": "aisc_jwt=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
    }

    // 4. All API routes below require authenticated user
    const user = await getAuthUser(request, env);
    if (!user) return jsonResp({ error: "Connexion requise.", auth_required: true }, 401);
    if (user.blocked) return jsonResp({ error: "Compte suspendu." }, 403);

    if (request.method === "GET" && path === "/api/me") {
      const usage = await getUserMonthlyUsage(env, user.id);
      return jsonResp({
        user: {
          id: user.id, email: user.email, name: user.name, photo_url: user.photo_url,
          role: user.role, monthly_limit_min: user.monthly_limit_min,
          used_seconds: usage.used_seconds, messages_count: usage.messages_count, month_ym: usage.month_ym,
        },
      });
    }

    // 5. Status & Models
    if (request.method === "GET" && (path === "/api/status" || path === "/backend/status" || path === "/proxy/api/status")) {
      const rt = await getRuntimeState(env);
      const usage = await getUserMonthlyUsage(env, user.id);
      if (rt.cu_balance === null) ctx.waitUntil(refreshColabUsage(env));
      return jsonResp(formatStatusSnapshot(rt, user, usage));
    }

    if (request.method === "GET" && (path === "/api/tags" || path === "/proxy/api/tags")) {
      const rt = await getRuntimeState(env);
      const uniq = [...new Set([rt.chat_model, rt.coder_model, rt.fast_model].filter(Boolean))];
      const models = [{ name: "auto" }, { name: "fast" }, { name: "chat" }, { name: "coder" }, ...uniq.map(m => ({ name: m }))];
      return jsonResp({ models });
    }

    if (request.method === "POST" && (path === "/api/wake" || path === "/backend/wake")) {
      ctx.waitUntil(triggerWakeColab(env));
      const rt = await getRuntimeState(env);
      return jsonResp(formatStatusSnapshot(rt, user, await getUserMonthlyUsage(env, user.id)));
    }

    if (request.method === "POST" && path === "/backend/retry") {
      await refreshColabUsage(env);
      const rt = await getRuntimeState(env);
      return jsonResp(formatStatusSnapshot(rt, user, await getUserMonthlyUsage(env, user.id)));
    }

    if (request.method === "POST" && (path === "/api/shutdown" || path === "/backend/sleep" || path === "/proxy/api/shutdown")) {
      if (user.role !== "admin") return jsonResp({ error: "Réservé à l'administrateur." }, 403);
      await stopColabRuntime(env, "Arrêt manuel par l'administrateur");
      return jsonResp({ status: "sleeping" });
    }

    if (request.method === "POST" && (path === "/api/config" || path === "/backend/config" || path === "/proxy/api/config")) {
      if (user.role !== "admin") return jsonResp({ error: "Réservé à l'administrateur." }, 403);
      const b = await request.json();
      const fields = {};
      if (b.idle_timeout_min !== undefined) fields.idle_timeout_sec = Math.max(0, Math.round(Number(b.idle_timeout_min) * 60));
      else if (b.idle_timeout_sec !== undefined) fields.idle_timeout_sec = Math.max(0, Math.round(Number(b.idle_timeout_sec)));
      if (["auto", "L4", "T4", "A100"].includes(b.preferred_gpu)) fields.preferred_gpu = b.preferred_gpu;
      if ([0, 16384, 32768, 65536, 131072, 262144].includes(Number(b.preferred_ctx))) fields.preferred_ctx = Number(b.preferred_ctx);
      if (Object.keys(fields).length) await updateRuntimeState(env, fields, "Configuration mise à jour");
      return jsonResp(formatStatusSnapshot(await getRuntimeState(env), user, await getUserMonthlyUsage(env, user.id)));
    }

    // 6. Admin Users & Monthly Hour Quotas
    if (request.method === "GET" && path === "/api/admin/users") {
      if (user.role !== "admin") return jsonResp({ error: "Forbidden" }, 403);
      const ym = monthYM();
      const rows = await env.DB.prepare(`
        SELECT u.id, u.email, u.name, u.photo_url, u.role, u.monthly_limit_min, u.blocked, u.created_at,
               COALESCE(m.used_seconds, 0) AS used_seconds, COALESCE(m.messages_count, 0) AS messages_count
        FROM users u
        LEFT JOIN usage_monthly m ON m.user_id = u.id AND m.month_ym = ?
        ORDER BY u.created_at ASC
      `).bind(ym).all();
      return jsonResp({ month_ym: ym, users: rows.results || [] });
    }

    if (request.method === "PATCH" && path.startsWith("/api/admin/users/")) {
      if (user.role !== "admin") return jsonResp({ error: "Forbidden" }, 403);
      const targetId = path.slice("/api/admin/users/".length);
      const b = await request.json();
      if (b.monthly_limit_min !== undefined) {
        await env.DB.prepare("UPDATE users SET monthly_limit_min = ? WHERE id = ?").bind(Number(b.monthly_limit_min), targetId).run();
      }
      if (b.blocked !== undefined) {
        await env.DB.prepare("UPDATE users SET blocked = ? WHERE id = ?").bind(b.blocked ? 1 : 0, targetId).run();
      }
      return jsonResp({ ok: true });
    }

    // 7. Cloud-Synced Conversations CRUD (PC <-> Android!)
    if (request.method === "GET" && path === "/api/chats") {
      const rows = await env.DB.prepare("SELECT id, title, pinned, updated_at, created_at FROM chats WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 200")
        .bind(user.id).all();
      return jsonResp({ chats: (rows.results || []).map(c => ({ ...c, pinned: Boolean(c.pinned) })) });
    }

    if (request.method === "POST" && path === "/api/chats") {
      const b = await request.json();
      const id = b.id || crypto.randomUUID();
      const title = String(b.title || "Nouvelle discussion").slice(0, 120);
      const now = Date.now();
      await env.DB.prepare("INSERT OR REPLACE INTO chats (id, user_id, title, pinned, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(id, user.id, title, b.pinned ? 1 : 0, now, now).run();
      return jsonResp({ id, title, pinned: Boolean(b.pinned), updated_at: now });
    }

    const chatMatch = path.match(/^\/api\/chats\/([^/]+)$/);
    if (chatMatch) {
      const cid = chatMatch[1];
      if (request.method === "PATCH") {
        const b = await request.json();
        const chat = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?").bind(cid, user.id).first();
        if (!chat) return jsonResp({ error: "Chat introuvable" }, 404);
        const title = b.title !== undefined ? String(b.title).slice(0, 120) : chat.title;
        const pinned = b.pinned !== undefined ? (b.pinned ? 1 : 0) : chat.pinned;
        await env.DB.prepare("UPDATE chats SET title = ?, pinned = ?, updated_at = ? WHERE id = ? AND user_id = ?")
          .bind(title, pinned, Date.now(), cid, user.id).run();
        return jsonResp({ ok: true, id: cid, title, pinned: Boolean(pinned) });
      }
      if (request.method === "DELETE") {
        await env.DB.prepare("DELETE FROM messages WHERE chat_id = ? AND user_id = ?").bind(cid, user.id).run();
        await env.DB.prepare("DELETE FROM chats WHERE id = ? AND user_id = ?").bind(cid, user.id).run();
        return jsonResp({ ok: true });
      }
    }

    const msgMatch = path.match(/^\/api\/chats\/([^/]+)\/messages$/);
    if (msgMatch) {
      const cid = msgMatch[1];
      if (request.method === "GET") {
        const rows = await env.DB.prepare("SELECT id, role, content, thinking, think_sec, meta, sources_json, created_at FROM messages WHERE chat_id = ? AND user_id = ? ORDER BY created_at ASC")
          .bind(cid, user.id).all();
        const msgs = (rows.results || []).map(m => {
          let sources = [];
          try { sources = JSON.parse(m.sources_json || "[]"); } catch {}
          return { id: m.id, role: m.role, content: m.content, thinking: m.thinking, thinkSec: m.think_sec, meta: m.meta, sources, created_at: m.created_at };
        });
        return jsonResp({ messages: msgs });
      }
      if (request.method === "PUT") {
        const b = await request.json();
        const msgs = Array.isArray(b.messages) ? b.messages : [];
        const now = Date.now();
        await env.DB.prepare("INSERT OR IGNORE INTO chats (id, user_id, title, pinned, updated_at, created_at) VALUES (?, ?, ?, 0, ?, ?)")
          .bind(cid, user.id, String(b.title || "Nouvelle discussion").slice(0, 120), now, now).run();
        if (b.title) {
          await env.DB.prepare("UPDATE chats SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?")
            .bind(String(b.title).slice(0, 120), now, cid, user.id).run();
        } else {
          await env.DB.prepare("UPDATE chats SET updated_at = ? WHERE id = ? AND user_id = ?").bind(now, cid, user.id).run();
        }
        await env.DB.prepare("DELETE FROM messages WHERE chat_id = ? AND user_id = ?").bind(cid, user.id).run();
        const stmts = msgs.map((m, i) =>
          env.DB.prepare("INSERT INTO messages (id, chat_id, user_id, role, content, thinking, think_sec, meta, sources_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(m.id || crypto.randomUUID(), cid, user.id, m.role || "user", m.content || "", m.thinking || "", m.thinkSec || m.thinkSeconds || "", m.meta || "", JSON.stringify(m.sources || []), now + i)
        );
        if (stmts.length) await env.DB.batch(stmts);
        return jsonResp({ ok: true, count: stmts.length });
      }
    }

    // 8. Streaming Chat Endpoint (Auto-Wake Colab + Live Web Search + Per-User Quota + Cloud Sync)
    if (request.method === "POST" && (path === "/api/chat" || path === "/proxy/api/chat")) {
      const usage = await getUserMonthlyUsage(env, user.id);
      if (user.monthly_limit_min >= 0 && usage.used_seconds >= user.monthly_limit_min * 60) {
        const hrs = Math.round(user.monthly_limit_min / 60);
        return jsonResp({ error: `Quota mensuel atteint (${hrs} h / mois). Contactez l'administrateur ou attendez le mois prochain.` }, 429);
      }

      const payload = await request.json();
      const useWeb = Boolean(payload.web_search);
      delete payload.web_search;
      const clientCtx = payload.options?.num_ctx ? Number(payload.options.num_ctx) : 0;

      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const emit = async (obj) => {
        await writer.write(encoder.encode(JSON.stringify(obj) + "\n"));
      };

      ctx.waitUntil((async () => {
        const turnStart = Date.now();
        let evalCount = 0;
        try {
          // Optional Web Search grounding
          if (useWeb) {
            const userMsgs = (payload.messages || []).filter(m => m.role === "user");
            const q = (userMsgs[userMsgs.length - 1]?.content || "").trim().slice(0, 220);
            if (q) {
              await emit({ status_phase: "searching", status_label: "Recherche Web…", status_detail: q, status_progress: 45 });
              const srcs = await webSearch(q, 6);
              if (srcs.length) {
                await emit({ web_sources: srcs });
                const today = new Date().toISOString().slice(0, 10);
                const webBlock = `[RÉSULTATS WEB EN DIRECT — ${today}]\nUtilise ces sources récentes et cite-les :\n\n` +
                  srcs.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`).join("\n\n");
                const msgs = [...(payload.messages || [])];
                msgs.splice(Math.max(0, msgs.length - 1), 0, { role: "system", content: webBlock });
                payload.messages = msgs;
              }
            }
          }

          // Auto-wake Google Colab if needed, streaming live visual phases!
          let rt = await getRuntimeState(env);
          let alive = await checkTunnelAlive(rt);
          if (!alive) {
            const wakeRes = await triggerWakeColab(env);
            if (!wakeRes.ok) {
              await emit({ message: { role: "assistant", content: `Impossible de réveiller Google Colab : ${wakeRes.error}` }, done: true });
              return;
            }
            const deadline = Date.now() + 260_000;
            let lastSig = "";
            while (Date.now() < deadline) {
              rt = await getRuntimeState(env);
              const sig = `${rt.phase}|${rt.progress}|${rt.phase_label}`;
              if (sig !== lastSig) {
                lastSig = sig;
                await emit({ status_phase: rt.phase, status_label: rt.phase_label, status_detail: rt.detail, status_progress: rt.progress });
              }
              if (rt.phase === "ready" && rt.tunnel_url) {
                alive = await checkTunnelAlive(rt);
                if (alive) break;
              }
              if (rt.phase === "error") {
                await emit({ message: { role: "assistant", content: `Erreur démarrage Colab : ${rt.detail}` }, done: true });
                return;
              }
              await new Promise(r => setTimeout(r, 1800));
            }
            if (!alive) {
              await emit({ message: { role: "assistant", content: "Le réveil de Google Colab a pris trop de temps. Réessayez dans quelques secondes." }, done: true });
              return;
            }
          }

          // 3-Tier Smart Model Routing + Max Context
          const reqModel = (payload.model || "auto").trim();
          let tier = "chat";
          let chosen = rt.chat_model;
          if (reqModel === "auto") {
            tier = classifyPrompt(payload);
            chosen = tier === "fast" ? rt.fast_model : (tier === "coder" ? rt.coder_model : rt.chat_model);
            if (tier === "fast") payload.think = false;
          } else if (reqModel === "fast") {
            tier = "fast"; chosen = rt.fast_model; payload.think = false;
          } else if (reqModel === "chat") {
            tier = "chat"; chosen = rt.chat_model;
          } else if (reqModel === "coder" || reqModel === "heavy") {
            tier = "coder"; chosen = rt.coder_model;
          } else {
            chosen = reqModel;
            tier = reqModel === rt.fast_model ? "fast" : (reqModel === rt.coder_model ? "coder" : "chat");
          }

          let maxMap = { fast: 131072, chat: 65536, coder: 65536 };
          try { maxMap = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
          const effCtx = clientCtx > 0 ? Math.min(Math.max(clientCtx, 8192), 262144) : (rt.preferred_ctx > 0 ? rt.preferred_ctx : (maxMap[tier] || 65536));
          payload.model = chosen;
          payload.options = { ...(payload.options || {}), num_ctx: effCtx };
          await emit({ routed_model: chosen, route_tier: tier, num_ctx: effCtx });

          await updateRuntimeState(env, { last_activity_ts: Date.now() });

          const upstream = await fetch(`${rt.tunnel_url}/api/chat`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...(rt.session_token ? { "Authorization": `Bearer ${rt.session_token}` } : {}),
            },
            body: JSON.stringify(payload),
          });
          if (!upstream.ok || !upstream.body) {
            await emit({ message: { role: "assistant", content: `Erreur GPU Colab (HTTP ${upstream.status}).` }, done: true });
            return;
          }

          const reader = upstream.body.getReader();
          const dec = new TextDecoder();
          let buf = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            await writer.write(value);
            buf += dec.decode(value, { stream: true });
            const lines = buf.split("\n");
            buf = lines.pop() || "";
            for (const ln of lines) {
              if (!ln.trim()) continue;
              try {
                const j = JSON.parse(ln);
                if (j.eval_count) evalCount = j.eval_count;
              } catch {}
            }
          }
        } catch (err) {
          try { await emit({ message: { role: "assistant", content: `Erreur cloud : ${err.message}` }, done: true }); } catch {}
        } finally {
          const elapsedSec = Math.max(5, Math.round((Date.now() - turnStart) / 1000));
          await addUserUsage(env, user.id, elapsedSec, evalCount);
          await updateRuntimeState(env, { last_activity_ts: Date.now() });
          try { await writer.close(); } catch {}
        }
      })());

      return new Response(readable, {
        headers: {
          "Content-Type": "application/x-ndjson; charset=utf-8",
          "Cache-Control": "no-cache",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    return jsonResp({ error: "Not Found" }, 404);
  },
};
