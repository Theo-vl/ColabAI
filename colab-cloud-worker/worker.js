const RAW_BASE = "https://raw.githubusercontent.com/Theo-vl/ColabAI/main/colab-cloud-worker";
const COLAB_DOMAIN = "https://colab.research.google.com";
const TUN_ENDPOINT = "/tun/m";
const XSSI_PREFIX = ")]}'\n";

const CODE_KW = [
  "code", "script", "site", "html", "css", "javascript", "typescript", "python", "kotlin", "java",
  "sql", "c++", "rust", "react", "vue", "node", "bug", "erreur", "corrige", "debug", "refactor",
  "algorithme", "fonction", "classe", "api", "crée un site", "cree un site", "application",
  "android", "serveur", "regex", "json", "bash", "powershell", "docker", "github", "git "
];
const COMPLEX_KW = [
  "explique en détail", "analyse", "compare", "étape par étape", "plan", "stratégie",
  "raisonnement", "optimise", "rédige", "redige", "dissertation", "rapport", "résume",
  "resume", "traduis", "architecture", "pourquoi", "comment fonctionne", "avantages",
  "inconvénients", "scénario", "histoire", "démonstration", "math", "physique", "droit"
];

const enc = new TextEncoder();
const dec = new TextDecoder();

function jsonResp(obj, status = 200, extra = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Space",
      ...extra,
    },
  });
}

function monthYM() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function b64uEnc(bytes) {
  let s = "";
  const a = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for (let i = 0; i < a.length; i++) s += String.fromCharCode(a[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64uDec(str) {
  const b64 = (str + "=".repeat((4 - (str.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function signJwt(payload, secret, ttlSec = 30 * 86400) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64uEnc(enc.encode(JSON.stringify({ alg: "HS256", typ: "JWT" })))}.${b64uEnc(enc.encode(JSON.stringify({ ...payload, iat: now, exp: now + ttlSec })))}`;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(data));
  return `${data}.${b64uEnc(sig)}`;
}

async function verifyJwt(token, secret) {
  try {
    const p = token.split(".");
    if (p.length !== 3) return null;
    const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("HMAC", key, b64uDec(p[2]), enc.encode(`${p[0]}.${p[1]}`));
    if (!ok) return null;
    const claims = JSON.parse(dec.decode(b64uDec(p[1])));
    return claims.exp && claims.exp < Math.floor(Date.now() / 1000) ? null : claims;
  } catch { return null; }
}

async function hashPw(pw, saltHex = null) {
  const salt = saltHex ? new Uint8Array(saltHex.match(/.{2}/g).map(h => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const km = await crypto.subtle.importKey("raw", enc.encode(pw), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, km, 256);
  const sH = [...salt].map(b => b.toString(16).padStart(2, "0")).join("");
  const hH = [...new Uint8Array(bits)].map(b => b.toString(16).padStart(2, "0")).join("");
  return `${sH}:${hH}`;
}

async function verifyPw(pw, stored) {
  if (!stored?.includes(":")) return false;
  const [sH, exp] = stored.split(":");
  const got = (await hashPw(pw, sH)).split(":")[1];
  if (got.length !== exp.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ exp.charCodeAt(i);
  return d === 0;
}

let jwksCache = { keys: null, exp: 0 };
async function verifyFirebaseIdToken(idToken, projectId) {
  if (!idToken || !projectId) return null;
  const p = idToken.split(".");
  if (p.length !== 3) return null;
  const hdr = JSON.parse(dec.decode(b64uDec(p[0])));
  const body = JSON.parse(dec.decode(b64uDec(p[1])));
  const now = Math.floor(Date.now() / 1000);
  if (body.aud !== projectId || body.iss !== `https://securetoken.google.com/${projectId}` || !body.sub || !body.exp || body.exp < now) return null;
  if (!jwksCache.keys || Date.now() > jwksCache.exp) {
    const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (r.ok) jwksCache = { keys: (await r.json()).keys || [], exp: Date.now() + 3600_000 };
  }
  let jwk = jwksCache.keys?.find(k => k.kid === hdr.kid);
  if (!jwk) {
    const r = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
    if (r.ok) { jwksCache = { keys: (await r.json()).keys || [], exp: Date.now() + 3600_000 }; jwk = jwksCache.keys.find(k => k.kid === hdr.kid); }
  }
  if (!jwk) return null;
  const pk = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", pk, b64uDec(p[2]), enc.encode(`${p[0]}.${p[1]}`));
  return ok ? body : null;
}

function getToken(req) {
  const a = req.headers.get("Authorization") || "";
  if (a.startsWith("Bearer ")) return a.slice(7).trim();
  const m = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)aisc_jwt=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : "";
}

async function getAuthUser(req, env) {
  const tok = getToken(req);
  if (!tok) return null;
  const claims = await verifyJwt(tok, env.JWT_SECRET);
  if (!claims?.sub) return null;
  return await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(claims.sub).first();
}

async function getUsage(env, uid) {
  const ym = monthYM();
  const row = await env.DB.prepare("SELECT used_seconds, messages_count, tokens_count FROM usage_monthly WHERE user_id = ? AND month_ym = ?").bind(uid, ym).first();
  return { month_ym: ym, used_seconds: row?.used_seconds || 0, messages_count: row?.messages_count || 0, tokens_count: row?.tokens_count || 0 };
}

async function addUsage(env, uid, sec, tok = 0) {
  await env.DB.prepare(`
    INSERT INTO usage_monthly (user_id, month_ym, used_seconds, messages_count, tokens_count, updated_at)
    VALUES (?, ?, ?, 1, ?, ?)
    ON CONFLICT(user_id, month_ym) DO UPDATE SET
      used_seconds = used_seconds + excluded.used_seconds,
      messages_count = messages_count + 1,
      tokens_count = tokens_count + excluded.tokens_count,
      updated_at = excluded.updated_at
  `).bind(uid, monthYM(), Math.max(1, Math.round(sec)), Math.max(0, Math.round(tok)), Date.now()).run();
}

function classifyPrompt(payload) {
  const uMsgs = (payload.messages || []).filter(m => m.role === "user").map(m => m.content || "");
  const last = (uMsgs[uMsgs.length - 1] || "").trim();
  const low = last.toLowerCase();
  if (last.includes("```") || CODE_KW.some(k => low.includes(k))) return "coder";
  if (payload.web_search || last.includes("--- Fichier joint")) return "chat";
  if (last.length > 150 || last.includes("\n") || uMsgs.length >= 4 || COMPLEX_KW.some(k => low.includes(k))) return "chat";
  return "fast";
}

function stripHtml(raw) {
  return raw.replace(/<(script|style|noscript|svg|head)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>|<\/tr>|<\/h[1-6]>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/[ \t\r]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

async function webSearch(query, max = 6) {
  const q = (query || "").trim();
  if (!q) return [];
  try {
    const r = await fetch(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36", "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8" },
    });
    const page = await r.text();
    const rx = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>)/gi;
    const out = [];
    let m;
    while ((m = rx.exec(page)) !== null && out.length < max) {
      let href = m[1].replace(/&amp;/g, "&");
      if (href.includes("uddg=")) {
        try { const u = new URL(href.startsWith("http") ? href : `https://duckduckgo.com${href}`); if (u.searchParams.get("uddg")) href = u.searchParams.get("uddg"); } catch {}
      }
      if (!href.startsWith("http")) continue;
      const title = stripHtml(m[2]).slice(0, 160);
      if (title) out.push({ title, url: href, snippet: stripHtml(m[3] || m[4] || "").slice(0, 340) });
    }
    return out;
  } catch { return []; }
}

async function fetchRawAsset(relPath) {
  const r = await fetch(`${RAW_BASE}/${relPath}`, { cf: { cacheTtl: 60, cacheEverything: true } });
  if (!r.ok) throw new Error(`Asset ${relPath} HTTP ${r.status}`);
  return await r.text();
}

// ===== COLAB PRO 24/7 ORCHESTRATOR =====

async function getRt(env) { return await env.DB.prepare("SELECT * FROM runtime_state WHERE id = 1").first(); }

async function setRt(env, fields, logMsg = null) {
  const cur = await getRt(env);
  let evs = [];
  try { evs = JSON.parse(cur.events_json || "[]"); } catch {}
  if (logMsg) {
    const d = new Date();
    evs.unshift(`${String((d.getUTCHours() + 1) % 24).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}:${String(d.getUTCSeconds()).padStart(2, "0")} · ${logMsg}`);
    evs = evs.slice(0, 25);
  }
  const merged = { ...fields, events_json: JSON.stringify(evs), updated_at: Date.now() };
  const keys = Object.keys(merged);
  await env.DB.prepare(`UPDATE runtime_state SET ${keys.map(k => `${k} = ?`).join(", ")} WHERE id = 1`).bind(...keys.map(k => merged[k])).run();
}

async function getColabToken(env) {
  const cfg = JSON.parse(env.COLAB_OAUTH_JSON || "{}");
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.client_id, client_secret: cfg.client_secret, refresh_token: cfg.refresh_token, grant_type: "refresh_token" }),
  });
  if (!r.ok) throw new Error(`OAuth Colab ${r.status}`);
  return (await r.json()).access_token;
}

async function colabFetch(tok, path, { method = "GET", headers = {}, params = {}, body = null } = {}) {
  const u = new URL(path, COLAB_DOMAIN);
  u.searchParams.set("authuser", "0");
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  const init = { method, headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", "X-Colab-Client-Agent": "colab-cli", ...headers } };
  if (method === "POST") init.body = body ?? "{}";
  const r = await fetch(u.toString(), init);
  const raw = await r.text();
  if (!r.ok) throw new Error(`Colab ${method} ${path} -> ${r.status}: ${raw.slice(0, 180)}`);
  const clean = raw.startsWith(XSSI_PREFIX) ? raw.slice(XSSI_PREFIX.length) : raw;
  return clean ? JSON.parse(clean) : {};
}

async function refreshCcu(env) {
  try {
    const tok = await getColabToken(env);
    const ccu = await colabFetch(tok, `${TUN_ENDPOINT}/ccu-info`);
    const upd = { cu_rate: typeof ccu.consumptionRateHourly === "number" ? ccu.consumptionRateHourly : 0 };
    if (typeof ccu.currentBalance === "number") upd.cu_balance = ccu.currentBalance;
    if (typeof ccu.assignmentsCount === "number") upd.active_assignments = ccu.assignmentsCount;
    await setRt(env, upd);
  } catch {}
}

async function checkTunnel(rt) {
  if (!rt?.tunnel_url) return null;
  try {
    const t0 = Date.now();
    const r = await fetch(`${rt.tunnel_url}/api/vm-stats`, {
      headers: rt.session_token ? { Authorization: `Bearer ${rt.session_token}` } : {},
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return null;
    return { ...(await r.json()), latency_ms: Date.now() - t0 };
  } catch { return null; }
}

async function launchBootstrap(proxyUrl, proxyTok, env, sessTok, rt) {
  const base = proxyUrl.replace(/\/$/, "");
  const hdrs = { "X-Colab-Runtime-Proxy-Token": proxyTok, "X-Colab-Client-Agent": "colab-cli", "Content-Type": "application/json" };
  let kid = "";
  const lr = await fetch(`${base}/api/kernels`, { headers: hdrs });
  if (lr.ok) { const ks = await lr.json(); if (Array.isArray(ks) && ks.length) kid = ks[0].id; }
  if (!kid) {
    const sr = await fetch(`${base}/api/kernels`, { method: "POST", headers: hdrs, body: JSON.stringify({ name: "python3" }) });
    if (!sr.ok) throw new Error(`Kernel start ${sr.status}`);
    kid = (await sr.json()).id;
  }
  const wsUrl = new URL(`${base}/api/kernels/${kid}/channels`);
  wsUrl.searchParams.set("colab-runtime-proxy-token", proxyTok);
  const wsResp = await fetch(wsUrl.toString(), {
    headers: { Upgrade: "websocket", "X-Colab-Runtime-Proxy-Token": proxyTok, "X-Colab-Client-Agent": "colab-cli" },
  });
  const ws = wsResp.webSocket;
  if (!ws) throw new Error(`WS Jupyter refusé (${wsResp.status})`);
  ws.accept();

  const code = `
import os, subprocess, urllib.request
subprocess.run("pkill -f aisc_cloud_boot.py 2>/dev/null || true", shell=True)
urllib.request.urlretrieve("${RAW_BASE}/colab_cloud_bootstrap.py", "/tmp/aisc_cloud_boot.py")
env = os.environ.copy()
env["AISC_WORKER_URL"] = ${JSON.stringify(env.WORKER_ORIGIN || "https://colab-ai.casimir9189.workers.dev")}
env["AISC_INTERNAL_SECRET"] = ${JSON.stringify(env.INTERNAL_SECRET)}
env["AISC_TOKEN"] = ${JSON.stringify(sessTok)}
env["AISC_NUM_CTX"] = "${rt.preferred_ctx || 0}"
env["AISC_IDLE_SEC"] = "${rt.idle_timeout_sec || 300}"
subprocess.Popen(["nohup", "python3", "/tmp/aisc_cloud_boot.py"], env=env, stdout=open("/tmp/aisc_boot.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)
print("AISC_DETACHED_OK")
`;
  const msgId = crypto.randomUUID();
  ws.send(JSON.stringify({
    header: { msg_id: msgId, username: "colab", session: crypto.randomUUID(), msg_type: "execute_request", version: "5.3" },
    parent_header: {}, metadata: {}, channel: "shell",
    content: { code, silent: false, store_history: false, user_expressions: {}, allow_stdin: false },
  }));
  await new Promise(resolve => {
    const t = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 7000);
    ws.addEventListener("message", ev => {
      try {
        const m = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        if (m.parent_header?.msg_id === msgId && m.header?.msg_type === "status" && m.content?.execution_state === "idle") {
          clearTimeout(t); try { ws.close(); } catch {} resolve();
        }
      } catch {}
    });
  });
}

async function wakeColab(env) {
  const rt = await getRt(env);
  const alive = await checkTunnel(rt);
  if (alive) {
    await setRt(env, {
      phase: "ready", phase_label: "Serveur prêt", progress: 100,
      gpu_name: alive.gpu_name || rt.gpu_name, vram_used_mb: alive.vram_used_mb || 0, vram_total_mb: alive.vram_total_mb || rt.vram_total_mb,
      fast_model: alive.fast_model || rt.fast_model, chat_model: alive.chat_model || rt.chat_model, coder_model: alive.coder_model || rt.coder_model,
      last_activity_ts: Date.now(),
    });
    return { ok: true, alreadyReady: true };
  }
  const busy = ["booting", "installing", "starting_ollama", "downloading", "prewarming", "connecting"];
  if (busy.includes(rt.phase) && Date.now() - (rt.updated_at || 0) < 180_000) return { ok: true, waking: true };

  await setRt(env, { phase: "booting", phase_label: "Réveil Google Colab…", detail: "Allocation GPU en cours…", progress: 10, last_activity_ts: Date.now() }, "Réveil Colab");
  try {
    const tok = await getColabToken(env);
    let proxyInfo = null, endpoint = "", gpu = "";
    const listed = await colabFetch(tok, `${TUN_ENDPOINT}/assignments`);
    const ex = (listed.assignments || []).find(a => a.variant === 1 || a.accelerator !== "NONE");
    if (ex) {
      proxyInfo = ex.runtimeProxyInfo; endpoint = ex.endpoint; gpu = ex.accelerator || "GPU";
    } else {
      const pref = rt.preferred_gpu || "auto";
      const order = pref === "A100" ? ["A100", "L4", "T4"] : (pref === "T4" ? ["T4"] : ["L4", "T4"]);
      let lastErr = "";
      for (const acc of order) {
        await setRt(env, { phase: "booting", phase_label: `Allocation GPU ${acc}…`, detail: `Demande GPU ${acc} sur Colab Pro…`, progress: 14 });
        try {
          const nbh = crypto.randomUUID().replace(/-/g, "_") + "........";
          const g = await colabFetch(tok, `${TUN_ENDPOINT}/assign`, { params: { nbh, variant: "GPU", accelerator: acc } });
          if (g.runtimeProxyInfo) { proxyInfo = g.runtimeProxyInfo; endpoint = g.endpoint; gpu = acc; break; }
          const p = await colabFetch(tok, `${TUN_ENDPOINT}/assign`, { method: "POST", params: { nbh, variant: "GPU", accelerator: acc }, headers: { "X-Goog-Colab-Token": g.token } });
          if (p.runtimeProxyInfo) { proxyInfo = p.runtimeProxyInfo; endpoint = p.endpoint; gpu = p.accelerator || acc; break; }
        } catch (e) { lastErr = e.message; }
      }
      if (!proxyInfo) {
        await setRt(env, { phase: "error", phase_label: "Aucun GPU disponible", detail: lastErr.slice(0, 180), progress: 0 }, "Échec GPU");
        return { ok: false, error: lastErr || "Aucun GPU disponible" };
      }
    }
    const sessTok = b64uEnc(crypto.getRandomValues(new Uint8Array(24)));
    await setRt(env, { phase: "installing", phase_label: `Démarrage ${gpu}…`, detail: "Initialisation du serveur IA sur Colab…", progress: 22, endpoint, gpu_name: gpu, session_token: sessTok, tunnel_url: "", last_activity_ts: Date.now() }, `GPU ${gpu} prêt`);
    await launchBootstrap(proxyInfo.url, proxyInfo.token, env, sessTok, rt);
    return { ok: true, waking: true };
  } catch (e) {
    await setRt(env, { phase: "error", phase_label: "Erreur réveil Colab", detail: e.message.slice(0, 200), progress: 0 }, e.message.slice(0, 80));
    return { ok: false, error: e.message };
  }
}

async function stopColab(env, reason = "Veille automatique") {
  await setRt(env, { phase: "sleeping", phase_label: "Mise en veille…", detail: reason, progress: 0 }, reason);
  try {
    const tok = await getColabToken(env);
    const listed = await colabFetch(tok, `${TUN_ENDPOINT}/assignments`);
    for (const a of (listed.assignments || [])) {
      try {
        const g = await colabFetch(tok, `${TUN_ENDPOINT}/unassign/${a.endpoint}`);
        await colabFetch(tok, `${TUN_ENDPOINT}/unassign/${a.endpoint}`, { method: "POST", headers: { "X-Goog-Colab-Token": g.token } });
      } catch {}
    }
  } catch {}
  await setRt(env, {
    phase: "sleeping", phase_label: "En veille (0.00 CU/h)",
    detail: `${reason}. GPU éteint. Envoyez un message pour le réveiller automatiquement.`,
    progress: 0, tunnel_url: "", session_token: "", endpoint: "", gpu_name: "", vram_used_mb: 0, last_activity_ts: 0,
  }, "GPU coupé (0.00 CU/h)");
  await refreshCcu(env);
}

function snap(rt, user = null, usage = null) {
  let maxCtx = { fast: 131072, chat: 65536, coder: 65536 }, events = [];
  try { maxCtx = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
  try { events = JSON.parse(rt.events_json || "[]"); } catch {}
  const idleRem = (rt.phase === "ready" && rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0)
    ? Math.max(0, Math.floor(rt.idle_timeout_sec - (Date.now() - rt.last_activity_ts) / 1000)) : -1;
  const effRate = rt.cu_rate > 0 ? rt.cu_rate : ((rt.gpu_name || "").includes("L4") ? 4.82 : ((rt.gpu_name || "").includes("A100") ? 11.77 : 1.32));
  const hrsLeft = (typeof rt.cu_balance === "number" && effRate > 0) ? Math.round((rt.cu_balance / effRate) * 10) / 10 : null;
  const uniq = [...new Set([rt.chat_model, rt.coder_model, rt.fast_model].filter(Boolean))];
  return {
    mode: "cloudflare-24-7", phase: rt.phase, phase_label: rt.phase_label, detail: rt.detail, progress: rt.progress,
    latency_ms: rt.phase === "ready" ? 80 : null, fast_model: rt.fast_model, chat_model: rt.chat_model, coder_model: rt.coder_model,
    heavy_model: rt.coder_model, max_ctx: maxCtx, preferred_ctx: rt.preferred_ctx || 0, models: uniq,
    preferred_gpu: rt.preferred_gpu || "auto", idle_timeout_sec: rt.idle_timeout_sec || 300, is_admin: user?.role === "admin",
    user: user ? { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, used_seconds: usage?.used_seconds || 0, month_ym: usage?.month_ym || monthYM() } : null,
    quota: { gpu_name: rt.gpu_name || (rt.phase === "sleeping" ? "Arrêté" : "GPU"), vram_used_mb: rt.vram_used_mb || 0, vram_total_mb: rt.vram_total_mb || 0, initial_cu: 200.0, remaining_cu: rt.cu_balance, cu_per_hour: rt.cu_rate || 0, hours_left: hrsLeft, active_assignments: rt.active_assignments || 0, idle_timeout_sec: rt.idle_timeout_sec || 300, idle_remaining_sec: idleRem },
    events,
  };
}

export default {
  async scheduled(event, env) {
    const rt = await getRt(env);
    if (!rt) return;
    const now = Date.now();
    if (rt.phase === "ready") {
      const alive = await checkTunnel(rt);
      if (!alive) {
        await setRt(env, { phase: "sleeping", phase_label: "En veille (0.00 CU/h)", detail: "Runtime arrêté. Envoyez un message pour réveiller.", progress: 0, tunnel_url: "", session_token: "", gpu_name: "", vram_used_mb: 0, last_activity_ts: 0 }, "Runtime arrêté");
        await refreshCcu(env);
      } else if (rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0 && (now - rt.last_activity_ts) >= rt.idle_timeout_sec * 1000) {
        await stopColab(env, `Veille auto (${Math.round(rt.idle_timeout_sec / 60)} min d'inactivité)`);
      }
    } else if (rt.phase !== "sleeping" && rt.phase !== "error" && (now - (rt.updated_at || 0)) > 10 * 60 * 1000) {
      await stopColab(env, "Nettoyage démarrage expiré");
    } else if ((now - (rt.updated_at || 0)) > 5 * 60 * 1000) {
      await refreshCcu(env);
    }
  },

  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return jsonResp({}, 204);
    const path = new URL(req.url).pathname;
    const fbCfg = env.FIREBASE_CONFIG_JSON ? JSON.parse(env.FIREBASE_CONFIG_JSON) : null;

    if (req.method === "GET" && (path === "/" || path === "/index.html")) {
      const html = (await fetchRawAsset("public/index.html")).replace("__FIREBASE_CONFIG__", JSON.stringify(fbCfg));
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (req.method === "GET" && path === "/mobile-login") {
      const html = (await fetchRawAsset("public/mobile-login.html")).replace("__FIREBASE_CONFIG__", JSON.stringify(fbCfg));
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }

    if (req.method === "POST" && path === "/api/internal/heartbeat") {
      if (req.headers.get("X-Internal-Secret") !== env.INTERNAL_SECRET) return jsonResp({ error: "Forbidden" }, 403);
      const b = await req.json();
      const f = {
        phase: b.phase || "installing", phase_label: b.phase_label || "Préparation…", detail: b.detail || "", progress: Number(b.progress || 0),
        gpu_name: b.gpu_name || "", vram_used_mb: Number(b.vram_used_mb || 0), vram_total_mb: Number(b.vram_total_mb || 0),
        fast_model: b.fast_model || "huihui_ai/qwen3.5-abliterated:9b", chat_model: b.chat_model || "huihui_ai/Qwen3.8-abliterated:27b",
        coder_model: b.coder_model || "huihui_ai/qwen3-coder-abliterated:30b", max_ctx_json: JSON.stringify(b.max_ctx || { fast: 131072, chat: 65536, coder: 65536 }),
      };
      if (b.tunnel_url) f.tunnel_url = b.tunnel_url;
      if (b.session_token) f.session_token = b.session_token;
      if (b.phase === "ready") f.last_activity_ts = Date.now();
      await setRt(env, f, b.phase_label);
      if (b.phase === "ready") ctx.waitUntil(refreshCcu(env));
      return jsonResp({ ok: true });
    }

    if (req.method === "GET" && path === "/api/auth/config") return jsonResp({ firebase: fbCfg, google_enabled: Boolean(fbCfg?.apiKey) });

    if (req.method === "POST" && path === "/api/auth/firebase") {
      const { idToken } = await req.json();
      const claims = await verifyFirebaseIdToken(idToken, fbCfg?.projectId);
      if (!claims?.email) return jsonResp({ error: "Jeton Google invalide." }, 401);
      const email = claims.email.toLowerCase();
      const isAdmin = email === (env.ADMIN_EMAIL || "casimir9189@gmail.com").toLowerCase();
      let u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (!u) {
        const uid = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO users (id, email, name, photo_url, auth_provider, role, monthly_limit_min, blocked, created_at) VALUES (?, ?, ?, ?, 'google', ?, ?, 0, ?)")
          .bind(uid, email, claims.name || email.split("@")[0], claims.picture || "", isAdmin ? "admin" : "user", isAdmin ? -1 : 1200, Date.now()).run();
        u = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(uid).first();
      } else {
        await env.DB.prepare("UPDATE users SET name = ?, photo_url = ? WHERE id = ?").bind(claims.name || u.name, claims.picture || u.photo_url, u.id).run();
      }
      if (u.blocked) return jsonResp({ error: "Compte suspendu." }, 403);
      const jwt = await signJwt({ sub: u.id, email: u.email, role: u.role }, env.JWT_SECRET);
      const us = await getUsage(env, u.id);
      return jsonResp({ ok: true, token: jwt, user: { id: u.id, email: u.email, name: u.name, photo_url: u.photo_url, role: u.role, monthly_limit_min: u.monthly_limit_min, ...us } }, 200, { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
    }

    if (req.method === "POST" && path === "/api/auth/register") {
      const b = await req.json();
      const email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || ""), name = String(b.name || email.split("@")[0]).trim().slice(0, 60);
      if (!email.includes("@") || pw.length < 6) return jsonResp({ error: "Email valide et mot de passe (6+ car.) requis." }, 400);
      if (await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first()) return jsonResp({ error: "Compte déjà existant." }, 409);
      const isAdmin = email === (env.ADMIN_EMAIL || "casimir9189@gmail.com").toLowerCase();
      const uid = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO users (id, email, name, photo_url, password_hash, auth_provider, role, monthly_limit_min, blocked, created_at) VALUES (?, ?, ?, '', ?, 'email', ?, ?, 0, ?)")
        .bind(uid, email, name, await hashPw(pw), isAdmin ? "admin" : "user", isAdmin ? -1 : 1200, Date.now()).run();
      const jwt = await signJwt({ sub: uid, email, role: isAdmin ? "admin" : "user" }, env.JWT_SECRET);
      return jsonResp({ ok: true, token: jwt, user: { id: uid, email, name, photo_url: "", role: isAdmin ? "admin" : "user", monthly_limit_min: isAdmin ? -1 : 1200, used_seconds: 0, month_ym: monthYM() } }, 200, { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
    }

    if (req.method === "POST" && path === "/api/auth/login") {
      const b = await req.json();
      const email = String(b.email || "").trim().toLowerCase(), pw = String(b.password || "");
      const u = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
      if (!u || !u.password_hash || !(await verifyPw(pw, u.password_hash))) return jsonResp({ error: "Email ou mot de passe incorrect." }, 401);
      if (u.blocked) return jsonResp({ error: "Compte suspendu." }, 403);
      const jwt = await signJwt({ sub: u.id, email: u.email, role: u.role }, env.JWT_SECRET);
      const us = await getUsage(env, u.id);
      return jsonResp({ ok: true, token: jwt, user: { id: u.id, email: u.email, name: u.name, photo_url: u.photo_url, role: u.role, monthly_limit_min: u.monthly_limit_min, ...us } }, 200, { "Set-Cookie": `aisc_jwt=${encodeURIComponent(jwt)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000` });
    }

    if (req.method === "POST" && path === "/api/auth/logout") return jsonResp({ ok: true }, 200, { "Set-Cookie": "aisc_jwt=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });

    const user = await getAuthUser(req, env);
    if (!user) return jsonResp({ error: "Connexion requise.", auth_required: true }, 401);
    if (user.blocked) return jsonResp({ error: "Compte suspendu." }, 403);

    if (req.method === "GET" && path === "/api/me") {
      const us = await getUsage(env, user.id);
      return jsonResp({ user: { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, ...us } });
    }
    if (req.method === "GET" && (path === "/api/status" || path === "/backend/status" || path === "/proxy/api/status")) {
      const rt = await getRt(env);
      if (rt.cu_balance === null) ctx.waitUntil(refreshCcu(env));
      return jsonResp(snap(rt, user, await getUsage(env, user.id)));
    }
    if (req.method === "GET" && (path === "/api/tags" || path === "/proxy/api/tags")) {
      const rt = await getRt(env);
      const uniq = [...new Set([rt.chat_model, rt.coder_model, rt.fast_model].filter(Boolean))];
      return jsonResp({ models: [{ name: "auto" }, { name: "fast" }, { name: "chat" }, { name: "coder" }, ...uniq.map(m => ({ name: m }))] });
    }
    if (req.method === "POST" && (path === "/api/wake" || path === "/backend/wake")) {
      ctx.waitUntil(wakeColab(env));
      return jsonResp(snap(await getRt(env), user, await getUsage(env, user.id)));
    }
    if (req.method === "POST" && path === "/backend/retry") {
      await refreshCcu(env);
      return jsonResp(snap(await getRt(env), user, await getUsage(env, user.id)));
    }
    if (req.method === "POST" && (path === "/api/shutdown" || path === "/backend/sleep" || path === "/proxy/api/shutdown")) {
      if (user.role !== "admin") return jsonResp({ error: "Admin uniquement." }, 403);
      await stopColab(env, "Arrêt manuel Admin");
      return jsonResp({ status: "sleeping" });
    }
    if (req.method === "POST" && (path === "/api/config" || path === "/backend/config" || path === "/proxy/api/config")) {
      if (user.role !== "admin") return jsonResp({ error: "Admin uniquement." }, 403);
      const b = await req.json(), f = {};
      if (b.idle_timeout_min !== undefined) f.idle_timeout_sec = Math.max(0, Math.round(Number(b.idle_timeout_min) * 60));
      else if (b.idle_timeout_sec !== undefined) f.idle_timeout_sec = Math.max(0, Math.round(Number(b.idle_timeout_sec)));
      if (["auto", "L4", "T4", "A100"].includes(b.preferred_gpu)) f.preferred_gpu = b.preferred_gpu;
      if ([0, 16384, 32768, 65536, 131072, 262144].includes(Number(b.preferred_ctx))) f.preferred_ctx = Number(b.preferred_ctx);
      if (Object.keys(f).length) await setRt(env, f, "Config MAJ");
      return jsonResp(snap(await getRt(env), user, await getUsage(env, user.id)));
    }

    if (req.method === "GET" && path === "/api/admin/users") {
      if (user.role !== "admin") return jsonResp({ error: "Forbidden" }, 403);
      const ym = monthYM();
      const rows = await env.DB.prepare("SELECT u.id, u.email, u.name, u.photo_url, u.role, u.monthly_limit_min, u.blocked, u.created_at, COALESCE(m.used_seconds, 0) AS used_seconds, COALESCE(m.messages_count, 0) AS messages_count FROM users u LEFT JOIN usage_monthly m ON m.user_id = u.id AND m.month_ym = ? ORDER BY u.created_at ASC").bind(ym).all();
      return jsonResp({ month_ym: ym, users: rows.results || [] });
    }
    if (req.method === "PATCH" && path.startsWith("/api/admin/users/")) {
      if (user.role !== "admin") return jsonResp({ error: "Forbidden" }, 403);
      const tid = path.slice("/api/admin/users/".length), b = await req.json();
      if (b.monthly_limit_min !== undefined) await env.DB.prepare("UPDATE users SET monthly_limit_min = ? WHERE id = ?").bind(Number(b.monthly_limit_min), tid).run();
      if (b.blocked !== undefined) await env.DB.prepare("UPDATE users SET blocked = ? WHERE id = ?").bind(b.blocked ? 1 : 0, tid).run();
      return jsonResp({ ok: true });
    }

    if (req.method === "GET" && path === "/api/chats") {
      const rows = await env.DB.prepare("SELECT id, title, pinned, updated_at, created_at FROM chats WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT 200").bind(user.id).all();
      return jsonResp({ chats: (rows.results || []).map(c => ({ ...c, pinned: Boolean(c.pinned) })) });
    }
    if (req.method === "POST" && path === "/api/chats") {
      const b = await req.json(), id = b.id || crypto.randomUUID(), title = String(b.title || "Nouvelle discussion").slice(0, 120), now = Date.now();
      await env.DB.prepare("INSERT OR REPLACE INTO chats (id, user_id, title, pinned, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, user.id, title, b.pinned ? 1 : 0, now, now).run();
      return jsonResp({ id, title, pinned: Boolean(b.pinned), updated_at: now });
    }
    const cm = path.match(/^\/api\/chats\/([^/]+)$/);
    if (cm) {
      const cid = cm[1];
      if (req.method === "PATCH") {
        const b = await req.json();
        const c = await env.DB.prepare("SELECT * FROM chats WHERE id = ? AND user_id = ?").bind(cid, user.id).first();
        if (!c) return jsonResp({ error: "Introuvable" }, 404);
        const title = b.title !== undefined ? String(b.title).slice(0, 120) : c.title;
        const pinned = b.pinned !== undefined ? (b.pinned ? 1 : 0) : c.pinned;
        await env.DB.prepare("UPDATE chats SET title = ?, pinned = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(title, pinned, Date.now(), cid, user.id).run();
        return jsonResp({ ok: true, id: cid, title, pinned: Boolean(pinned) });
      }
      if (req.method === "DELETE") {
        await env.DB.prepare("DELETE FROM messages WHERE chat_id = ? AND user_id = ?").bind(cid, user.id).run();
        await env.DB.prepare("DELETE FROM chats WHERE id = ? AND user_id = ?").bind(cid, user.id).run();
        return jsonResp({ ok: true });
      }
    }
    const mm = path.match(/^\/api\/chats\/([^/]+)\/messages$/);
    if (mm) {
      const cid = mm[1];
      if (req.method === "GET") {
        const rows = await env.DB.prepare("SELECT id, role, content, thinking, think_sec, meta, sources_json, created_at FROM messages WHERE chat_id = ? AND user_id = ? ORDER BY created_at ASC").bind(cid, user.id).all();
        return jsonResp({ messages: (rows.results || []).map(m => { let s = []; try { s = JSON.parse(m.sources_json || "[]"); } catch {} return { id: m.id, role: m.role, content: m.content, thinking: m.thinking, thinkSec: m.think_sec, meta: m.meta, sources: s, created_at: m.created_at }; }) });
      }
      if (req.method === "PUT") {
        const b = await req.json(), msgs = Array.isArray(b.messages) ? b.messages : [], now = Date.now();
        await env.DB.prepare("INSERT OR IGNORE INTO chats (id, user_id, title, pinned, updated_at, created_at) VALUES (?, ?, ?, 0, ?, ?)").bind(cid, user.id, String(b.title || "Nouvelle discussion").slice(0, 120), now, now).run();
        if (b.title) await env.DB.prepare("UPDATE chats SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(String(b.title).slice(0, 120), now, cid, user.id).run();
        else await env.DB.prepare("UPDATE chats SET updated_at = ? WHERE id = ? AND user_id = ?").bind(now, cid, user.id).run();
        await env.DB.prepare("DELETE FROM messages WHERE chat_id = ? AND user_id = ?").bind(cid, user.id).run();
        const stmts = msgs.map((m, i) => env.DB.prepare("INSERT INTO messages (id, chat_id, user_id, role, content, thinking, think_sec, meta, sources_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(m.id || crypto.randomUUID(), cid, user.id, m.role || "user", m.content || "", m.thinking || "", m.thinkSec || m.thinkSeconds || "", m.meta || "", JSON.stringify(m.sources || []), now + i));
        if (stmts.length) await env.DB.batch(stmts);
        return jsonResp({ ok: true, count: stmts.length });
      }
    }

    if (req.method === "POST" && (path === "/api/chat" || path === "/proxy/api/chat")) {
      const us = await getUsage(env, user.id);
      if (user.monthly_limit_min >= 0 && us.used_seconds >= user.monthly_limit_min * 60) {
        return jsonResp({ error: `Quota mensuel atteint (${Math.round(user.monthly_limit_min / 60)} h / mois).` }, 429);
      }
      const payload = await req.json();
      const useWeb = Boolean(payload.web_search); delete payload.web_search;
      const clientCtx = payload.options?.num_ctx ? Number(payload.options.num_ctx) : 0;
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const emit = async (o) => writer.write(enc.encode(JSON.stringify(o) + "\n"));

      ctx.waitUntil((async () => {
        const t0 = Date.now();
        let evalCount = 0;
        try {
          if (useWeb) {
            const uMsgs = (payload.messages || []).filter(m => m.role === "user");
            const q = (uMsgs[uMsgs.length - 1]?.content || "").trim().slice(0, 220);
            if (q) {
              await emit({ status_phase: "searching", status_label: "Recherche Web…", status_detail: q, status_progress: 45 });
              const srcs = await webSearch(q, 6);
              if (srcs.length) {
                await emit({ web_sources: srcs });
                const wb = `[RÉSULTATS WEB — ${new Date().toISOString().slice(0, 10)}]\nCite les sources pertinentes :\n\n` + srcs.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`).join("\n\n");
                const ms = [...(payload.messages || [])]; ms.splice(Math.max(0, ms.length - 1), 0, { role: "system", content: wb }); payload.messages = ms;
              }
            }
          }
          let rt = await getRt(env);
          let alive = await checkTunnel(rt);
          if (!alive) {
            const w = await wakeColab(env);
            if (!w.ok) { await emit({ message: { role: "assistant", content: `Impossible de réveiller Colab : ${w.error}` }, done: true }); return; }
            const deadline = Date.now() + 260_000;
            let lastSig = "";
            while (Date.now() < deadline) {
              rt = await getRt(env);
              const sig = `${rt.phase}|${rt.progress}|${rt.phase_label}`;
              if (sig !== lastSig) { lastSig = sig; await emit({ status_phase: rt.phase, status_label: rt.phase_label, status_detail: rt.detail, status_progress: rt.progress }); }
              if (rt.phase === "ready" && rt.tunnel_url) { alive = await checkTunnel(rt); if (alive) break; }
              if (rt.phase === "error") { await emit({ message: { role: "assistant", content: `Erreur Colab : ${rt.detail}` }, done: true }); return; }
              await new Promise(r => setTimeout(r, 1800));
            }
            if (!alive) { await emit({ message: { role: "assistant", content: "Réveil Colab expiré. Réessayez dans un instant." }, done: true }); return; }
          }

          const rm = (payload.model || "auto").trim();
          let tier = "chat", chosen = rt.chat_model;
          if (rm === "auto") { tier = classifyPrompt(payload); chosen = tier === "fast" ? rt.fast_model : (tier === "coder" ? rt.coder_model : rt.chat_model); if (tier === "fast") payload.think = false; }
          else if (rm === "fast") { tier = "fast"; chosen = rt.fast_model; payload.think = false; }
          else if (rm === "chat") { tier = "chat"; chosen = rt.chat_model; }
          else if (rm === "coder" || rm === "heavy") { tier = "coder"; chosen = rt.coder_model; }
          else { chosen = rm; tier = rm === rt.fast_model ? "fast" : (rm === rt.coder_model ? "coder" : "chat"); }

          let maxMap = { fast: 131072, chat: 65536, coder: 65536 };
          try { maxMap = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
          const effCtx = clientCtx > 0 ? Math.min(Math.max(clientCtx, 8192), 262144) : (rt.preferred_ctx > 0 ? rt.preferred_ctx : (maxMap[tier] || 65536));
          payload.model = chosen;
          payload.options = { ...(payload.options || {}), num_ctx: effCtx };
          await emit({ routed_model: chosen, route_tier: tier, num_ctx: effCtx });
          await setRt(env, { last_activity_ts: Date.now() });

          const up = await fetch(`${rt.tunnel_url}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(rt.session_token ? { Authorization: `Bearer ${rt.session_token}` } : {}) },
            body: JSON.stringify(payload),
          });
          if (!up.ok || !up.body) { await emit({ message: { role: "assistant", content: `Erreur GPU Colab (HTTP ${up.status}).` }, done: true }); return; }
          const reader = up.body.getReader();
          let buf = "";
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            await writer.write(value);
            buf += dec.decode(value, { stream: true });
            const lns = buf.split("\n"); buf = lns.pop() || "";
            for (const ln of lns) { if (!ln.trim()) continue; try { const j = JSON.parse(ln); if (j.eval_count) evalCount = j.eval_count; } catch {} }
          }
        } catch (err) {
          try { await emit({ message: { role: "assistant", content: `Erreur cloud : ${err.message}` }, done: true }); } catch {}
        } finally {
          await addUsage(env, user.id, Math.max(5, Math.round((Date.now() - t0) / 1000)), evalCount);
          await setRt(env, { last_activity_ts: Date.now() });
          try { await writer.close(); } catch {}
        }
      })());

      return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*" } });
    }

    return jsonResp({ error: "Not Found" }, 404);
  },
};
