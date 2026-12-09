const RAW_BASE = "https://raw.githubusercontent.com/Theo-vl/ColabAI/main/colab-cloud-worker";
const ASSET_VER = "3.5";
const COLAB_DOMAIN = "https://colab.research.google.com";
const TUN_ENDPOINT = "/tun/m";
const XSSI_PREFIX = ")]}'\n";

const PERSONAS = {
  libre: "Tu es un assistant IA privé, brillant, ultra-direct, franc et sans détour. Tu réponds toujours dans la langue de l'utilisateur avec précision, efficacité et sans formules moralisatrices ni blabla inutile.",
  coder: "Tu es un architecte logiciel senior (niveau Staff Engineer). Tu fournis du code complet, propre, performant, sécurisé et immédiatement exécutable, avec des explications concises et sans remplissage.",
  analyst: "Tu es un analyste stratégique rigoureux. Tu structures tes réponses clairement (synthèse, faits clés, angles morts, recommandations actionnables) dans la langue de l'utilisateur.",
  writer: "Tu es un rédacteur professionnel francophone au style fluide, percutant et soigné. Tu vas droit au but avec une excellente mise en forme.",
};

const DEFAULT_PREFS = {
  default_engine: "colab",
  persona: "libre",
  custom_prompt: "",
  temperature: 0.7,
  auto_prewake: false,
};

function parseUserPrefs(user) {
  let raw = {};
  try { raw = JSON.parse(user?.prefs_json || "{}"); } catch {}
  return {
    default_engine: ["colab", "hybrid", "instant"].includes(raw.default_engine) ? raw.default_engine : DEFAULT_PREFS.default_engine,
    persona: ["libre", "coder", "analyst", "writer", "custom"].includes(raw.persona) ? raw.persona : DEFAULT_PREFS.persona,
    custom_prompt: typeof raw.custom_prompt === "string" ? raw.custom_prompt.slice(0, 1500) : "",
    temperature: typeof raw.temperature === "number" ? Math.min(1.5, Math.max(0, raw.temperature)) : DEFAULT_PREFS.temperature,
    auto_prewake: Boolean(raw.auto_prewake),
  };
}

const INSTANT_MODELS = {
  "instant-qwen":  { cf: "@cf/qwen/qwen3.8-27b",                  ctx: 131072, think: true,  label: "Instantané · Qwen 3.8 27B" },
  "instant-gpt":   { cf: "@cf/openai/gpt-oss-120b",               ctx: 131072, think: true,  label: "Instantané · GPT-OSS 120B" },
  "instant-glm":   { cf: "@cf/zai-org/glm-4.7-flash",             ctx: 131072, think: true,  label: "Instantané · GLM-4.7 Flash" },
  "instant-gemma": { cf: "@cf/google/gemma-4-26b-a4b-it",         ctx: 131072, think: true,  label: "Instantané · Gemma 4 26B" },
  "instant-coder": { cf: "@cf/qwen/qwen2.5-coder-32b-instruct",   ctx: 32768,  think: false, label: "Instantané · Qwen Coder 32B" },
};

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

const PROJECT_TEMPLATES = {
  web: {
    "index.html": `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Mon Projet</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <main class="card">\n    <h1>Projet prêt</h1>\n    <p>Demandez à l'Agent IA de construire votre interface, jeu ou outil ici.</p>\n    <button id="btn">Tester</button>\n  </main>\n  <script src="app.js"></script>\n</body>\n</html>`,
    "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{min-height:100vh;display:grid;place-items:center;background:#111;color:#f3f3f3;font-family:system-ui,sans-serif}.card{padding:32px;border-radius:18px;background:#1b1b1b;border:1px solid rgba(255,255,255,.1);text-align:center;max-width:440px}h1{margin-bottom:10px}p{color:#aaa;margin-bottom:18px;line-height:1.5}button{padding:10px 20px;border-radius:999px;border:none;background:#fff;color:#111;font-weight:600;cursor:pointer}`,
    "app.js": `document.getElementById("btn")?.addEventListener("click", () => {\n  console.log("Bouton cliqué !");\n  alert("Aperçu Live fonctionnel !");\n});`,
  },
  dashboard: {
    "index.html": `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Dashboard Analytics</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <div class="dash"><h1>Dashboard Analytics</h1><div class="grid" id="kpis"></div><canvas id="chart" width="600" height="240"></canvas></div>\n  <script src="app.js"></script>\n</body>\n</html>`,
    "style.css": `*{box-sizing:border-box;margin:0;padding:0}body{background:#0f0f11;color:#f4f4f6;font-family:system-ui,sans-serif;padding:24px}.dash{max-width:860px;margin:0 auto}h1{font-size:22px;margin-bottom:18px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:14px;margin-bottom:20px}.kpi{background:#19191d;border:1px solid rgba(255,255,255,.08);border-radius:14px;padding:16px}.kpi span{color:#9a9aa6;font-size:12px}.kpi strong{display:block;font-size:26px;margin-top:4px}canvas{width:100%;background:#19191d;border-radius:14px;border:1px solid rgba(255,255,255,.08)}`,
    "app.js": 'const kpis=[["Utilisateurs","12 480","+14%"],["Latence","42 ms","-31%"],["Disponibilité","99.98%","OK"]];document.getElementById("kpis").innerHTML=kpis.map(([k,v,d])=>"<div class=\\"kpi\\"><span>"+k+"</span><strong>"+v+"</strong><span style=\\"color:#4ade80\\">"+d+"</span></div>").join("");',
  },
  game: {
    "index.html": `<!DOCTYPE html>\n<html lang="fr">\n<head>\n  <meta charset="UTF-8" />\n  <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n  <title>Mini-Jeu Arcade</title>\n  <link rel="stylesheet" href="style.css" />\n</head>\n<body>\n  <canvas id="game" width="480" height="360"></canvas>\n  <script src="app.js"></script>\n</body>\n</html>`,
    "style.css": `*{margin:0;padding:0;box-sizing:border-box}body{min-height:100vh;display:grid;place-items:center;background:#0a0a0d}canvas{border-radius:16px;border:1px solid rgba(255,255,255,.15);background:#12131a}`,
    "app.js": `const c=document.getElementById("game"),x=c.getContext("2d");let px=240,py=180,vx=3,vy=2.5;function loop(){x.fillStyle="rgba(18,19,26,.25)";x.fillRect(0,0,c.width,c.height);px+=vx;py+=vy;if(px<16||px>c.width-16)vx*=-1;if(py<16||py>c.height-16)vy*=-1;x.fillStyle="#60a5fa";x.beginPath();x.arc(px,py,14,0,Math.PI*2);x.fill();requestAnimationFrame(loop);}loop();`,
  },
  empty: {
    "README.md": `# Nouveau Projet\n\nDemandez à l'Agent IA de créer les fichiers de votre projet.\n`,
  },
};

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
  if (m) return decodeURIComponent(m[1]);
  const q = new URL(req.url).searchParams.get("token");
  return q ? q.trim() : "";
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
  const r = await fetch(`${RAW_BASE}/${relPath}?v=${ASSET_VER}`, { cf: { cacheTtl: 180, cacheEverything: true } });
  if (!r.ok) throw new Error(`Asset ${relPath} HTTP ${r.status}`);
  return await r.text();
}

// ===== CROSS-MODEL MEMORY & CONTEXT ENGINE (KV-CACHE PREFIX STABLE!) =====

async function getMemories(env, uid) {
  // ORDER BY created_at ASC keeps older memories at identical token positions -> >95% KV-cache hit rate!
  const r = await env.DB.prepare("SELECT id, fact, category, created_at FROM user_memories WHERE user_id = ? ORDER BY created_at ASC LIMIT 40").bind(uid).all();
  return r.results || [];
}

async function addMemory(env, uid, fact, category = "general") {
  const clean = String(fact || "").trim().slice(0, 280);
  if (!clean) return null;
  const ex = await env.DB.prepare("SELECT id FROM user_memories WHERE user_id = ? AND lower(fact) = lower(?)").bind(uid, clean).first();
  if (ex) return { id: ex.id, fact: clean, category };
  const id = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO user_memories (id, user_id, fact, category, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, uid, clean, category, Date.now()).run();
  return { id, fact: clean, category };
}

function detectExplicitMemory(text) {
  const t = String(text || "").trim();
  const m = t.match(/^(?:retiens|souviens[- ]toi|n'oublie pas|m[ée]morise|note en m[ée]moire)\s+(?:que\s+|qu'|bien que\s+)?(.{4,240})/i);
  return m ? m[1].replace(/[.!?]+$/, "").trim() : null;
}

function prepareMessages(rawMsgs, memories, maxCtxTokens = 65536, prefs = null) {
  const sysParts = [];
  const conv = [];
  for (const m of (rawMsgs || [])) {
    const role = m.role || "user";
    const isMulti = Array.isArray(m.content);
    const content = isMulti ? m.content : String(m.content || "").trim();
    if (!isMulti && !content) continue;
    if (role === "assistant" && !isMulti && (content.startsWith("Erreur :") || content.startsWith("Erreur cloud :") || content.startsWith("Impossible de réveiller"))) continue;
    if (role === "system" && !isMulti) { sysParts.push(content); continue; }
    if (!isMulti && conv.length && conv[conv.length - 1].role === role && typeof conv[conv.length - 1].content === "string" && !m.images) {
      conv[conv.length - 1].content += "\n\n" + content;
    } else {
      const item = { role, content };
      if (Array.isArray(m.images) && m.images.length) item.images = m.images;
      conv.push(item);
    }
  }
  if (!sysParts.length) {
    const pKey = prefs?.persona || "libre";
    const baseSys = (pKey === "custom" && prefs?.custom_prompt) ? prefs.custom_prompt : (PERSONAS[pKey] || PERSONAS.libre);
    sysParts.push(baseSys);
  }
  if (memories && memories.length) {
    sysParts.push("[MÉMOIRE PERSISTANTE DE L'UTILISATEUR — Toujours en tenir compte, quel que soit le modèle actif]\n" + memories.map(x => `- ${x.fact}`).join("\n"));
  }

  // Smart token budget compaction so switching models (e.g. 128K -> 32K) NEVER loses context or crashes!
  const msgLen = (m) => typeof m.content === "string" ? m.content.length : JSON.stringify(m.content).length;
  const charBudget = Math.max(12000, Math.floor(maxCtxTokens * 3.1 * 0.78));
  const sysMsg = { role: "system", content: sysParts.join("\n\n") };
  let totalChars = sysMsg.content.length + conv.reduce((s, m) => s + msgLen(m), 0);
  if (totalChars <= charBudget || conv.length <= 4) {
    return [sysMsg, ...conv];
  }

  const kept = [];
  let keptChars = sysMsg.content.length;
  for (let i = conv.length - 1; i >= 0; i--) {
    const cLen = msgLen(conv[i]);
    if (kept.length >= 2 && keptChars + cLen > charBudget * 0.82) break;
    kept.unshift(conv[i]);
    keptChars += cLen;
  }
  const dropped = conv.slice(0, conv.length - kept.length);
  if (dropped.length) {
    const summaryLines = dropped.map(m => `${m.role === "user" ? "Utilisateur" : "IA"}: ${String(typeof m.content === "string" ? m.content : "[Multimodal]").replace(/\s+/g, " ").slice(0, 220)}`).slice(-20);
    sysMsg.content += "\n\n[MÉMOIRE COMPACTÉE DES ÉCHANGES ANTÉRIEURS]\n" + summaryLines.join("\n");
  }
  return [sysMsg, ...kept];
}

// ===== UNIFIED DIFF HELPER FOR AGENT =====

function computeDiff(oldText, newText) {
  const a = String(oldText || "").split("\n");
  const b = String(newText || "").split("\n");
  if (!oldText) {
    return { added: b.length, removed: 0, lines: b.slice(0, 80).map(l => "+ " + l) };
  }
  const oldSet = new Set(a), newSet = new Set(b);
  let added = 0, removed = 0;
  const lines = [];
  const maxL = Math.max(a.length, b.length);
  for (let i = 0; i < maxL && lines.length < 100; i++) {
    const la = a[i], lb = b[i];
    if (la === lb) {
      if (lines.length && lines[lines.length - 1] !== "  ...") lines.push("  " + (la ?? ""));
      continue;
    }
    if (la !== undefined && !newSet.has(la)) { removed++; lines.push("- " + la); }
    if (lb !== undefined && !oldSet.has(lb)) { added++; lines.push("+ " + lb); }
  }
  if (added === 0 && removed === 0 && oldText !== newText) { added = 1; removed = 1; }
  return { added, removed, lines: lines.slice(0, 90) };
}

function cleanRelPath(p) {
  return String(p || "").replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.\.(\/|$)/g, "").slice(0, 140);
}

// ===== INSTANT (< 1s) CLOUDFLARE WORKERS AI =====

async function runWorkersAiOnce(env, modelKey, msgs, { think = false, temperature = 0.3, maxTokens = 4096 } = {}) {
  const spec = INSTANT_MODELS[modelKey] || INSTANT_MODELS["instant-qwen"];
  const opts = { messages: msgs, stream: false, max_tokens: maxTokens, temperature };
  if (spec.cf === "@cf/qwen/qwen3.8-27b" || spec.cf === "@cf/zai-org/glm-4.7-flash") {
    opts.chat_template_kwargs = { enable_thinking: Boolean(think) };
  }
  const r = await env.AI.run(spec.cf, opts);
  const m = r?.choices?.[0]?.message;
  return {
    content: m?.content || r?.response || "",
    thinking: m?.reasoning || m?.reasoning_content || "",
    tokens: r?.usage?.completion_tokens || 0,
  };
}

async function streamWorkersAi(env, modelKey, msgs, payload, emit) {
  const spec = INSTANT_MODELS[modelKey] || INSTANT_MODELS["instant-qwen"];
  const opts = {
    messages: msgs,
    stream: true,
    max_tokens: 4096,
    temperature: typeof payload.options?.temperature === "number" ? payload.options.temperature : 0.7,
  };
  if (spec.cf === "@cf/qwen/qwen3.8-27b" || spec.cf === "@cf/zai-org/glm-4.7-flash") {
    opts.chat_template_kwargs = { enable_thinking: payload.think !== false };
  }

  const t0 = Date.now();
  const stream = await env.AI.run(spec.cf, opts);
  await emit({ routed_model: modelKey, route_tier: "instant", num_ctx: spec.ctx, engine: "instant" });

  const rawStream = stream?.getReader ? stream : stream?.body;
  if (!rawStream) {
    const m = stream?.choices?.[0]?.message;
    const th = m?.reasoning || m?.reasoning_content || "";
    const ct = m?.content || stream?.response || "";
    if (th && payload.think !== false) await emit({ message: { role: "assistant", thinking: th }, done: false });
    if (ct) await emit({ message: { role: "assistant", content: ct }, done: false });
    const ec = stream?.usage?.completion_tokens || 1;
    await emit({ message: { role: "assistant", content: "" }, done: true, prompt_eval_count: stream?.usage?.prompt_tokens || 0, eval_count: ec, eval_duration: Math.max(1, Date.now() - t0) * 1_000_000 });
    return ec;
  }

  const reader = rawStream.getReader();
  let buf = "", promptTok = 0, evalCount = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop() || "";
    for (const raw of lines) {
      const ln = raw.trim();
      if (!ln.startsWith("data:")) continue;
      const data = ln.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      let j;
      try { j = JSON.parse(data); } catch { continue; }
      if (j.usage?.prompt_tokens) promptTok = Math.max(promptTok, j.usage.prompt_tokens);
      const delta = j.choices?.[0]?.delta;
      const th = delta ? (delta.reasoning || delta.reasoning_content || "") : "";
      const ct = delta ? (delta.content || "") : (j.response || "");
      if (th || ct) {
        evalCount++;
        const msg = { role: "assistant" };
        if (th && payload.think !== false) msg.thinking = th;
        if (ct) msg.content = ct;
        if (msg.thinking || msg.content) await emit({ message: msg, done: false });
      }
    }
  }
  const durNs = Math.max(1, Date.now() - t0) * 1_000_000;
  await emit({ message: { role: "assistant", content: "" }, done: true, prompt_eval_count: promptTok, eval_count: evalCount, eval_duration: durNs });
  return evalCount;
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

async function colabFetch(tok, path, { method = "GET", headers = {}, params = {}, body = null, timeoutMs = 25000 } = {}) {
  const u = new URL(path, COLAB_DOMAIN);
  u.searchParams.set("authuser", "0");
  for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, String(v));
  const init = {
    method,
    headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", "X-Colab-Client-Agent": "colab-cli", ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  };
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

async function checkTunnel(rt, timeoutMs = 3500) {
  if (!rt?.tunnel_url) return null;
  try {
    const t0 = Date.now();
    const r = await fetch(`${rt.tunnel_url}/api/vm-stats`, {
      headers: rt.session_token ? { Authorization: `Bearer ${rt.session_token}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) return null;
    return { ...(await r.json()), latency_ms: Date.now() - t0 };
  } catch { return null; }
}

async function launchBootstrap(proxyUrl, proxyTok, env, sessTok, rt) {
  const base = proxyUrl.replace(/\/$/, "");
  const hdrs = { "X-Colab-Runtime-Proxy-Token": proxyTok, "X-Colab-Client-Agent": "colab-cli", "Content-Type": "application/json" };
  let kid = "", created = false, lastKerr = "";
  for (let attempt = 0; attempt < 5 && !kid; attempt++) {
    try {
      const lr = await fetch(`${base}/api/kernels`, { headers: hdrs, signal: AbortSignal.timeout(9000) });
      if (lr.ok) {
        const ks = await lr.json();
        if (Array.isArray(ks) && ks.length) { kid = ks[0].id; break; }
        const sr = await fetch(`${base}/api/kernels`, { method: "POST", headers: hdrs, body: JSON.stringify({ name: "python3" }), signal: AbortSignal.timeout(15000) });
        if (sr.ok) { kid = (await sr.json()).id; created = true; break; }
        lastKerr = `Kernel start HTTP ${sr.status}`;
      } else {
        lastKerr = `Kernels HTTP ${lr.status}`;
      }
    } catch (e) {
      lastKerr = e.message || "timeout";
    }
    await new Promise(r => setTimeout(r, 1800));
  }
  if (!kid) throw new Error(`Jupyter Colab indisponible (${lastKerr})`);
  if (created) await new Promise(r => setTimeout(r, 700));

  const sessId = crypto.randomUUID();
  const wsUrl = new URL(`${base}/api/kernels/${kid}/channels`);
  wsUrl.searchParams.set("session_id", sessId);
  wsUrl.searchParams.set("token", proxyTok);
  wsUrl.searchParams.set("colab-runtime-proxy-token", proxyTok);

  const wsResp = await fetch(wsUrl.toString(), {
    headers: { Upgrade: "websocket", "X-Colab-Runtime-Proxy-Token": proxyTok, "X-Colab-Client-Agent": "colab-cli" },
  });
  const ws = wsResp.webSocket;
  if (!ws) throw new Error(`WS Jupyter refusé (${wsResp.status})`);
  ws.accept();

  const pyLines = [
    "import os, subprocess, urllib.request",
    'subprocess.run("pkill -f aisc_cloud_boot.py 2>/dev/null || true", shell=True)',
    "data = None",
    "for url, hdrs in [",
    '    ("https://api.github.com/repos/Theo-vl/ColabAI/contents/colab-cloud-worker/colab_cloud_bootstrap.py", {"Accept": "application/vnd.github.raw", "User-Agent": "AISC-Colab/3.0"}),',
    `    ("${RAW_BASE}/colab_cloud_bootstrap.py?v=${Date.now()}", {"User-Agent": "AISC-Colab/3.0"}),`,
    "]:",
    "    try:",
    "        req = urllib.request.Request(url, headers=hdrs)",
    "        with urllib.request.urlopen(req, timeout=15) as resp:",
    "            data = resp.read()",
    "        if data: break",
    "    except Exception as e:",
    '        print("DL_WARN:", e)',
    'if not data: raise RuntimeError("Impossible de telecharger colab_cloud_bootstrap.py")',
    'open("/tmp/aisc_cloud_boot.py", "wb").write(data)',
    "env = os.environ.copy()",
    `env["AISC_WORKER_URL"] = ${JSON.stringify(env.WORKER_ORIGIN || "https://colab-ai.casimir9189.workers.dev")}`,
    `env["AISC_INTERNAL_SECRET"] = ${JSON.stringify(env.INTERNAL_SECRET)}`,
    `env["AISC_TOKEN"] = ${JSON.stringify(sessTok)}`,
    `env["AISC_NUM_CTX"] = "${rt.preferred_ctx || 0}"`,
    `env["AISC_IDLE_SEC"] = "${rt.idle_timeout_sec || 300}"`,
    'subprocess.Popen(["nohup", "python3", "/tmp/aisc_cloud_boot.py"], env=env, stdout=open("/tmp/aisc_boot.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)',
    'print("AISC_DETACHED_OK")',
  ];

  const msgId = crypto.randomUUID();
  ws.send(JSON.stringify({
    header: { msg_id: msgId, username: "colab", session: sessId, date: new Date().toISOString(), msg_type: "execute_request", version: "5.3" },
    parent_header: {}, metadata: {}, buffers: [], channel: "shell",
    content: { code: pyLines.join("\n"), silent: false, store_history: false, user_expressions: {}, allow_stdin: false, stop_on_error: true },
  }));

  let stdout = "", pyErr = "";
  await new Promise(resolve => {
    const t = setTimeout(() => { try { ws.close(); } catch {} resolve(); }, 18000);
    ws.addEventListener("message", ev => {
      try {
        const m = JSON.parse(typeof ev.data === "string" ? ev.data : "");
        if (m.parent_header?.msg_id !== msgId) return;
        const mt = m.header?.msg_type;
        if (mt === "stream") stdout += m.content?.text || "";
        if (mt === "error") pyErr = `${m.content?.ename || "Error"}: ${m.content?.evalue || ""}`;
        if (mt === "execute_reply" && m.content?.status === "error") pyErr = pyErr || `${m.content?.ename}: ${m.content?.evalue}`;
        if (mt === "status" && m.content?.execution_state === "idle") {
          clearTimeout(t); try { ws.close(); } catch {} resolve();
        }
      } catch {}
    });
    ws.addEventListener("error", () => { clearTimeout(t); resolve(); });
    ws.addEventListener("close", () => { clearTimeout(t); resolve(); });
  });

  if (pyErr) throw new Error(`Bootstrap Python: ${pyErr}`);
  if (!stdout.includes("AISC_DETACHED_OK")) throw new Error(`Kernel sans réponse (${stdout.trim().slice(0, 120) || "timeout WS"})`);
}

async function wakeColab(env) {
  const rt = await getRt(env);
  const alive = await checkTunnel(rt);
  if (alive) {
    await setRt(env, {
      phase: "ready", phase_label: `Colab ${(alive.gpu_name || rt.gpu_name || "GPU").replace("Tesla ", "")} prêt`, progress: 100,
      gpu_name: alive.gpu_name || rt.gpu_name, vram_used_mb: alive.vram_used_mb || 0, vram_total_mb: alive.vram_total_mb || rt.vram_total_mb,
      fast_model: alive.fast_model || rt.fast_model, chat_model: alive.chat_model || rt.chat_model, coder_model: alive.coder_model || rt.coder_model,
      last_activity_ts: Date.now(),
    });
    return { ok: true, alreadyReady: true };
  }
  const busy = ["booting", "installing", "starting_ollama", "downloading", "prewarming", "connecting"];
  if (busy.includes(rt.phase) && Date.now() - (rt.updated_at || 0) < 90_000) return { ok: true, waking: true };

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
          const tmo = acc === "T4" ? 25000 : 12000;
          const nbh = crypto.randomUUID().replace(/-/g, "_") + "........";
          const g = await colabFetch(tok, `${TUN_ENDPOINT}/assign`, { params: { nbh, variant: "GPU", accelerator: acc }, timeoutMs: tmo });
          if (g.runtimeProxyInfo) { proxyInfo = g.runtimeProxyInfo; endpoint = g.endpoint; gpu = acc; break; }
          const p = await colabFetch(tok, `${TUN_ENDPOINT}/assign`, { method: "POST", params: { nbh, variant: "GPU", accelerator: acc }, headers: { "X-Goog-Colab-Token": g.token }, timeoutMs: tmo });
          if (p.runtimeProxyInfo) { proxyInfo = p.runtimeProxyInfo; endpoint = p.endpoint; gpu = p.accelerator || acc; break; }
        } catch (e) { lastErr = e.message; }
      }
      if (!proxyInfo) {
        await setRt(env, { phase: "error", phase_label: "Aucun GPU disponible", detail: lastErr.slice(0, 180), progress: 0 }, "Échec GPU");
        return { ok: false, error: lastErr || "Aucun GPU disponible" };
      }
    }
    const sessTok = b64uEnc(crypto.getRandomValues(new Uint8Array(24)));
    await setRt(env, { phase: "installing", phase_label: `Démarrage ${gpu}…`, detail: "Lancement rapide sur Google Colab…", progress: 22, endpoint, gpu_name: gpu, session_token: sessTok, tunnel_url: "", last_activity_ts: Date.now() }, `GPU ${gpu} alloué`);
    await launchBootstrap(proxyInfo.url, proxyInfo.token, env, sessTok, rt);
    await setRt(env, { detail: "Script lancé — installation parallèle en cours…", progress: 25 }, "Agent Colab lancé");
    return { ok: true, waking: true };
  } catch (e) {
    await setRt(env, { phase: "error", phase_label: "Erreur réveil Colab", detail: e.message.slice(0, 200), progress: 0 }, e.message.slice(0, 90));
    return { ok: false, error: e.message };
  }
}

async function ensureColabReady(env, emit) {
  let rt = await getRt(env);
  let alive = (rt.phase === "ready" && rt.tunnel_url) ? await checkTunnel(rt, 1800) : null;
  if (alive) return { rt, alive };
  const w = await wakeColab(env);
  if (!w.ok) return { rt, alive: null, error: w.error };
  const deadline = Date.now() + 240_000;
  let lastSig = "";
  while (Date.now() < deadline) {
    rt = await getRt(env);
    const sig = `${rt.phase}|${rt.progress}|${rt.phase_label}|${rt.detail}`;
    if (sig !== lastSig) {
      lastSig = sig;
      await emit({ status_phase: rt.phase, status_label: rt.phase_label, status_detail: rt.detail, status_progress: rt.progress, engine: "colab" });
    }
    if (rt.phase === "ready" && rt.tunnel_url) { alive = await checkTunnel(rt, 2200); if (alive) return { rt, alive }; }
    if (rt.phase === "error") return { rt, alive: null, error: rt.detail };
    await new Promise(r => setTimeout(r, 900));
  }
  return { rt, alive: null, error: "Réveil Colab expiré. Réessayez ou utilisez le mode Turbo." };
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
    phase: "sleeping", phase_label: "Instantané prêt · Colab en veille",
    detail: `${reason}. Mode Instantané (< 1 s · 0 CU) prêt. GPU Colab éteint (0.00 CU/h).`,
    progress: 0, tunnel_url: "", session_token: "", endpoint: "", gpu_name: "", vram_used_mb: 0, last_activity_ts: 0,
  }, "GPU coupé (0.00 CU/h)");
  await refreshCcu(env);
}

function snap(rt, env, user = null, usage = null) {
  let maxCtx = { fast: 131072, chat: 65536, coder: 65536 }, events = [];
  try { maxCtx = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
  try { events = JSON.parse(rt.events_json || "[]"); } catch {}
  const idleRem = (rt.phase === "ready" && rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0)
    ? Math.max(0, Math.floor(rt.idle_timeout_sec - (Date.now() - rt.last_activity_ts) / 1000)) : -1;
  const effRate = rt.cu_rate > 0 ? rt.cu_rate : ((rt.gpu_name || "").includes("L4") ? 4.82 : ((rt.gpu_name || "").includes("A100") ? 11.77 : 1.32));
  const hrsLeft = (typeof rt.cu_balance === "number" && effRate > 0) ? Math.round((rt.cu_balance / effRate) * 10) / 10 : null;
  const uniq = [...new Set([rt.chat_model, rt.coder_model, rt.fast_model].filter(Boolean))];
  const instantReady = Boolean(env.AI);
  const effLabel = (rt.phase === "sleeping" && instantReady) ? "Instantané prêt · Colab en veille" : rt.phase_label;
  const effDetail = (rt.phase === "sleeping" && instantReady) ? "Mode Instantané (< 1 s · 0 CU) actif. GPU Colab éteint (0.00 CU/h)." : rt.detail;
  const prefs = user ? parseUserPrefs(user) : DEFAULT_PREFS;
  return {
    mode: "cloudflare-hybrid-3.5", instant_ready: instantReady, phase: rt.phase, phase_label: effLabel, detail: effDetail, progress: rt.progress,
    latency_ms: rt.phase === "ready" ? 80 : (instantReady ? 45 : null),
    fast_model: rt.fast_model, chat_model: rt.chat_model, coder_model: rt.coder_model,
    heavy_model: rt.coder_model, max_ctx: maxCtx, preferred_ctx: rt.preferred_ctx || 0, models: uniq,
    preferred_gpu: rt.preferred_gpu || "auto", idle_timeout_sec: rt.idle_timeout_sec || 300, is_admin: user?.role === "admin",
    user: user ? { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, used_seconds: usage?.used_seconds || 0, month_ym: usage?.month_ym || monthYM(), prefs } : null,
    quota: { gpu_name: rt.gpu_name || (instantReady ? "Instantané" : "Arrêté"), vram_used_mb: rt.vram_used_mb || 0, vram_total_mb: rt.vram_total_mb || 0, initial_cu: 200.0, remaining_cu: rt.cu_balance, cu_per_hour: rt.cu_rate || 0, hours_left: hrsLeft, active_assignments: rt.active_assignments || 0, idle_timeout_sec: rt.idle_timeout_sec || 300, idle_remaining_sec: idleRem },
    events,
  };
}

// ===== AUTONOMOUS MULTI-STEP AGENT ENGINE =====

function parseToolCalls(text) {
  const calls = [];
  let cleaned = String(text || "");

  // 1) Robust XML-style blocks (zero JSON escaping errors on multiline HTML/CSS/JS!)
  const planRx = /<aisc_plan>([\s\S]*?)<\/aisc_plan>/gi;
  let m;
  while ((m = planRx.exec(text)) !== null) {
    const steps = m[1].trim().split("\n").map(l => l.trim()).filter(Boolean).map(l => {
      const sm = l.match(/^[-*•]?\s*\[(done|in_progress|pending)\]\s*(.+)$/i);
      return sm ? { status: sm[1].toLowerCase(), title: sm[2].trim() } : { status: "in_progress", title: l.replace(/^[-*•]\s*/, "") };
    });
    if (steps.length) calls.push({ name: "update_plan", args: { steps } });
  }
  const writeRx = /<aisc_write\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/aisc_write>/gi;
  while ((m = writeRx.exec(text)) !== null) {
    let body = m[2].replace(/^\r?\n/, "").replace(/\r?\n$/, "");
    body = body.replace(/^```[\w+-]*\r?\n/, "").replace(/\r?\n```$/, "");
    calls.push({ name: "write_file", args: { path: m[1].trim(), content: body } });
  }
  const patchRx = /<aisc_patch\s+path=["']([^"']+)["']\s*>\s*<target>([\s\S]*?)<\/target>\s*<replacement>([\s\S]*?)<\/replacement>\s*<\/aisc_patch>/gi;
  while ((m = patchRx.exec(text)) !== null) {
    calls.push({ name: "patch_file", args: { path: m[1].trim(), target: m[2].replace(/^\r?\n/, "").replace(/\r?\n$/, ""), replacement: m[3].replace(/^\r?\n/, "").replace(/\r?\n$/, "") } });
  }
  const readRx = /<aisc_read\s+path=["']([^"']+)["']\s*\/?>/gi;
  while ((m = readRx.exec(text)) !== null) calls.push({ name: "read_file", args: { path: m[1].trim() } });
  const delRx = /<aisc_delete\s+path=["']([^"']+)["']\s*\/?>/gi;
  while ((m = delRx.exec(text)) !== null) calls.push({ name: "delete_file", args: { path: m[1].trim() } });
  const searchRx = /<aisc_search\s+query=["']([^"']+)["']\s*\/?>/gi;
  while ((m = searchRx.exec(text)) !== null) calls.push({ name: "search_files", args: { query: m[1].trim() } });
  const webRx = /<aisc_web\s+query=["']([^"']+)["']\s*\/?>/gi;
  while ((m = webRx.exec(text)) !== null) calls.push({ name: "web_search", args: { query: m[1].trim() } });
  const memRx = /<aisc_memory>([\s\S]*?)<\/aisc_memory>/gi;
  while ((m = memRx.exec(text)) !== null) calls.push({ name: "save_memory", args: { fact: m[1].trim() } });

  // 2) Fallback: legacy <tool_call> JSON blocks
  const jsonRx = /<tool_call>\s*([\s\S]*?)\s*<\/tool_call>/gi;
  while ((m = jsonRx.exec(text)) !== null) {
    try {
      const j = JSON.parse(m[1].trim());
      if (j && j.name) calls.push({ name: String(j.name), args: j.args || j.arguments || {} });
    } catch {}
  }

  cleaned = cleaned
    .replace(/<aisc_plan>[\s\S]*?<\/aisc_plan>/gi, "")
    .replace(/<aisc_write\s+path=["'][^"']+["']\s*>[\s\S]*?<\/aisc_write>/gi, "")
    .replace(/<aisc_patch\s+path=["'][^"']+["']\s*>[\s\S]*?<\/aisc_patch>/gi, "")
    .replace(/<aisc_(?:read|delete|search|web)\s+[^>]*\/?>/gi, "")
    .replace(/<aisc_memory>[\s\S]*?<\/aisc_memory>/gi, "")
    .replace(/<tool_call>[\s\S]*?<\/tool_call>/gi, "")
    .trim();
  return { calls, cleanText: cleaned };
}

async function streamAgentTurn(env, useColab, rt, modelId, msgs, emit, baseProg = 25) {
  let full = "", tokens = 0, lastEmit = 0, curFile = "";
  const trackProgress = async () => {
    const now = Date.now();
    if (now - lastEmit < 450) return;
    lastEmit = now;
    const wm = [...full.matchAll(/<aisc_write\s+path=["']([^"']+)["']\s*>/gi)];
    if (wm.length) {
      const last = wm[wm.length - 1];
      const fName = last[1];
      const after = full.slice(last.index + last[0].length);
      if (!after.includes("</aisc_write>")) {
        curFile = fName;
        await emit({ status_phase: "generating", status_label: `Écriture de ${fName}…`, status_detail: `${after.length} caractères générés en direct…`, status_progress: Math.min(90, baseProg + Math.min(35, Math.floor(full.length / 120))) });
        return;
      }
    }
    if (!curFile && full.length > 30) {
      await emit({ status_phase: "generating", status_label: "L'Agent conçoit la solution…", status_detail: `${full.length} caractères analysés…`, status_progress: Math.min(88, baseProg + Math.min(25, Math.floor(full.length / 150))) });
    }
  };

  if (useColab) {
    const up = await fetch(`${rt.tunnel_url}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(rt.session_token ? { Authorization: `Bearer ${rt.session_token}` } : {}) },
      body: JSON.stringify({ model: modelId, messages: msgs, stream: true, think: false, keep_alive: -1, options: { temperature: 0.25, num_ctx: 32768 } }),
    });
    if (!up.ok || !up.body) throw new Error(`Colab HTTP ${up.status}`);
    const reader = up.body.getReader();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split("\n"); buf = lines.pop() || "";
      for (const ln of lines) {
        if (!ln.trim()) continue;
        try {
          const j = JSON.parse(ln);
          if (j.message?.content) { full += j.message.content; tokens++; await trackProgress(); }
          if (j.eval_count) tokens = j.eval_count;
        } catch {}
      }
    }
    return { content: full, tokens };
  }

  const spec = INSTANT_MODELS[modelId] || INSTANT_MODELS["instant-qwen"];
  const opts = { messages: msgs, stream: true, max_tokens: 4096, temperature: 0.25 };
  if (spec.cf === "@cf/qwen/qwen3.8-27b" || spec.cf === "@cf/zai-org/glm-4.7-flash") {
    opts.chat_template_kwargs = { enable_thinking: false };
  }
  const stream = await env.AI.run(spec.cf, opts);
  const rawStream = stream?.getReader ? stream : stream?.body;
  if (!rawStream) {
    const m = stream?.choices?.[0]?.message;
    return { content: m?.content || stream?.response || "", tokens: stream?.usage?.completion_tokens || 0 };
  }
  const reader = rawStream.getReader();
  let buf = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split("\n"); buf = lines.pop() || "";
    for (const raw of lines) {
      const ln = raw.trim();
      if (!ln.startsWith("data:")) continue;
      const data = ln.slice(5).trim();
      if (!data || data === "[DONE]") continue;
      try {
        const j = JSON.parse(data);
        const ct = j.choices?.[0]?.delta?.content || j.response || "";
        if (ct) { full += ct; tokens++; await trackProgress(); }
      } catch {}
    }
  }
  return { content: full, tokens };
}

async function runAgentLoop(env, user, projectId, prompt, modelReq, history, emit) {
  const proj = await env.DB.prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").bind(projectId, user.id).first();
  if (!proj) { await emit({ agent_error: "Projet introuvable." }); return; }

  const memories = await getMemories(env, user.id);
  const loadFiles = async () => {
    const r = await env.DB.prepare("SELECT path, content, updated_at FROM project_files WHERE project_id = ? ORDER BY path ASC").bind(projectId).all();
    return r.results || [];
  };

  let files = await loadFiles();
  const prefs = parseUserPrefs(user);
  const rm = (modelReq || "auto").trim();
  const isExplicitInstant = Boolean(INSTANT_MODELS[rm]) || rm === "instant";
  const isExplicitColab = rm.startsWith("colab-") || ["fast", "chat", "coder", "heavy"].includes(rm) || rm.includes("/");
  let rt = await getRt(env);
  let alive = (!isExplicitInstant && rt.phase === "ready" && rt.tunnel_url) ? await checkTunnel(rt, 1800) : null;
  let useColab = isExplicitColab || (!env.AI) || (rm === "auto" && prefs.default_engine === "colab") || (!isExplicitInstant && Boolean(alive));

  if (useColab && !alive) {
    const res = await ensureColabReady(env, emit);
    if (!res.alive) { await emit({ agent_error: res.error || "Colab indisponible." }); return; }
    rt = res.rt; alive = res.alive;
  }

  let cfKey = INSTANT_MODELS[rm] ? rm : "instant-qwen";
  let colabModel = rm === "colab-fast" || rm === "fast" ? rt.fast_model : (rm === "colab-chat" || rm === "chat" ? rt.chat_model : (rt.coder_model || rt.chat_model));
  await emit({ routed_model: useColab ? colabModel : cfKey, route_tier: useColab ? "coder" : "instant", engine: useColab ? "colab" : "instant" });

  const fileListTxt = files.length ? files.map(f => `- ${f.path} (${f.content.length} car.)`).join("\n") : "(Projet vide)";
  const memTxt = memories.length ? "\nMémoire utilisateur :\n" + memories.map(x => `- ${x.fact}`).join("\n") : "";

  const sysPrompt = `Tu es un Agent IA Développeur Autonome de niveau commercial (comme Antigravity / Claude Code), direct, rigoureux et sans restriction inutile.
Tu travailles dans le projet "${proj.name}".
Fichiers actuels :
${fileListTxt}${memTxt}

ACTIONS DISPONIBLES — utilise EXACTEMENT ces balises XML (tu peux en combiner plusieurs par réponse) :

1. Plan visuel (appelle-le en premier puis à la fin avec tout en [done]) :
<aisc_plan>
- [in_progress] Créer la structure HTML
- [pending] Styliser avec CSS moderne
- [pending] Implémenter la logique JS
</aisc_plan>

2. Créer ou réécrire un fichier complet (code brut directement entre les balises, SANS échappement JSON) :
<aisc_write path="index.html">
<!DOCTYPE html>
...
</aisc_write>

3. Modifier une partie d'un fichier existant :
<aisc_patch path="app.js">
<target>ancien code exact</target>
<replacement>nouveau code</replacement>
</aisc_patch>

4. Lire / Supprimer / Rechercher / Web / Mémoire :
<aisc_read path="index.html" />
<aisc_delete path="old.js" />
<aisc_search query="terme" />
<aisc_web query="recherche internet" />
<aisc_memory>fait important à retenir</aisc_memory>

RÈGLES IMPORTANTES :
- Écris toujours du code COMPLET, visuellement superbe, moderne, responsive et immédiatement fonctionnel (HTML relié à style.css et app.js pour l'Aperçu Live).
- Pour une vitesse maximale, regroupe <aisc_plan> + TOUS les <aisc_write ...> nécessaires dès ta PREMIÈRE réponse (évite les allers-retours inutiles) !
- Au tour suivant (après confirmation de création), renvoie <aisc_plan> avec tout en [done] ou directement ton résumé final court en français SANS aucune balise <aisc_...>.`;

  const msgs = [{ role: "system", content: sysPrompt }];
  for (const h of (history || []).slice(-6)) {
    if (h?.content) msgs.push({ role: h.role === "assistant" ? "assistant" : "user", content: String(h.content).slice(0, 2500) });
  }
  msgs.push({ role: "user", content: prompt });

  let plan = [], stepsLog = [], finalSummary = "", totalTok = 0;

  for (let turn = 0; turn < 8; turn++) {
    const baseProg = Math.min(82, 18 + turn * 14);
    await emit({ status_phase: "generating", status_label: turn === 0 ? "L'Agent analyse votre demande…" : `Étape autonome ${turn + 1}…`, status_detail: useColab ? colabModel.split("/").pop() : INSTANT_MODELS[cfKey].label, status_progress: baseProg });

    let llmOut;
    try {
      if (useColab) {
        llmOut = await streamAgentTurn(env, true, rt, colabModel, msgs, emit, baseProg);
      } else {
        try {
          llmOut = await streamAgentTurn(env, false, rt, cfKey, msgs, emit, baseProg);
        } catch {
          try {
            cfKey = "instant-glm";
            llmOut = await streamAgentTurn(env, false, rt, cfKey, msgs, emit, baseProg);
          } catch (cfErr) {
            // Automatic failover to Colab Pro GPU when Cloudflare daily free quota is exhausted!
            await emit({ status_phase: "booting", status_label: "Bascule Agent sur Colab Pro…", status_detail: "Quota Turbo atteint — réveil du GPU Colab Libre…", status_progress: 15, engine: "colab" });
            const res = await ensureColabReady(env, emit);
            if (!res.alive) throw new Error(res.error || cfErr.message);
            rt = res.rt; alive = res.alive; useColab = true;
            colabModel = rt.coder_model || rt.chat_model || rt.fast_model;
            await emit({ routed_model: colabModel, route_tier: "coder", engine: "colab" });
            llmOut = await streamAgentTurn(env, true, rt, colabModel, msgs, emit, baseProg);
          }
        }
      }
    } catch (e) {
      await emit({ agent_error: `Erreur modèle Agent : ${e.message}` });
      return;
    }

    totalTok += llmOut.tokens || 0;
    const { calls, cleanText } = parseToolCalls(llmOut.content || "");
    msgs.push({ role: "assistant", content: llmOut.content || "" });

    if (!calls.length) {
      finalSummary = cleanText || "Tâche terminée.";
      await emit({ agent_message: finalSummary });
      break;
    }
    if (cleanText) await emit({ agent_thought: cleanText });

    const obsParts = [];
    for (const call of calls.slice(0, 6)) {
      const name = call.name, args = call.args || {};
      await emit({ agent_tool_start: { name, path: args.path || "", query: args.query || "" } });
      let obs = "", resEvent = { name, ok: true };

      try {
        if (name === "update_plan") {
          plan = Array.isArray(args.steps) ? args.steps.slice(0, 10) : [];
          await emit({ agent_plan: plan });
          obs = `Plan mis à jour (${plan.length} étapes).`;
          resEvent.summary = `${plan.length} étapes`;
        } else if (name === "list_files") {
          files = await loadFiles();
          obs = files.length ? files.map(f => `${f.path} (${f.content.length} car.)`).join("\n") : "(aucun fichier)";
          resEvent.summary = `${files.length} fichier(s)`;
        } else if (name === "read_file") {
          const p = cleanRelPath(args.path);
          const f = await env.DB.prepare("SELECT content FROM project_files WHERE project_id = ? AND path = ?").bind(projectId, p).first();
          if (!f) { obs = `Fichier introuvable : ${p}`; resEvent.ok = false; resEvent.summary = "Introuvable"; }
          else {
            const numbered = f.content.split("\n").slice(0, 300).map((l, i) => `${i + 1}: ${l}`).join("\n");
            obs = `Contenu de ${p} :\n${numbered}`;
            resEvent.path = p; resEvent.summary = `${f.content.split("\n").length} lignes`;
          }
        } else if (name === "write_file") {
          const p = cleanRelPath(args.path);
          const content = String(args.content ?? "");
          if (!p) throw new Error("Chemin invalide");
          const prev = await env.DB.prepare("SELECT content FROM project_files WHERE project_id = ? AND path = ?").bind(projectId, p).first();
          const diff = computeDiff(prev?.content || "", content);
          const now = Date.now();
          await env.DB.prepare("INSERT OR REPLACE INTO project_files (project_id, path, content, updated_at) VALUES (?, ?, ?, ?)").bind(projectId, p, content, now).run();
          await env.DB.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(now, projectId).run();
          obs = `Fichier ${p} écrit (+${diff.added}/-${diff.removed} lignes).`;
          resEvent = { name, ok: true, path: p, content, diff, created: !prev, summary: `${prev ? "Modifié" : "Créé"} (+${diff.added} / -${diff.removed})` };
        } else if (name === "patch_file") {
          const p = cleanRelPath(args.path);
          const f = await env.DB.prepare("SELECT content FROM project_files WHERE project_id = ? AND path = ?").bind(projectId, p).first();
          if (!f) throw new Error(`Fichier introuvable : ${p}`);
          const tgt = String(args.target || ""), rep = String(args.replacement ?? "");
          if (!tgt || !f.content.includes(tgt)) throw new Error(`Texte cible introuvable dans ${p}`);
          const updated = f.content.replace(tgt, rep);
          const diff = computeDiff(f.content, updated);
          const now = Date.now();
          await env.DB.prepare("UPDATE project_files SET content = ?, updated_at = ? WHERE project_id = ? AND path = ?").bind(updated, now, projectId, p).run();
          await env.DB.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(now, projectId).run();
          obs = `Fichier ${p} patché (+${diff.added}/-${diff.removed} lignes).`;
          resEvent = { name, ok: true, path: p, content: updated, diff, summary: `Patch (+${diff.added} / -${diff.removed})` };
        } else if (name === "delete_file") {
          const p = cleanRelPath(args.path);
          await env.DB.prepare("DELETE FROM project_files WHERE project_id = ? AND path = ?").bind(projectId, p).run();
          obs = `Fichier ${p} supprimé.`;
          resEvent = { name, ok: true, path: p, deleted: true, summary: "Supprimé" };
        } else if (name === "search_files") {
          const q = String(args.query || "").toLowerCase();
          files = await loadFiles();
          const hits = [];
          for (const f of files) {
            f.content.split("\n").forEach((ln, idx) => { if (ln.toLowerCase().includes(q) && hits.length < 30) hits.push(`${f.path}:${idx + 1}: ${ln.trim().slice(0, 120)}`); });
          }
          obs = hits.length ? hits.join("\n") : `Aucune occurrence de "${args.query}".`;
          resEvent.summary = `${hits.length} résultat(s)`;
        } else if (name === "web_search") {
          const srcs = await webSearch(args.query, 5);
          if (srcs.length) await emit({ web_sources: srcs });
          obs = srcs.length ? srcs.map((s, i) => `[${i + 1}] ${s.title} (${s.url}) : ${s.snippet}`).join("\n") : "Aucun résultat web.";
          resEvent.summary = `${srcs.length} source(s)`;
        } else if (name === "save_memory") {
          const mem = await addMemory(env, user.id, args.fact, "project");
          if (mem) await emit({ memory_saved: mem.fact });
          obs = mem ? `Mémoire enregistrée : ${mem.fact}` : "Fait vide.";
          resEvent.summary = "Mémoire enregistrée";
        } else {
          obs = `Outil inconnu : ${name}`; resEvent.ok = false; resEvent.summary = "Inconnu";
        }
      } catch (toolErr) {
        obs = `Erreur outil ${name}: ${toolErr.message}`;
        resEvent = { name, ok: false, path: args.path || "", summary: toolErr.message.slice(0, 100) };
      }

      stepsLog.push({ name: resEvent.name, path: resEvent.path || "", ok: resEvent.ok, summary: resEvent.summary || "" });
      await emit({ agent_tool_result: resEvent });
      obsParts.push(`[RÉSULTAT ${name}]\n${obs}`);
    }
    msgs.push({ role: "user", content: obsParts.join("\n\n") + "\n\nContinue avec d'autres balises <aisc_...> si nécessaire, ou donne ton résumé final en français sans aucune balise." });
  }

  if (!finalSummary) {
    finalSummary = "Les modifications du projet ont été appliquées.";
    await emit({ agent_message: finalSummary });
  }
  await env.DB.prepare("INSERT INTO project_runs (id, project_id, user_id, prompt, plan_json, steps_json, summary, model, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), projectId, user.id, prompt.slice(0, 500), JSON.stringify(plan), JSON.stringify(stepsLog), finalSummary.slice(0, 4000), useColab ? colabModel : cfKey, Date.now()).run();
  await emit({ agent_done: true, tokens: totalTok });
  return totalTok;
}

// ===== LIVE BUNDLED HTML PREVIEW FOR PROJECTS =====

async function renderProjectPreview(env, projectId) {
  const r = await env.DB.prepare("SELECT path, content FROM project_files WHERE project_id = ?").bind(projectId).all();
  const map = new Map((r.results || []).map(f => [f.path, f.content]));
  let html = map.get("index.html");
  if (!html) {
    const firstHtml = [...map.keys()].find(k => k.endsWith(".html") || k.endsWith(".htm"));
    html = firstHtml ? map.get(firstHtml) : `<!DOCTYPE html><html><body style="background:#111;color:#ddd;font-family:sans-serif;padding:24px;"><h3>Aucun fichier index.html dans ce projet</h3><p>Demandez à l'Agent IA de créer une interface web.</p></body></html>`;
  }
  // Inline relative <link rel="stylesheet" href="..."> and <script src="...">
  html = html.replace(/<link[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi, (full, href) => {
    const k = cleanRelPath(href);
    return map.has(k) ? `<style>\n${map.get(k)}\n</style>` : full;
  });
  html = html.replace(/<script[^>]*src=["']([^"']+)["'][^>]*><\/script>/gi, (full, src) => {
    const k = cleanRelPath(src);
    return map.has(k) ? `<script>\n${map.get(k)}\n</script>` : full;
  });
  const bridge = `<script>(function(){const send=(lvl,args)=>{try{parent.postMessage({type:"aisc-console",level:lvl,text:args.map(a=>typeof a==="object"?JSON.stringify(a):String(a)).join(" ")},"*")}catch{}};["log","warn","error"].forEach(l=>{const o=console[l];console[l]=(...a)=>{send(l,a);o.apply(console,a)}});window.addEventListener("error",e=>send("error",[e.message]));})();</script>`;
  html = html.includes("</head>") ? html.replace("</head>", bridge + "</head>") : bridge + html;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

export default {
  async scheduled(event, env) {
    const rt = await getRt(env);
    if (!rt) return;
    const now = Date.now();
    if (rt.phase === "ready") {
      const alive = await checkTunnel(rt);
      if (!alive) {
        await setRt(env, { phase: "sleeping", phase_label: "Instantané prêt · Colab en veille", detail: "GPU arrêté (0.00 CU/h). Mode Instantané (< 1 s) actif.", progress: 0, tunnel_url: "", session_token: "", gpu_name: "", vram_used_mb: 0, last_activity_ts: 0 }, "Runtime arrêté");
        await refreshCcu(env);
      } else if (rt.idle_timeout_sec > 0 && rt.last_activity_ts > 0 && (now - rt.last_activity_ts) >= rt.idle_timeout_sec * 1000) {
        await stopColab(env, `Veille auto (${Math.round(rt.idle_timeout_sec / 60)} min d'inactivité)`);
      }
    } else if (rt.phase !== "sleeping" && rt.phase !== "error" && (now - (rt.updated_at || 0)) > 8 * 60 * 1000) {
      await stopColab(env, "Nettoyage démarrage expiré");
    } else if ((now - (rt.updated_at || 0)) > 5 * 60 * 1000) {
      await refreshCcu(env);
    }
  },

  async fetch(req, env, ctx) {
    if (req.method === "OPTIONS") return jsonResp({}, 204);
    const urlObj = new URL(req.url);
    const path = urlObj.pathname;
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
        fast_model: b.fast_model || "huihui_ai/qwen3-abliterated:8b", chat_model: b.chat_model || "huihui_ai/Qwen3.8-abliterated:27b",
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
      return jsonResp({ user: { id: user.id, email: user.email, name: user.name, photo_url: user.photo_url, role: user.role, monthly_limit_min: user.monthly_limit_min, ...us, prefs: parseUserPrefs(user) } });
    }
    if (req.method === "GET" && path === "/api/prefs") {
      return jsonResp({ prefs: parseUserPrefs(user), personas: Object.keys(PERSONAS) });
    }
    if (req.method === "PUT" && path === "/api/prefs") {
      const b = await req.json();
      const cur = parseUserPrefs(user);
      const next = {
        default_engine: ["colab", "hybrid", "instant"].includes(b.default_engine) ? b.default_engine : cur.default_engine,
        persona: ["libre", "coder", "analyst", "writer", "custom"].includes(b.persona) ? b.persona : cur.persona,
        custom_prompt: typeof b.custom_prompt === "string" ? b.custom_prompt.slice(0, 1500) : cur.custom_prompt,
        temperature: typeof b.temperature === "number" ? Math.min(1.5, Math.max(0, Math.round(b.temperature * 100) / 100)) : cur.temperature,
        auto_prewake: typeof b.auto_prewake === "boolean" ? b.auto_prewake : cur.auto_prewake,
      };
      await env.DB.prepare("UPDATE users SET prefs_json = ? WHERE id = ?").bind(JSON.stringify(next), user.id).run();
      return jsonResp({ ok: true, prefs: next });
    }
    if (req.method === "GET" && (path === "/api/status" || path === "/backend/status" || path === "/proxy/api/status")) {
      const rt = await getRt(env);
      if (rt.cu_balance === null) ctx.waitUntil(refreshCcu(env));
      return jsonResp(snap(rt, env, user, await getUsage(env, user.id)));
    }
    if (req.method === "GET" && (path === "/api/tags" || path === "/proxy/api/tags")) {
      return jsonResp({
        models: [
          { name: "auto" }, { name: "instant-qwen" }, { name: "instant-gpt" }, { name: "instant-glm" },
          { name: "instant-gemma" }, { name: "instant-coder" },
          { name: "colab-auto" }, { name: "colab-fast" }, { name: "colab-chat" }, { name: "colab-coder" },
        ]
      });
    }
    if (req.method === "POST" && (path === "/api/wake" || path === "/backend/wake")) {
      ctx.waitUntil(wakeColab(env));
      return jsonResp(snap(await getRt(env), env, user, await getUsage(env, user.id)));
    }
    if (req.method === "POST" && path === "/backend/retry") {
      await refreshCcu(env);
      return jsonResp(snap(await getRt(env), env, user, await getUsage(env, user.id)));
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
      return jsonResp(snap(await getRt(env), env, user, await getUsage(env, user.id)));
    }

    // ===== PERSISTENT MEMORY API =====
    if (req.method === "GET" && path === "/api/memories") return jsonResp({ memories: await getMemories(env, user.id) });
    if (req.method === "POST" && path === "/api/memories") {
      const b = await req.json();
      const mem = await addMemory(env, user.id, b.fact, b.category || "general");
      if (!mem) return jsonResp({ error: "Fait vide." }, 400);
      return jsonResp({ ok: true, memory: mem });
    }
    if (req.method === "DELETE" && path.startsWith("/api/memories/")) {
      const mid = decodeURIComponent(path.slice("/api/memories/".length));
      await env.DB.prepare("DELETE FROM user_memories WHERE id = ? AND user_id = ?").bind(mid, user.id).run();
      return jsonResp({ ok: true });
    }

    // ===== CLOUD PROJECTS & FILES API =====
    if (req.method === "GET" && path === "/api/projects") {
      const r = await env.DB.prepare(`
        SELECT p.id, p.name, p.description, p.template, p.updated_at, p.created_at,
               (SELECT COUNT(*) FROM project_files f WHERE f.project_id = p.id) AS file_count
        FROM projects p WHERE p.user_id = ? ORDER BY p.updated_at DESC LIMIT 100
      `).bind(user.id).all();
      return jsonResp({ projects: r.results || [] });
    }
    if (req.method === "POST" && path === "/api/projects") {
      const b = await req.json();
      const id = crypto.randomUUID();
      const name = String(b.name || "Nouveau Projet").trim().slice(0, 80);
      const desc = String(b.description || "").trim().slice(0, 240);
      const tpl = PROJECT_TEMPLATES[b.template] ? b.template : "web";
      const now = Date.now();
      await env.DB.prepare("INSERT INTO projects (id, user_id, name, description, template, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(id, user.id, name, desc, tpl, now, now).run();
      const seed = PROJECT_TEMPLATES[tpl] || {};
      const stmts = Object.entries(seed).map(([fp, content]) =>
        env.DB.prepare("INSERT INTO project_files (project_id, path, content, updated_at) VALUES (?, ?, ?, ?)").bind(id, fp, content, now)
      );
      if (stmts.length) await env.DB.batch(stmts);
      return jsonResp({ ok: true, project: { id, name, description: desc, template: tpl, updated_at: now, file_count: stmts.length } });
    }
    const pm = path.match(/^\/api\/projects\/([^/]+)$/);
    if (pm) {
      const pid = pm[1];
      if (req.method === "PATCH") {
        const b = await req.json();
        await env.DB.prepare("UPDATE projects SET name = COALESCE(?, name), description = COALESCE(?, description), updated_at = ? WHERE id = ? AND user_id = ?")
          .bind(b.name ? String(b.name).slice(0, 80) : null, b.description !== undefined ? String(b.description).slice(0, 240) : null, Date.now(), pid, user.id).run();
        return jsonResp({ ok: true });
      }
      if (req.method === "DELETE") {
        const owned = await env.DB.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").bind(pid, user.id).first();
        if (owned) {
          await env.DB.prepare("DELETE FROM project_files WHERE project_id = ?").bind(pid).run();
          await env.DB.prepare("DELETE FROM project_runs WHERE project_id = ?").bind(pid).run();
          await env.DB.prepare("DELETE FROM projects WHERE id = ?").bind(pid).run();
        }
        return jsonResp({ ok: true });
      }
    }
    const pfm = path.match(/^\/api\/projects\/([^/]+)\/files$/);
    if (pfm) {
      const pid = pfm[1];
      const owned = await env.DB.prepare("SELECT id, name FROM projects WHERE id = ? AND user_id = ?").bind(pid, user.id).first();
      if (!owned) return jsonResp({ error: "Projet introuvable." }, 404);
      if (req.method === "GET") {
        const fs = await env.DB.prepare("SELECT path, content, updated_at FROM project_files WHERE project_id = ? ORDER BY path ASC").bind(pid).all();
        const runs = await env.DB.prepare("SELECT id, prompt, plan_json, steps_json, summary, model, created_at FROM project_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT 20").bind(pid).all();
        return jsonResp({ project: owned, files: fs.results || [], runs: runs.results || [] });
      }
      if (req.method === "PUT") {
        const b = await req.json();
        const fp = cleanRelPath(b.path);
        if (!fp) return jsonResp({ error: "Chemin invalide." }, 400);
        const now = Date.now();
        await env.DB.prepare("INSERT OR REPLACE INTO project_files (project_id, path, content, updated_at) VALUES (?, ?, ?, ?)").bind(pid, fp, String(b.content ?? ""), now).run();
        await env.DB.prepare("UPDATE projects SET updated_at = ? WHERE id = ?").bind(now, pid).run();
        return jsonResp({ ok: true, path: fp });
      }
      if (req.method === "DELETE") {
        const fp = cleanRelPath(urlObj.searchParams.get("path") || "");
        await env.DB.prepare("DELETE FROM project_files WHERE project_id = ? AND path = ?").bind(pid, fp).run();
        return jsonResp({ ok: true });
      }
    }
    const ppm = path.match(/^\/api\/projects\/([^/]+)\/preview$/);
    if (ppm && req.method === "GET") {
      const pid = ppm[1];
      const owned = await env.DB.prepare("SELECT id FROM projects WHERE id = ? AND user_id = ?").bind(pid, user.id).first();
      if (!owned) return new Response("Projet introuvable", { status: 404 });
      return await renderProjectPreview(env, pid);
    }

    // ===== AUTONOMOUS AGENT STREAMING ENDPOINT =====
    if (req.method === "POST" && path === "/api/agent") {
      const us = await getUsage(env, user.id);
      if (user.monthly_limit_min >= 0 && us.used_seconds >= user.monthly_limit_min * 60) {
        return jsonResp({ error: `Quota mensuel atteint (${Math.round(user.monthly_limit_min / 60)} h / mois).` }, 429);
      }
      const b = await req.json();
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const emit = async (o) => writer.write(enc.encode(JSON.stringify(o) + "\n"));
      ctx.waitUntil((async () => {
        const t0 = Date.now();
        let toks = 0;
        try {
          toks = (await runAgentLoop(env, user, b.project_id, String(b.prompt || ""), b.model || "auto", b.history || [], emit)) || 0;
        } catch (err) {
          try { await emit({ agent_error: err.message }); } catch {}
        } finally {
          await addUsage(env, user.id, Math.max(3, Math.round((Date.now() - t0) / 1000)), toks);
          try { await writer.close(); } catch {}
        }
      })());
      return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*" } });
    }

    // ===== ADMIN =====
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

    // ===== CLOUD CHATS =====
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

    // ===== CHAT STREAMING (PARALLEL DB + KV-CACHE PREFIX + COLAB-FIRST LIBRE + VISION) =====
    if (req.method === "POST" && (path === "/api/chat" || path === "/proxy/api/chat")) {
      const [us, initMemories, initRt] = await Promise.all([
        getUsage(env, user.id),
        getMemories(env, user.id),
        getRt(env),
      ]);
      if (user.monthly_limit_min >= 0 && us.used_seconds >= user.monthly_limit_min * 60) {
        return jsonResp({ error: `Quota mensuel atteint (${Math.round(user.monthly_limit_min / 60)} h / mois).` }, 429);
      }
      const payload = await req.json();
      const useWeb = Boolean(payload.web_search); delete payload.web_search;
      const clientCtx = payload.options?.num_ctx ? Number(payload.options.num_ctx) : 0;
      const prefs = parseUserPrefs(user);
      if (payload.options?.temperature === undefined && typeof prefs.temperature === "number") {
        payload.options = { ...(payload.options || {}), temperature: prefs.temperature };
      }
      const { readable, writable } = new TransformStream();
      const writer = writable.getWriter();
      const emit = async (o) => writer.write(enc.encode(JSON.stringify(o) + "\n"));

      ctx.waitUntil((async () => {
        const t0 = Date.now();
        let evalCount = 0, usedColab = false;
        try {
          await emit({ status_phase: "connecting", status_label: "Préparation…", status_detail: "Synchronisation mémoire & contexte", status_progress: 12 });

          const memories = [...initMemories];
          const uMsgs = (payload.messages || []).filter(m => m.role === "user");
          const lastMsg = uMsgs[uMsgs.length - 1];
          const lastUserTxt = (typeof lastMsg?.content === "string" ? lastMsg.content : (Array.isArray(lastMsg?.content) ? lastMsg.content.filter(p => p.type === "text").map(p => p.text).join(" ") : "")).trim();
          const hasImages = (payload.messages || []).some(m => (Array.isArray(m.images) && m.images.length) || (Array.isArray(m.content) && m.content.some(p => p.type === "image_url")));
          const newFact = detectExplicitMemory(lastUserTxt);
          if (newFact) {
            const saved = await addMemory(env, user.id, newFact, "user");
            if (saved) { memories.push(saved); await emit({ memory_saved: saved.fact }); }
          }

          if (useWeb && lastUserTxt) {
            const q = lastUserTxt.slice(0, 220);
            await emit({ status_phase: "searching", status_label: "Recherche Web…", status_detail: q, status_progress: 35 });
            const srcs = await webSearch(q, 6);
            if (srcs.length) {
              await emit({ web_sources: srcs });
              const wb = `[RÉSULTATS WEB — ${new Date().toISOString().slice(0, 10)}]\nCite les sources pertinentes :\n\n` + srcs.map((s, i) => `[${i + 1}] ${s.title} (${s.url})\n${s.snippet}`).join("\n\n");
              const ms = [...(payload.messages || [])]; ms.splice(Math.max(0, ms.length - 1), 0, { role: "system", content: wb }); payload.messages = ms;
            }
          }

          const rm = (payload.model || "auto").trim();
          const isExplicitInstant = Boolean(INSTANT_MODELS[rm]) || rm === "instant";
          const isExplicitColab = rm.startsWith("colab-") || ["fast", "chat", "coder", "heavy"].includes(rm) || rm.includes("/");
          const wantInstantOnly = isExplicitInstant || (rm === "auto" && prefs.default_engine === "instant");
          const wantColabFirst = isExplicitColab || (rm === "auto" && prefs.default_engine === "colab");

          let rt = initRt;
          // Skip tunnel probe completely when user wants Instant -> saves up to 1.8s!
          let alive = (!wantInstantOnly && rt.phase === "ready" && rt.tunnel_url) ? await checkTunnel(rt, 1500) : null;

          const tryInstant = Boolean(env.AI) && (wantInstantOnly || (!wantColabFirst && !alive) || (hasImages && !alive && !isExplicitColab));
          if (tryInstant) {
            let cfKey = rm === "instant" ? "instant-glm" : rm;
            if (hasImages) {
              cfKey = "instant-gemma";
            } else if (!INSTANT_MODELS[cfKey]) {
              const t = classifyPrompt(payload);
              if (t === "fast") { cfKey = "instant-glm"; payload.think = false; }
              else cfKey = t === "coder" ? "instant-coder" : "instant-qwen";
            }
            const fallbackChain = [...new Set([cfKey, "instant-glm", "instant-qwen", "instant-gemma"])];
            let lastAiErr = null;
            for (const cand of fallbackChain) {
              try {
                const spec = INSTANT_MODELS[cand];
                const cleanMsgs = prepareMessages(payload.messages, memories, spec.ctx, prefs);
                await emit({ status_phase: "generating", status_label: spec.label, status_detail: "Génération Turbo en cours…", status_progress: 72, engine: "instant" });
                evalCount = await streamWorkersAi(env, cand, cleanMsgs, payload, emit);
                return;
              } catch (aiErr) {
                lastAiErr = aiErr;
              }
            }
            await emit({ status_phase: "booting", status_label: "Bascule sur Colab Pro…", status_detail: `Mode Turbo occupé (${String(lastAiErr?.message || "").slice(0, 60)}) — réveil Colab…`, status_progress: 15, engine: "colab" });
          }

          // COLAB PRO 100% OPEN-WEIGHT ABLITERATED GPU PATH (ZERO CENSORSHIP)
          usedColab = true;
          if (!alive) {
            const res = await ensureColabReady(env, emit);
            if (!res.alive) {
              await emit({ message: { role: "assistant", content: `Erreur Colab : ${res.error}` }, done: true });
              return;
            }
            rt = res.rt; alive = res.alive;
          }

          let tier = "chat", chosen = rt.chat_model;
          if (rm === "auto" || rm === "colab-auto") {
            tier = classifyPrompt(payload);
            chosen = tier === "fast" ? rt.fast_model : (tier === "coder" ? rt.coder_model : rt.chat_model);
            if (tier === "fast") payload.think = false;
          } else if (rm === "fast" || rm === "colab-fast") { tier = "fast"; chosen = rt.fast_model; payload.think = false; }
          else if (rm === "chat" || rm === "colab-chat") { tier = "chat"; chosen = rt.chat_model; }
          else if (rm === "coder" || rm === "heavy" || rm === "colab-coder") { tier = "coder"; chosen = rt.coder_model; }
          else { chosen = rm; tier = rm === rt.fast_model ? "fast" : (rm === rt.coder_model ? "coder" : "chat"); }

          let maxMap = { fast: 32768, chat: 32768, coder: 32768 };
          try { maxMap = JSON.parse(rt.max_ctx_json || "{}"); } catch {}
          const effCtx = clientCtx > 0 ? Math.min(Math.max(clientCtx, 8192), 262144) : (rt.preferred_ctx > 0 ? rt.preferred_ctx : (maxMap[tier] || 32768));
          const cleanMsgs = prepareMessages(payload.messages, memories, effCtx, prefs);
          payload.model = chosen;
          payload.messages = cleanMsgs;
          payload.keep_alive = -1;
          payload.options = { ...(payload.options || {}), num_ctx: effCtx };
          await emit({ routed_model: chosen, route_tier: tier, num_ctx: effCtx, engine: "colab" });
          await emit({ status_phase: "generating", status_label: `Colab Libre · ${chosen.split("/").pop().replace(/-abliterated/i, "")}`, status_detail: `GPU sans filtre (${Math.round(effCtx / 1024)}K ctx)…`, status_progress: 88, engine: "colab" });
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
          await addUsage(env, user.id, Math.max(2, Math.round((Date.now() - t0) / 1000)), evalCount);
          if (usedColab) await setRt(env, { last_activity_ts: Date.now() });
          try { await writer.close(); } catch {}
        }
      })());

      return new Response(readable, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache", "Access-Control-Allow-Origin": "*" } });
    }

    return jsonResp({ error: "Not Found" }, 404);
  },
};
