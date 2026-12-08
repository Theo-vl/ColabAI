export const MOBILE_LOGIN_HTML = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Connexion — Colab AI</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh; background: #171717; color: #ececec;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: grid; place-items: center; padding: 20px;
    }
    .card {
      width: 100%; max-width: 390px; background: #212121; border: 1px solid rgba(255,255,255,0.12);
      border-radius: 20px; padding: 26px 22px; display: flex; flex-direction: column; gap: 14px;
    }
    h1 { font-size: 22px; font-weight: 600; text-align: center; }
    .sub { font-size: 13.5px; color: #9a9a9a; text-align: center; line-height: 1.5; }
    .google-btn {
      width: 100%; height: 46px; border-radius: 999px; border: none; background: #ffffff; color: #171717;
      font-size: 14.5px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 10px;
    }
    .google-btn:disabled { opacity: 0.6; }
    .sep { display: flex; align-items: center; gap: 10px; color: #7a7a7a; font-size: 12px; }
    .sep::before, .sep::after { content: ""; flex: 1; height: 1px; background: rgba(255,255,255,0.1); }
    input {
      width: 100%; height: 42px; padding: 0 13px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.16);
      background: #171717; color: #ececec; font-size: 14px; outline: none;
    }
    .btn {
      width: 100%; height: 42px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.2);
      background: #2f2f2f; color: #ececec; font-size: 14px; font-weight: 500; cursor: pointer;
    }
    .switch { text-align: center; font-size: 13px; color: #9a9a9a; cursor: pointer; }
    .switch strong { color: #ececec; }
    .err { font-size: 12.5px; color: #f87171; text-align: center; display: none; }
    .ok-box { display: none; flex-direction: column; gap: 10px; text-align: center; }
    .ok-box a { display: block; padding: 12px; border-radius: 999px; background: #10a37f; color: #fff; text-decoration: none; font-weight: 600; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Colab AI</h1>
    <p class="sub">Connectez-vous pour synchroniser vos discussions entre PC et téléphone.</p>

    <div id="loginForm" style="display:flex;flex-direction:column;gap:12px;">
      <button class="google-btn" id="googleBtn" type="button">
        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
        <span>Continuer avec Google</span>
      </button>

      <div class="sep">ou par email</div>

      <input id="nameInput" type="text" placeholder="Prénom / Pseudo" style="display:none;" />
      <input id="emailInput" type="email" placeholder="Adresse email" />
      <input id="passInput" type="password" placeholder="Mot de passe (6+ car.)" />
      <button class="btn" id="emailBtn" type="button">Se connecter</button>
      <div class="switch" id="modeSwitch">Pas encore de compte ? <strong>Créer un compte</strong></div>
    </div>

    <div class="err" id="errBox"></div>
    <div class="ok-box" id="okBox">
      <p style="font-size:14px;color:#b4b4b4;">Connexion réussie ! Retour vers Colab AI…</p>
      <a id="deepLinkBtn" href="#">Ouvrir l'application Colab AI</a>
    </div>
  </div>

  <script type="module">
    const FB_CFG = __FIREBASE_CONFIG__;
    let registerMode = false;
    const errBox = document.getElementById("errBox");
    const showErr = (m) => { errBox.textContent = m; errBox.style.display = "block"; };

    function completeMobileAuth(data) {
      const u = data.user || {};
      const qs = new URLSearchParams({
        token: data.token || "",
        email: u.email || "",
        name: u.name || "",
        photo: u.photo_url || "",
        role: u.role || "user",
        limit: String(u.monthly_limit_min ?? 1200),
        used: String(u.used_seconds ?? 0)
      });
      const deep = "colabai://auth?" + qs.toString();
      document.getElementById("loginForm").style.display = "none";
      document.getElementById("okBox").style.display = "flex";
      document.getElementById("deepLinkBtn").href = deep;
      window.location.href = deep;
    }

    document.getElementById("modeSwitch").onclick = () => {
      registerMode = !registerMode;
      document.getElementById("nameInput").style.display = registerMode ? "block" : "none";
      document.getElementById("emailBtn").textContent = registerMode ? "Créer mon compte" : "Se connecter";
      document.getElementById("modeSwitch").innerHTML = registerMode
        ? 'Déjà un compte ? <strong>Se connecter</strong>'
        : 'Pas encore de compte ? <strong>Créer un compte</strong>';
    };

    document.getElementById("emailBtn").onclick = async () => {
      errBox.style.display = "none";
      const email = document.getElementById("emailInput").value.trim();
      const password = document.getElementById("passInput").value;
      const name = document.getElementById("nameInput").value.trim();
      const ep = registerMode ? "/api/auth/register" : "/api/auth/login";
      const r = await fetch(ep, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, name }) });
      const d = await r.json();
      if (!r.ok) { showErr(d.error || "Erreur de connexion"); return; }
      completeMobileAuth(d);
    };

    if (FB_CFG && FB_CFG.apiKey) {
      const [{ initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult }] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.3.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.3.1/firebase-auth.js"),
      ]);
      const app = initializeApp(FB_CFG);
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });

      async function exchangeFirebaseUser(fbUser) {
        const idToken = await fbUser.getIdToken();
        const r = await fetch("/api/auth/firebase", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) });
        const d = await r.json();
        if (!r.ok) { showErr(d.error || "Erreur Google Sign-In"); return; }
        completeMobileAuth(d);
      }

      try {
        const red = await getRedirectResult(auth);
        if (red && red.user) await exchangeFirebaseUser(red.user);
      } catch (e) { showErr(e.message); }

      document.getElementById("googleBtn").onclick = async () => {
        errBox.style.display = "none";
        try {
          const res = await signInWithPopup(auth, provider);
          if (res && res.user) await exchangeFirebaseUser(res.user);
        } catch (e) {
          if (String(e.code || "").includes("popup")) {
            await signInWithRedirect(auth, provider);
          } else {
            showErr(e.message || "Connexion Google annulée.");
          }
        }
      };
    } else {
      document.getElementById("googleBtn").style.display = "none";
    }
  </script>
</body>
</html>`;

export const INDEX_HTML = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Colab AI — Chat Cloud 24/7</title>
  <style>
    :root {
      --bg-main: #212121; --bg-sidebar: #171717; --bg-elevated: #2a2a2a; --bg-surface: #2f2f2f;
      --bg-popover: #2b2b2b; --bg-code: #0d0d0d; --bg-code-head: #1b1b1b;
      --border: rgba(255,255,255,0.08); --border-strong: rgba(255,255,255,0.16);
      --text: #ececec; --text-secondary: #b4b4b4; --text-muted: #8e8e8e;
      --green: #10a37f; --red: #ef4444; --amber: #d97706;
      --syn-kw: #c586c0; --syn-str: #ce9178; --syn-num: #b5cea8; --syn-cmt: #6a9955;
      --font: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { height: 100%; background: var(--bg-main); color: var(--text); font-family: var(--font); overflow: hidden; -webkit-font-smoothing: antialiased; }
    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.12); border-radius: 3px; }

    /* Visual Top Loading Strip (sleek, minimal, zero clutter) */
    .top-load-bar { position: fixed; top: 0; left: 0; right: 0; height: 2.5px; z-index: 200; background: transparent; pointer-events: none; overflow: hidden; }
    .top-load-fill { height: 100%; width: 0%; background: #ececec; transition: width 0.35s ease; }
    .top-load-bar.indeterminate .top-load-fill {
      width: 38%; background: linear-gradient(90deg, transparent, #ececec, transparent);
      animation: slideLoad 1.2s ease-in-out infinite;
    }
    @keyframes slideLoad { 0% { transform: translateX(-100%); } 100% { transform: translateX(350%); } }
    @keyframes pulse { 0%,100% { opacity: 0.35; transform: scale(0.85); } 50% { opacity: 1; transform: scale(1.1); } }
    @keyframes shimmer { 0% { background-position: 100% 0; } 100% { background-position: -100% 0; } }

    /* Auth Screen */
    .auth-screen {
      position: fixed; inset: 0; background: #171717; z-index: 180;
      display: none; place-items: center; padding: 20px;
    }
    .auth-screen.open { display: grid; }
    .auth-card {
      width: 100%; max-width: 400px; background: #212121; border: 1px solid var(--border-strong);
      border-radius: 20px; padding: 28px 24px; display: flex; flex-direction: column; gap: 14px;
      box-shadow: 0 24px 64px rgba(0,0,0,0.55);
    }
    .auth-card h1 { font-size: 24px; font-weight: 600; text-align: center; }
    .auth-sub { font-size: 13.5px; color: var(--text-muted); text-align: center; line-height: 1.5; }
    .google-btn {
      width: 100%; height: 45px; border-radius: 999px; border: none; background: #ffffff; color: #171717;
      font-size: 14.5px; font-weight: 600; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 10px; font-family: var(--font);
    }
    .google-btn:hover { opacity: 0.92; }
    .auth-sep { display: flex; align-items: center; gap: 10px; color: var(--text-muted); font-size: 12px; }
    .auth-sep::before, .auth-sep::after { content: ""; flex: 1; height: 1px; background: var(--border); }
    .auth-input {
      width: 100%; height: 41px; padding: 0 12px; border-radius: 10px; border: 1px solid var(--border-strong);
      background: #171717; color: var(--text); font-size: 14px; font-family: var(--font); outline: none;
    }
    .auth-err { font-size: 12.5px; color: #f87171; text-align: center; display: none; }

    /* Shell */
    .shell { display: flex; flex-direction: column; height: 100vh; width: 100vw; }
    .topbar {
      height: 50px; background: var(--bg-sidebar); border-bottom: 1px solid var(--border);
      padding: 0 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-shrink: 0;
    }
    .top-left { display: flex; align-items: center; gap: 6px; position: relative; }
    .top-right { display: flex; align-items: center; gap: 8px; }
    .icon-btn {
      width: 32px; height: 32px; border-radius: 8px; border: none; background: transparent;
      color: var(--text-secondary); cursor: pointer; display: grid; place-items: center;
    }
    .icon-btn:hover { background: var(--bg-elevated); color: var(--text); }
    .icon-btn.recording { background: rgba(239,68,68,0.2); color: #fca5a5; }
    .icon-btn svg { width: 17px; height: 17px; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

    .model-trigger {
      display: inline-flex; align-items: center; gap: 7px; padding: 5px 10px; border-radius: 8px;
      border: none; background: transparent; color: var(--text); font-size: 14.5px; font-weight: 600;
      font-family: var(--font); cursor: pointer;
    }
    .model-trigger:hover { background: var(--bg-elevated); }
    .model-trigger svg { width: 14px; height: 14px; stroke: var(--text-muted); fill: none; stroke-width: 2; }

    .model-popover {
      position: absolute; top: 42px; left: 36px; width: 300px; background: var(--bg-popover);
      border: 1px solid var(--border-strong); border-radius: 12px; padding: 6px;
      box-shadow: 0 12px 36px rgba(0,0,0,0.5); display: none; flex-direction: column; gap: 2px; z-index: 80;
    }
    .model-popover.open { display: flex; }
    .popover-section { padding: 5px 10px 3px; font-size: 11px; color: var(--text-muted); font-weight: 500; }
    .popover-item {
      width: 100%; padding: 8px 10px; border-radius: 8px; border: none; background: transparent;
      color: var(--text); font-family: var(--font); text-align: left; cursor: pointer;
      display: flex; align-items: center; justify-content: space-between;
    }
    .popover-item:hover { background: rgba(255,255,255,0.06); }
    .p-title { font-size: 13px; font-weight: 500; display: block; }
    .p-desc { font-size: 11px; color: var(--text-muted); display: block; }
    .popover-check { opacity: 0; font-size: 13px; }
    .popover-item.selected .popover-check { opacity: 1; }

    .status-pill {
      display: inline-flex; align-items: center; gap: 7px; padding: 4px 10px; border-radius: 999px;
      border: 1px solid var(--border); font-size: 12px; color: var(--text-secondary); cursor: pointer;
    }
    .status-pill:hover { border-color: var(--border-strong); color: var(--text); }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: #737373; flex-shrink: 0; }
    .dot.ready { background: var(--green); }
    .dot.busy { background: var(--amber); animation: pulse 1.1s infinite; }
    .dot.down { background: var(--red); }

    .ctx-chip {
      display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--text-muted);
      padding: 4px 9px; border-radius: 999px; border: 1px solid var(--border); font-variant-numeric: tabular-nums;
    }
    .ctx-mini-bar { width: 32px; height: 4px; background: rgba(255,255,255,0.1); border-radius: 999px; overflow: hidden; }
    .ctx-mini-fill { height: 100%; width: 2%; background: #d4d4d4; transition: width 0.25s; }

    .workspace { flex: 1; min-height: 0; display: flex; width: 100%; }

    /* Sidebar */
    .sidebar {
      width: 268px; background: var(--bg-sidebar); border-right: 1px solid var(--border);
      display: flex; flex-direction: column; flex-shrink: 0; transition: width 0.18s; overflow: hidden;
    }
    .sidebar.collapsed { width: 0; border-right: none; }
    .sidebar-actions { padding: 10px 8px 6px; display: flex; flex-direction: column; gap: 2px; }
    .nav-btn {
      width: 100%; height: 35px; padding: 0 10px; border-radius: 8px; border: none; background: transparent;
      color: var(--text); font-size: 13.5px; font-family: var(--font); cursor: pointer;
      display: flex; align-items: center; justify-content: space-between;
    }
    .nav-btn:hover { background: var(--bg-main); }
    .nav-btn-left { display: flex; align-items: center; gap: 10px; }
    .nav-btn svg { width: 15px; height: 15px; stroke: var(--text-secondary); fill: none; stroke-width: 1.8; }

    .persona-bar { padding: 2px 8px 8px; }
    .persona-select {
      width: 100%; height: 32px; padding: 0 9px; border-radius: 8px; border: 1px solid var(--border);
      background: #1f1f1f; color: var(--text-secondary); font-size: 12.5px; font-family: var(--font); outline: none;
    }
    .sidebar-search-wrap { padding: 0 8px 8px; display: none; }
    .sidebar-search-wrap.open { display: block; }
    .sidebar-search {
      width: 100%; height: 33px; padding: 0 10px; border-radius: 8px; border: 1px solid var(--border-strong);
      background: #212121; color: var(--text); font-size: 13px; font-family: var(--font); outline: none;
    }
    .chat-list { flex: 1; overflow-y: auto; padding: 0 8px 10px; display: flex; flex-direction: column; gap: 1px; }
    .date-group-label { padding: 12px 10px 4px; font-size: 11.5px; font-weight: 500; color: var(--text-muted); }
    .chat-item {
      height: 35px; padding: 0 6px 0 10px; border-radius: 8px; font-size: 13.5px; color: var(--text-secondary);
      cursor: pointer; display: flex; align-items: center; justify-content: space-between; gap: 4px;
    }
    .chat-item:hover { background: var(--bg-main); color: var(--text); }
    .chat-item.active { background: var(--bg-surface); color: var(--text); }
    .chat-item-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
    .chat-item-actions { display: none; gap: 1px; }
    .chat-item:hover .chat-item-actions, .chat-item.active .chat-item-actions { display: flex; }
    .mini-icon {
      width: 23px; height: 23px; border-radius: 5px; border: none; background: transparent;
      color: var(--text-muted); cursor: pointer; display: grid; place-items: center;
    }
    .mini-icon:hover { background: rgba(255,255,255,0.08); color: var(--text); }
    .mini-icon svg { width: 13px; height: 13px; stroke: currentColor; fill: none; stroke-width: 1.8; }

    .sidebar-footer { padding: 8px; border-top: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; }
    .quota-box {
      background: #1c1c1c; border: 1px solid var(--border); border-radius: 10px;
      padding: 9px 10px; display: flex; flex-direction: column; gap: 6px;
    }
    .q-row { display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: var(--text-muted); }
    .q-row strong { color: var(--text); font-size: 12px; font-variant-numeric: tabular-nums; }
    .q-bar { width: 100%; height: 3.5px; background: rgba(255,255,255,0.08); border-radius: 999px; overflow: hidden; }
    .q-bar-fill { height: 100%; width: 0%; background: #d4d4d4; transition: width 0.3s; }
    .user-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 7px 8px; border-radius: 9px; background: #1e1e1e; border: 1px solid var(--border);
    }
    .user-info { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
    .avatar { width: 28px; height: 28px; border-radius: 50%; background: #333; object-fit: cover; display: grid; place-items: center; font-size: 12px; font-weight: 600; flex-shrink: 0; }
    .u-name { font-size: 12.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .u-mail { font-size: 10.5px; color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tiny-btn {
      background: transparent; border: 1px solid var(--border-strong); color: var(--text-secondary);
      font-size: 10.5px; padding: 3px 7px; border-radius: 6px; cursor: pointer; font-family: var(--font);
    }
    .tiny-btn:hover { background: var(--bg-elevated); color: var(--text); }

    /* Chat Main */
    .chat-main { flex: 1; display: flex; flex-direction: column; min-width: 0; position: relative; }
    .messages { flex: 1; overflow-y: auto; padding: 18px 24px 36px; scroll-behavior: smooth; }
    .messages-inner { width: 100%; max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; }
    .welcome { min-height: calc(100vh - 260px); display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 18px; }
    .welcome h1 { font-size: 28px; font-weight: 600; }
    .quick-pills { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 600px; }
    .quick-pill {
      padding: 9px 15px; border-radius: 999px; border: 1px solid var(--border-strong);
      background: transparent; color: var(--text-secondary); font-family: var(--font); font-size: 13.5px; cursor: pointer;
    }
    .quick-pill:hover { background: var(--bg-elevated); color: var(--text); }

    .msg-row { display: flex; width: 100%; }
    .msg-row.user { flex-direction: column; align-items: flex-end; gap: 4px; }
    .msg-row.assistant { flex-direction: column; align-items: stretch; gap: 8px; }
    .user-bubble {
      max-width: 78%; background: var(--bg-surface); color: var(--text); padding: 10px 15px;
      border-radius: 20px; font-size: 14.5px; line-height: 1.6; white-space: pre-wrap; word-break: break-word;
    }
    .sources-strip { display: flex; flex-wrap: wrap; gap: 6px; }
    .sources-strip:empty { display: none; }
    .source-pill {
      display: inline-flex; align-items: center; gap: 6px; max-width: 240px; padding: 5px 10px;
      border-radius: 9px; border: 1px solid var(--border-strong); background: #1b1b1b;
      color: var(--text-secondary); font-size: 12px; text-decoration: none;
    }
    .source-pill span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wake-inline {
      display: flex; align-items: center; gap: 9px; padding: 9px 12px; border-radius: 10px;
      background: #1a1a1a; border: 1px solid var(--border); font-size: 13px; color: var(--text-secondary);
    }
    .reasoning-wrap { display: flex; flex-direction: column; gap: 5px; }
    .reasoning-wrap.hidden { display: none; }
    .reasoning-toggle {
      align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; border: none;
      background: transparent; color: var(--text-muted); font-family: var(--font); font-size: 13px; font-weight: 500; cursor: pointer;
    }
    .reasoning-body {
      display: none; margin-left: 4px; padding: 2px 0 2px 12px; border-left: 2px solid rgba(255,255,255,0.14);
      color: var(--text-muted); font-size: 13px; line-height: 1.6; white-space: pre-wrap; max-height: 280px; overflow-y: auto;
    }
    .reasoning-wrap.open .reasoning-body { display: block; }
    .answer-body { font-size: 15px; line-height: 1.7; color: var(--text); word-break: break-word; }
    .md p { margin-bottom: 10px; } .md p:last-child { margin-bottom: 0; }
    .md h1 { font-size: 20px; margin: 14px 0 6px; } .md h2 { font-size: 17px; margin: 12px 0 6px; } .md h3 { font-size: 15.5px; margin: 10px 0 4px; }
    .md ul, .md ol { margin: 6px 0 10px 20px; }
    .md code { font-family: var(--mono); font-size: 13px; background: rgba(255,255,255,0.08); padding: 2px 5px; border-radius: 5px; }
    .md a { color: #d4d4d4; }
    .code-block { margin: 12px 0; border-radius: 10px; border: 1px solid var(--border); background: var(--bg-code); overflow: hidden; }
    .code-header { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; background: var(--bg-code-head); font-size: 11.5px; color: var(--text-muted); }
    .code-act-btn { background: none; border: none; color: var(--text-secondary); font-size: 11.5px; cursor: pointer; padding: 2px 7px; border-radius: 5px; font-family: var(--font); }
    .code-act-btn:hover { background: rgba(255,255,255,0.08); color: var(--text); }
    .code-block pre { padding: 12px; overflow-x: auto; font-family: var(--mono); font-size: 13px; line-height: 1.55; }
    .code-block pre code { background: none; padding: 0; }
    .msg-actions { display: flex; align-items: center; gap: 6px; }
    .msg-action-btn { border: none; background: transparent; color: var(--text-muted); padding: 4px 6px; border-radius: 6px; cursor: pointer; font-size: 12px; font-family: var(--font); }
    .msg-action-btn:hover { background: var(--bg-elevated); color: var(--text); }
    .msg-metrics { font-size: 11.5px; color: var(--text-muted); margin-left: 4px; }

    /* Composer */
    .composer-wrap { padding: 6px 24px 16px; flex-shrink: 0; }
    .composer {
      max-width: 780px; margin: 0 auto; background: var(--bg-surface); border: 1px solid var(--border);
      border-radius: 24px; padding: 11px 13px 9px 15px; display: flex; flex-direction: column; gap: 8px;
    }
    .composer textarea {
      width: 100%; background: none; border: none; outline: none; color: var(--text);
      font-family: var(--font); font-size: 14.5px; line-height: 1.5; resize: none; max-height: 180px; min-height: 22px;
    }
    .composer-bar { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .composer-left { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .pill-toggle {
      display: inline-flex; align-items: center; gap: 5px; height: 29px; padding: 0 11px; border-radius: 999px;
      border: 1px solid var(--border-strong); background: transparent; color: var(--text-secondary);
      font-size: 12px; font-weight: 500; font-family: var(--font); cursor: pointer;
    }
    .pill-toggle.active { background: rgba(255,255,255,0.14); border-color: rgba(255,255,255,0.3); color: var(--text); }
    .send-btn { width: 32px; height: 32px; border-radius: 50%; border: none; background: #fff; color: #171717; cursor: pointer; display: grid; place-items: center; }
    .send-btn svg { width: 16px; height: 16px; stroke: currentColor; fill: none; stroke-width: 2.3; }

    /* Artifact panel */
    .artifact-panel { width: 46%; min-width: 340px; background: #161616; border-left: 1px solid var(--border-strong); display: none; flex-direction: column; }
    .artifact-panel.open { display: flex; }
    .artifact-head { height: 44px; padding: 0 12px; border-bottom: 1px solid var(--border); display: flex; align-items: center; justify-content: space-between; }
    .artifact-iframe { flex: 1; width: 100%; border: none; background: #fff; }

    /* Modal */
    .modal-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.68); display: none; place-items: center; z-index: 150; }
    .modal-backdrop.open { display: grid; }
    .modal {
      width: 92%; max-width: 560px; background: #242424; border: 1px solid var(--border-strong);
      border-radius: 16px; padding: 22px; display: flex; flex-direction: column; gap: 14px; max-height: 88vh; overflow-y: auto;
    }
    .modal-head { display: flex; justify-content: space-between; align-items: center; }
    .field { display: flex; flex-direction: column; gap: 5px; }
    .field label { font-size: 12.5px; color: var(--text-secondary); }
    .field input, .field select, .field textarea {
      background: #171717; border: 1px solid var(--border-strong); border-radius: 8px;
      color: var(--text); padding: 8px 10px; font-size: 13.5px; font-family: var(--font); outline: none;
    }
    .btn { padding: 7px 14px; border-radius: 999px; font-size: 12.5px; font-weight: 500; cursor: pointer; border: 1px solid var(--border-strong); background: transparent; color: var(--text); font-family: var(--font); }
    .btn.primary { background: #fff; color: #171717; border-color: #fff; }
    .admin-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .admin-table th, .admin-table td { border-bottom: 1px solid var(--border); padding: 8px 6px; text-align: left; }
    .admin-table th { color: var(--text-muted); font-weight: 500; }

    @media (max-width: 820px) {
      .sidebar { position: fixed; inset: 50px auto 0 0; z-index: 90; height: calc(100vh - 50px); }
      .ctx-chip { display: none; }
    }
  </style>
</head>
<body>
  <div class="top-load-bar" id="topLoadBar"><div class="top-load-fill" id="topLoadFill"></div></div>

  <!-- Google / Email Login Screen -->
  <div class="auth-screen" id="authScreen">
    <div class="auth-card">
      <h1>Colab AI</h1>
      <p class="auth-sub">Connectez-vous pour retrouver toutes vos discussions synchronisées sur PC et téléphone.</p>
      <button class="google-btn" id="googleLoginBtn" type="button">
        <svg width="18" height="18" viewBox="0 0 48 48"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
        <span>Continuer avec Google</span>
      </button>
      <div class="auth-sep">ou avec votre email</div>
      <input class="auth-input" id="authName" placeholder="Prénom / Pseudo" style="display:none;" />
      <input class="auth-input" id="authEmail" type="email" placeholder="Adresse email" />
      <input class="auth-input" id="authPass" type="password" placeholder="Mot de passe (6+ car.)" />
      <button class="btn primary" id="emailSubmitBtn" style="height:42px;font-size:14px;">Se connecter</button>
      <div id="authSwitch" style="text-align:center;font-size:13px;color:var(--text-muted);cursor:pointer;">Pas encore de compte ? <strong style="color:var(--text);">Créer un compte</strong></div>
      <div class="auth-err" id="authErr"></div>
    </div>
  </div>

  <div class="shell">
    <header class="topbar">
      <div class="top-left">
        <button class="icon-btn" id="toggleSidebarBtn" title="Menu">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="9" y1="4" x2="9" y2="20"/></svg>
        </button>
        <button class="model-trigger" id="modelTriggerBtn">
          <span id="activeModelShort">Auto (Adaptatif)</span>
          <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="model-popover" id="modelPopover">
          <div class="popover-section">Routage intelligent (3 niveaux)</div>
          <div id="popoverModes"></div>
          <div style="height:1px;background:var(--border);margin:4px 6px;"></div>
          <div class="popover-section">Modèles sur Colab</div>
          <div id="popoverModels"></div>
        </div>
      </div>

      <div class="top-right">
        <div class="ctx-chip"><span id="ctxLabel">Ctx 0 / 64K</span><div class="ctx-mini-bar"><div class="ctx-mini-fill" id="ctxFill"></div></div></div>
        <div class="status-pill" id="statusPill" title="Cliquer pour actualiser / réveiller">
          <span class="dot" id="topDot"></span>
          <span id="topStatusTxt">Veille</span>
        </div>
        <button class="icon-btn" id="openAdminBtn" title="Admin & Quotas" style="display:none;">
          <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
        </button>
        <button class="icon-btn" id="openSettingsBtn" title="Paramètres">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
        </button>
      </div>
    </header>

    <div class="workspace">
      <aside class="sidebar" id="sidebar">
        <div class="sidebar-actions">
          <button class="nav-btn" id="newChatBtn"><span class="nav-btn-left"><svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg><span>Nouveau chat</span></span></button>
          <button class="nav-btn" id="searchToggleBtn"><span class="nav-btn-left"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg><span>Rechercher</span></span></button>
        </div>
        <div class="persona-bar">
          <select class="persona-select" id="personaSelect">
            <option value="default">Assistant : Sans filtre (Défaut)</option>
            <option value="dev">Assistant : Développeur Senior</option>
            <option value="writer">Assistant : Rédacteur Pro</option>
            <option value="analyst">Assistant : Analyste & Stratège</option>
            <option value="tutor">Assistant : Tuteur Pédagogue</option>
          </select>
        </div>
        <div class="sidebar-search-wrap" id="searchWrap"><input class="sidebar-search" id="searchInput" placeholder="Filtrer les discussions…" /></div>
        <div class="chat-list" id="chatList"></div>

        <div class="sidebar-footer">
          <div class="quota-box">
            <div class="q-row"><span>Mon quota mensuel</span><strong id="myQuotaTxt">0m / 20h</strong></div>
            <div class="q-bar"><div class="q-bar-fill" id="myQuotaFill"></div></div>
            <div class="q-row"><span id="colabSubTxt">GPU en veille · 0 CU/h</span><span id="colabCuTxt"></span></div>
          </div>
          <div class="user-row">
            <div class="user-info">
              <div class="avatar" id="userAvatar">?</div>
              <div style="min-width:0;">
                <div class="u-name" id="userName">Non connecté</div>
                <div class="u-mail" id="userEmail"></div>
              </div>
            </div>
            <button class="tiny-btn" id="logoutBtn" title="Déconnexion">Sortir</button>
          </div>
        </div>
      </aside>

      <main class="chat-main">
        <div class="messages" id="chatScroll"><div class="messages-inner" id="chatMessages"></div></div>
        <div class="composer-wrap">
          <div class="composer">
            <textarea id="chatInput" rows="1" placeholder="Poser une question"></textarea>
            <div class="composer-bar">
              <div class="composer-left">
                <input type="file" id="chatFileInput" multiple style="display:none" />
                <button class="icon-btn" id="attachBtn" title="Joindre un fichier" style="width:29px;height:29px;"><svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg></button>
                <button class="pill-toggle active" id="thinkBtn"><span>Raisonnement</span></button>
                <button class="pill-toggle" id="webBtn"><span>Web</span></button>
              </div>
              <div style="display:flex;align-items:center;gap:6px;">
                <button class="icon-btn" id="micBtn" title="Dictée vocale" style="width:30px;height:30px;"><svg viewBox="0 0 24 24"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/></svg></button>
                <button class="send-btn" id="sendBtn"><svg id="sendIcon" viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg></button>
              </div>
            </div>
          </div>
        </div>
      </main>

      <aside class="artifact-panel" id="artifactPanel">
        <div class="artifact-head">
          <span style="font-size:13px;font-weight:600;">Aperçu Live</span>
          <button class="tiny-btn" id="artCloseBtn">Fermer</button>
        </div>
        <iframe class="artifact-iframe" id="artifactFrame" sandbox="allow-scripts allow-forms"></iframe>
      </aside>
    </div>
  </div>

  <!-- Settings Modal -->
  <div class="modal-backdrop" id="settingsModal">
    <div class="modal">
      <div class="modal-head"><h2>Paramètres</h2><button class="tiny-btn" id="closeSettingsBtn">Fermer</button></div>
      <div class="field">
        <label>Fenêtre de contexte max (tokens)</label>
        <select id="cfgCtx">
          <option value="0">Auto Max GPU (64K sur L4 · 128K sur A100/9B)</option>
          <option value="32768">32K tokens</option>
          <option value="65536">64K tokens</option>
          <option value="131072">128K tokens</option>
        </select>
      </div>
      <div class="field"><label>Température (<span id="tempVal">0.7</span>)</label><input type="range" id="cfgTemp" min="0" max="1.5" step="0.1" value="0.7" /></div>
      <div id="adminServerFields" style="display:none;flex-direction:column;gap:12px;border-top:1px solid var(--border);padding-top:12px;">
        <div class="field">
          <label>GPU Google Colab (Admin)</label>
          <select id="cfgGpu">
            <option value="auto">Automatique (L4 24 Go puis T4)</option>
            <option value="L4">NVIDIA L4 (24 Go)</option>
            <option value="A100">NVIDIA A100 (40 Go)</option>
            <option value="T4">NVIDIA T4 (15 Go)</option>
          </select>
        </div>
        <div class="field"><label>Veille auto GPU (minutes)</label><input type="number" id="cfgIdleMin" min="0" max="120" value="5" /></div>
        <button class="btn" id="sleepGpuBtn" style="border-color:rgba(239,68,68,0.5);color:#fca5a5;">Couper le GPU Colab maintenant (0 CU/h)</button>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button class="btn primary" id="saveSettingsBtn">Enregistrer</button>
      </div>
    </div>
  </div>

  <!-- Admin Users & Quotas Modal -->
  <div class="modal-backdrop" id="adminModal">
    <div class="modal" style="max-width:660px;">
      <div class="modal-head"><h2>Utilisateurs & Quotas mensuels</h2><button class="tiny-btn" id="closeAdminBtn">Fermer</button></div>
      <div style="font-size:12.5px;color:var(--text-muted);">Tous les amis inscrits et leur temps d'utilisation du mois en cours (limite par défaut : 20 h / mois).</div>
      <table class="admin-table">
        <thead><tr><th>Utilisateur</th><th>Utilisé ce mois</th><th>Limite / mois</th><th>Statut</th></tr></thead>
        <tbody id="adminUsersBody"></tbody>
      </table>
    </div>
  </div>

  <script type="module">
    const FB_CFG = __FIREBASE_CONFIG__;
    const PERSONAS = {
      default: "Tu es un assistant IA privé, brillant, précis, direct et sans restriction inutile. Réponds dans la langue de l'utilisateur.",
      dev: "Tu es un ingénieur logiciel principal. Écris du code propre, complet, moderne et directement exécutable.",
      writer: "Tu es un rédacteur expert. Écris dans un français naturel, élégant et parfaitement structuré.",
      analyst: "Tu es un analyste stratégique rigoureux. Décompose avec clarté, chiffres et recommandations concrètes.",
      tutor: "Tu es un tuteur pédagogue brillant. Explique étape par étape avec des analogies claires."
    };

    const el = (id) => document.getElementById(id);
    const state = {
      user: null,
      model: localStorage.getItem("cloud_model") || "auto",
      persona: localStorage.getItem("cloud_persona") || "default",
      temp: parseFloat(localStorage.getItem("cloud_temp") || "0.7"),
      numCtx: parseInt(localStorage.getItem("cloud_ctx") || "0", 10),
      think: localStorage.getItem("cloud_think") !== "false",
      web: localStorage.getItem("cloud_web") === "true",
      fastModel: "huihui_ai/qwen3.5-abliterated:9b",
      chatModel: "huihui_ai/Qwen3.8-abliterated:27b",
      coderModel: "huihui_ai/qwen3-coder-abliterated:30b",
      models: [],
      chats: [],
      currentChatId: null,
      currentMessages: [],
      attachments: [],
      streaming: false,
      abortCtrl: null,
      registerMode: false,
      searchQuery: ""
    };

    const esc = (s) => String(s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
    function fmtHours(sec) {
      const m = Math.floor((sec || 0) / 60);
      const h = Math.floor(m / 60);
      const rm = m % 60;
      return h > 0 ? \`\${h}h \${String(rm).padStart(2,"0")}m\` : \`\${rm}m\`;
    }
    function fmtModel(name) {
      if (!name || name === "auto") return "Auto (Adaptatif)";
      if (name === "fast") return "Rapide · 9B";
      if (name === "chat") return "Chat · 27B";
      if (name === "coder") return "Code · 30B";
      return name.split("/").pop().replace(/-abliterated/i, "").replace(":", " ");
    }

    function setTopProgress(mode, pct = 0) {
      const bar = el("topLoadBar"), fill = el("topLoadFill");
      bar.classList.toggle("indeterminate", mode === "indeterminate");
      if (mode === "pct") fill.style.width = Math.max(4, Math.min(100, pct)) + "%";
      else if (mode === "none") fill.style.width = "0%";
    }

    function renderMd(text) {
      if (!text) return "";
      const blocks = [];
      let p = text.replace(/\`\`\`([\\w+-]*)\\n?([\\s\\S]*?)\`\`\`/g, (_, lang, code) => {
        const idx = blocks.length;
        blocks.push({ lang: lang || "text", code: code.replace(/\\n$/, "") });
        return "@@CB_" + idx + "@@";
      });
      const lines = esc(p).split("\\n");
      const out = [];
      for (const raw of lines) {
        const t = raw.trim();
        if (!t) continue;
        if (t.startsWith("@@CB_")) { out.push(t); continue; }
        const inl = t.replace(/\`([^\`]+)\`/g,"<code>$1</code>").replace(/\\*\\*([^*]+)\\*\\*/g,"<strong>$1</strong>").replace(/\\*([^*]+)\\*/g,"<em>$1</em>");
        if (t.startsWith("### ")) out.push("<h3>"+inl.slice(4)+"</h3>");
        else if (t.startsWith("## ")) out.push("<h2>"+inl.slice(3)+"</h2>");
        else if (t.startsWith("# ")) out.push("<h1>"+inl.slice(2)+"</h1>");
        else out.push("<p>"+inl+"</p>");
      }
      let h = out.join("");
      blocks.forEach((b, i) => {
        const enc = encodeURIComponent(b.code);
        const canPrev = ["html","htm","svg"].includes(b.lang.toLowerCase()) || b.code.trim().toLowerCase().startsWith("<!doctype html");
        const prevBtn = canPrev ? \`<button class="code-act-btn" onclick="window.openArt('\${enc}')">Aperçu</button>\` : "";
        h = h.replace("@@CB_"+i+"@@", \`<div class="code-block"><div class="code-header"><span>\${esc(b.lang)}</span><div>\${prevBtn}<button class="code-act-btn" onclick="navigator.clipboard.writeText(decodeURIComponent('\${enc}'))">Copier</button></div></div><pre><code>\${esc(b.code)}</code></pre></div>\`);
      });
      return '<div class="md">'+h+'</div>';
    }
    window.openArt = (enc) => {
      el("artifactPanel").classList.add("open");
      el("artifactFrame").srcdoc = decodeURIComponent(enc);
    };
    el("artCloseBtn").onclick = () => el("artifactPanel").classList.remove("open");

    // ===== AUTH =====
    el("authSwitch").onclick = () => {
      state.registerMode = !state.registerMode;
      el("authName").style.display = state.registerMode ? "block" : "none";
      el("emailSubmitBtn").textContent = state.registerMode ? "Créer mon compte" : "Se connecter";
      el("authSwitch").innerHTML = state.registerMode
        ? 'Déjà un compte ? <strong style="color:var(--text);">Se connecter</strong>'
        : 'Pas encore de compte ? <strong style="color:var(--text);">Créer un compte</strong>';
    };

    el("emailSubmitBtn").onclick = async () => {
      el("authErr").style.display = "none";
      const ep = state.registerMode ? "/api/auth/register" : "/api/auth/login";
      const r = await fetch(ep, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: el("authEmail").value.trim(), password: el("authPass").value, name: el("authName").value.trim() })
      });
      const d = await r.json();
      if (!r.ok) { el("authErr").textContent = d.error || "Erreur"; el("authErr").style.display = "block"; return; }
      el("authScreen").classList.remove("open");
      await bootAuthenticated();
    };

    if (FB_CFG && FB_CFG.apiKey) {
      const [{ initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup }] = await Promise.all([
        import("https://www.gstatic.com/firebasejs/11.3.1/firebase-app.js"),
        import("https://www.gstatic.com/firebasejs/11.3.1/firebase-auth.js"),
      ]);
      const fbApp = initializeApp(FB_CFG);
      const fbAuth = getAuth(fbApp);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      el("googleLoginBtn").onclick = async () => {
        el("authErr").style.display = "none";
        try {
          const res = await signInWithPopup(fbAuth, provider);
          const idToken = await res.user.getIdToken();
          const r = await fetch("/api/auth/firebase", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) });
          const d = await r.json();
          if (!r.ok) { el("authErr").textContent = d.error || "Erreur Google"; el("authErr").style.display = "block"; return; }
          el("authScreen").classList.remove("open");
          await bootAuthenticated();
        } catch (e) {
          el("authErr").textContent = e.message || "Connexion Google annulée.";
          el("authErr").style.display = "block";
        }
      };
    } else {
      el("googleLoginBtn").style.display = "none";
    }

    el("logoutBtn").onclick = async () => {
      await fetch("/api/auth/logout", { method: "POST" });
      location.reload();
    };

    // ===== CLOUD CHATS SYNC =====
    async function loadChats() {
      const r = await fetch("/api/chats");
      if (!r.ok) return;
      const d = await r.json();
      state.chats = d.chats || [];
      if (!state.currentChatId && state.chats.length) state.currentChatId = state.chats[0].id;
      renderChatList();
      if (state.currentChatId) await loadChatMessages(state.currentChatId);
      else renderMessages();
    }

    async function loadChatMessages(chatId) {
      state.currentChatId = chatId;
      renderChatList();
      const r = await fetch("/api/chats/" + encodeURIComponent(chatId) + "/messages");
      if (r.ok) {
        const d = await r.json();
        state.currentMessages = d.messages || [];
      } else {
        state.currentMessages = [];
      }
      renderMessages();
    }

    async function syncCurrentChatToCloud(titleOverride = null) {
      if (!state.currentChatId) return;
      const c = state.chats.find(x => x.id === state.currentChatId);
      const title = titleOverride || c?.title || "Nouvelle discussion";
      await fetch("/api/chats/" + encodeURIComponent(state.currentChatId) + "/messages", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, messages: state.currentMessages })
      });
    }

    function renderChatList() {
      const box = el("chatList"); box.innerHTML = "";
      const q = state.searchQuery.toLowerCase().trim();
      const list = state.chats.filter(c => !q || (c.title || "").toLowerCase().includes(q));
      list.forEach(c => {
        const div = document.createElement("div");
        div.className = "chat-item" + (c.id === state.currentChatId ? " active" : "");
        div.innerHTML = \`<span class="chat-item-title">\${esc(c.title)}</span><div class="chat-item-actions"><button class="mini-icon del-btn" title="Supprimer">×</button></div>\`;
        div.querySelector(".chat-item-title").onclick = () => loadChatMessages(c.id);
        div.querySelector(".del-btn").onclick = async (e) => {
          e.stopPropagation();
          await fetch("/api/chats/" + encodeURIComponent(c.id), { method: "DELETE" });
          state.chats = state.chats.filter(x => x.id !== c.id);
          if (state.currentChatId === c.id) { state.currentChatId = state.chats[0]?.id || null; state.currentMessages = []; }
          renderChatList();
          if (state.currentChatId) await loadChatMessages(state.currentChatId); else renderMessages();
        };
        box.appendChild(div);
      });
    }

    function renderMessages() {
      const box = el("chatMessages");
      if (!state.currentMessages.length) {
        box.innerHTML = \`<div class="welcome"><h1>Comment puis-je vous aider ?</h1><div class="quick-pills">
          <button class="quick-pill" onclick="window.quickSend('Explique-moi un sujet complexe clairement avec des exemples.')">Expliquer un sujet</button>
          <button class="quick-pill" onclick="window.quickSend('Crée une mini-application HTML/CSS/JS interactive complète dans un seul bloc HTML.')">Créer un Artifact HTML</button>
          <button class="quick-pill" onclick="window.quickSend('Recherche les dernières actus IA open-source.', true)">Recherche Web</button>
        </div></div>\`;
        return;
      }
      box.innerHTML = "";
      state.currentMessages.forEach(m => {
        const row = document.createElement("div");
        row.className = "msg-row " + m.role;
        if (m.role === "user") {
          row.innerHTML = \`<div class="user-bubble">\${esc(m.content)}</div>\`;
        } else {
          const srcs = (m.sources || []).map(s => \`<a class="source-pill" href="\${esc(s.url)}" target="_blank"><span>\${esc(s.title)}</span></a>\`).join("");
          row.innerHTML = \`
            <div class="sources-strip">\${srcs}</div>
            <div class="reasoning-wrap \${m.thinking ? "" : "hidden"}">
              <button class="reasoning-toggle" type="button">\${m.thinkSec ? "A réfléchi pendant "+esc(m.thinkSec)+" s" : "Voir le raisonnement"}</button>
              <div class="reasoning-body">\${esc(m.thinking || "")}</div>
            </div>
            <div class="answer-body">\${renderMd(m.content)}</div>
            <div class="msg-actions">
              <button class="msg-action-btn copy-b">Copier</button>
              <span class="msg-metrics">\${esc(m.meta || "")}</span>
            </div>\`;
          row.querySelector(".reasoning-toggle").onclick = () => row.querySelector(".reasoning-wrap").classList.toggle("open");
          row.querySelector(".copy-b").onclick = () => navigator.clipboard.writeText(m.content || "");
        }
        box.appendChild(row);
      });
      el("chatScroll").scrollTop = el("chatScroll").scrollHeight;
    }

    window.quickSend = (t, web = false) => {
      if (web) { state.web = true; el("webBtn").classList.add("active"); }
      el("chatInput").value = t;
      sendMessage();
    };

    async function sendMessage() {
      if (state.streaming) { state.abortCtrl?.abort(); return; }
      let txt = el("chatInput").value.trim();
      if (!txt && !state.attachments.length) return;
      if (state.attachments.length) {
        txt = (txt || "Analyse ces fichiers.") + state.attachments.map(f => \`\\n\\n--- Fichier joint : \${f.name} ---\\n\\\`\\\`\\\`\\n\${f.content}\\n\\\`\\\`\\\`\`).join("");
        state.attachments = [];
      }
      if (!state.currentChatId) {
        const cid = crypto.randomUUID();
        const title = txt.slice(0, 42) + (txt.length > 42 ? "…" : "");
        state.currentChatId = cid;
        state.chats.unshift({ id: cid, title, pinned: false, updated_at: Date.now() });
        renderChatList();
      } else if (!state.currentMessages.length) {
        const c = state.chats.find(x => x.id === state.currentChatId);
        if (c) { c.title = txt.slice(0, 42) + (txt.length > 42 ? "…" : ""); renderChatList(); }
      }

      const uMsg = { id: crypto.randomUUID(), role: "user", content: txt };
      const aiMsg = { id: crypto.randomUUID(), role: "assistant", content: "", thinking: "", thinkSec: "", meta: "", sources: [] };
      state.currentMessages.push(uMsg, aiMsg);
      el("chatInput").value = ""; el("chatInput").style.height = "auto";
      renderMessages();

      state.streaming = true;
      state.abortCtrl = new AbortController();
      setTopProgress("indeterminate");
      const rows = el("chatMessages").querySelectorAll(".msg-row.assistant");
      const lastRow = rows[rows.length - 1];
      const ansEl = lastRow.querySelector(".answer-body");
      const rWrap = lastRow.querySelector(".reasoning-wrap");
      const rBody = lastRow.querySelector(".reasoning-body");
      const rTog = lastRow.querySelector(".reasoning-toggle");
      const srcEl = lastRow.querySelector(".sources-strip");
      const metEl = lastRow.querySelector(".msg-metrics");

      const t0 = performance.now();
      let thinkT0 = null;
      try {
        const opts = { temperature: state.temp };
        if (state.numCtx > 0) opts.num_ctx = state.numCtx;
        const r = await fetch("/api/chat", {
          method: "POST", signal: state.abortCtrl.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: state.model,
            messages: [{ role: "system", content: PERSONAS[state.persona] || PERSONAS.default }, ...state.currentMessages.slice(0, -1).map(m => ({ role: m.role, content: m.content }))],
            stream: true, think: state.think, web_search: state.web, options: opts
          })
        });
        if (!r.ok) {
          const e = await r.json().catch(() => ({ error: "HTTP " + r.status }));
          throw new Error(e.error || "HTTP " + r.status);
        }
        const reader = r.body.getReader(), dec = new TextDecoder();
        let buf = "", rTag = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\\n"); buf = lines.pop() || "";
          for (const ln of lines) {
            if (!ln.trim()) continue;
            const ch = JSON.parse(ln);
            if (ch.web_sources) {
              aiMsg.sources = ch.web_sources;
              srcEl.innerHTML = aiMsg.sources.map(s => \`<a class="source-pill" href="\${esc(s.url)}" target="_blank"><span>\${esc(s.title)}</span></a>\`).join("");
              continue;
            }
            if (ch.status_phase) {
              setTopProgress("pct", ch.status_progress || 25);
              ansEl.innerHTML = \`<div class="wake-inline"><span class="dot busy"></span><div><strong>\${esc(ch.status_label)}</strong> \${ch.status_progress ? "("+ch.status_progress+"%)" : ""}<div style="font-size:12px;color:var(--text-muted);">\${esc(ch.status_detail || "")}</div></div></div>\`;
              continue;
            }
            if (ch.routed_model) {
              setTopProgress("none");
              rTag = fmtModel(ch.routed_model) + (ch.num_ctx ? " · " + Math.round(ch.num_ctx / 1024) + "K" : "");
              ansEl.innerHTML = "";
              continue;
            }
            if (ch.message?.thinking) {
              if (!thinkT0) { thinkT0 = performance.now(); rWrap.classList.remove("hidden"); rWrap.classList.add("open"); }
              aiMsg.thinking += ch.message.thinking;
              rBody.textContent = aiMsg.thinking;
              rTog.textContent = \`Réflexion… \${((performance.now() - thinkT0) / 1000).toFixed(1)} s\`;
            }
            if (ch.message?.content) {
              if (thinkT0 && !aiMsg.thinkSec) {
                aiMsg.thinkSec = ((performance.now() - thinkT0) / 1000).toFixed(1);
                rTog.textContent = \`A réfléchi pendant \${aiMsg.thinkSec} s\`;
                rWrap.classList.remove("open");
              }
              aiMsg.content += ch.message.content;
              ansEl.innerHTML = renderMd(aiMsg.content);
              el("chatScroll").scrollTop = el("chatScroll").scrollHeight;
            }
            if (ch.done) {
              const sec = ((performance.now() - t0) / 1000).toFixed(1);
              if (ch.prompt_eval_count) {
                const cap = state.numCtx > 0 ? state.numCtx : 65536;
                const used = ch.prompt_eval_count + (ch.eval_count || 0);
                el("ctxLabel").textContent = \`Ctx \${used >= 1000 ? (used/1000).toFixed(1)+"K" : used} / \${Math.round(cap/1024)}K\`;
                el("ctxFill").style.width = Math.min(100, Math.max(3, Math.round(used/cap*100))) + "%";
              }
              aiMsg.meta = rTag ? \`\${rTag} · \${sec} s\` : \`\${sec} s\`;
              metEl.textContent = aiMsg.meta;
            }
          }
        }
      } catch (err) {
        if (err.name !== "AbortError") {
          aiMsg.content = aiMsg.content || ("Erreur : " + err.message);
          ansEl.innerHTML = renderMd(aiMsg.content);
        }
      } finally {
        state.streaming = false; state.abortCtrl = null;
        setTopProgress("none");
        await syncCurrentChatToCloud();
        pollStatus();
      }
    }

    // ===== STATUS & ADMIN =====
    function renderModelPopover() {
      const modes = el("popoverModes"); modes.innerHTML = "";
      [
        ["auto", "Auto (Adaptatif)", "Choisit auto entre 9B, Chat 27B et Coder 30B"],
        ["fast", "Rapide · 9B", fmtModel(state.fastModel)],
        ["chat", "Chat & Raisonnement · 27B", fmtModel(state.chatModel)],
        ["coder", "Code & Complexe · 30B", fmtModel(state.coderModel)]
      ].forEach(([id, title, desc]) => {
        const b = document.createElement("button");
        b.className = "popover-item" + (state.model === id ? " selected" : "");
        b.innerHTML = \`<span><span class="p-title">\${esc(title)}</span><span class="p-desc">\${esc(desc)}</span></span><span class="popover-check">✓</span>\`;
        b.onclick = () => { state.model = id; localStorage.setItem("cloud_model", id); el("activeModelShort").textContent = fmtModel(id); el("modelPopover").classList.remove("open"); renderModelPopover(); };
        modes.appendChild(b);
      });
    }

    async function pollStatus() {
      const r = await fetch("/api/status");
      if (r.status === 401) { el("authScreen").classList.add("open"); return; }
      if (!r.ok) return;
      const s = await r.json();
      const busy = ["booting","installing","starting_ollama","downloading","prewarming","connecting"].includes(s.phase);
      el("topDot").className = "dot " + (s.phase === "ready" ? "ready" : (busy ? "busy" : (s.phase === "error" ? "down" : "")));
      el("topStatusTxt").textContent = s.phase === "ready" ? (s.quota?.gpu_name || "Prêt") : (busy ? \`\${s.progress || 15}%\` : "Veille");
      if (busy && !state.streaming) setTopProgress("pct", s.progress || 20);
      else if (!state.streaming) setTopProgress("none");

      if (s.fast_model) state.fastModel = s.fast_model;
      if (s.chat_model) state.chatModel = s.chat_model;
      if (s.coder_model) state.coderModel = s.coder_model;
      renderModelPopover();

      if (s.user) {
        state.user = s.user;
        el("userName").textContent = s.user.name || s.user.email;
        el("userEmail").textContent = s.user.email;
        el("userAvatar").innerHTML = s.user.photo_url ? \`<img class="avatar" src="\${esc(s.user.photo_url)}"/>\` : esc((s.user.name || s.user.email || "?")[0].toUpperCase());
        const lim = s.user.monthly_limit_min;
        const used = s.user.used_seconds || 0;
        el("myQuotaTxt").textContent = lim < 0 ? \`\${fmtHours(used)} / Illimité\` : \`\${fmtHours(used)} / \${Math.round(lim/60)}h\`;
        const pct = lim < 0 ? 10 : Math.min(100, Math.round((used / Math.max(60, lim * 60)) * 100));
        el("myQuotaFill").style.width = pct + "%";
        const isAdmin = s.user.role === "admin";
        el("openAdminBtn").style.display = isAdmin ? "grid" : "none";
        el("adminServerFields").style.display = isAdmin ? "flex" : "none";
      }
      if (s.quota) {
        el("colabSubTxt").textContent = s.phase === "ready" ? \`\${s.quota.gpu_name} · Actif\` : (busy ? s.phase_label : "GPU en veille · 0 CU/h");
        el("colabCuTxt").textContent = typeof s.quota.remaining_cu === "number" ? \`\${s.quota.remaining_cu.toFixed(0)} CU\` : "";
      }
    }

    async function openAdminPanel() {
      el("adminModal").classList.add("open");
      const r = await fetch("/api/admin/users");
      if (!r.ok) return;
      const d = await r.json();
      const tb = el("adminUsersBody"); tb.innerHTML = "";
      (d.users || []).forEach(u => {
        const tr = document.createElement("tr");
        tr.innerHTML = \`
          <td><strong>\${esc(u.name || u.email)}</strong><div style="font-size:11px;color:var(--text-muted);">\${esc(u.email)}</div></td>
          <td>\${fmtHours(u.used_seconds)} (\${u.messages_count} msg)</td>
          <td><select class="lim-sel" style="background:#171717;color:#ececec;border:1px solid var(--border-strong);border-radius:6px;padding:3px 6px;">
            <option value="300" \${u.monthly_limit_min===300?"selected":""}>5h / mois</option>
            <option value="600" \${u.monthly_limit_min===600?"selected":""}>10h / mois</option>
            <option value="1200" \${u.monthly_limit_min===1200?"selected":""}>20h / mois</option>
            <option value="3000" \${u.monthly_limit_min===3000?"selected":""}>50h / mois</option>
            <option value="-1" \${u.monthly_limit_min<0?"selected":""}>Illimité</option>
          </select></td>
          <td><button class="tiny-btn blk-btn">\${u.blocked ? "Débloquer" : "Bloquer"}</button></td>\`;
        tr.querySelector(".lim-sel").onchange = async (e) => {
          await fetch("/api/admin/users/" + encodeURIComponent(u.id), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ monthly_limit_min: Number(e.target.value) }) });
        };
        tr.querySelector(".blk-btn").onclick = async () => {
          await fetch("/api/admin/users/" + encodeURIComponent(u.id), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blocked: !u.blocked }) });
          openAdminPanel();
        };
        tb.appendChild(tr);
      });
    }

    // Bindings
    el("toggleSidebarBtn").onclick = () => el("sidebar").classList.toggle("collapsed");
    el("modelTriggerBtn").onclick = (e) => { e.stopPropagation(); el("modelPopover").classList.toggle("open"); };
    document.addEventListener("click", (e) => { if (!el("modelPopover").contains(e.target) && !el("modelTriggerBtn").contains(e.target)) el("modelPopover").classList.remove("open"); });
    el("statusPill").onclick = async () => { await fetch("/api/wake", { method: "POST" }); pollStatus(); };
    el("newChatBtn").onclick = () => { state.currentChatId = null; state.currentMessages = []; renderChatList(); renderMessages(); el("chatInput").focus(); };
    el("searchToggleBtn").onclick = () => { const open = el("searchWrap").classList.toggle("open"); if (open) el("searchInput").focus(); else { state.searchQuery = ""; el("searchInput").value = ""; renderChatList(); } };
    el("searchInput").oninput = (e) => { state.searchQuery = e.target.value; renderChatList(); };
    el("personaSelect").value = state.persona;
    el("personaSelect").onchange = (e) => { state.persona = e.target.value; localStorage.setItem("cloud_persona", state.persona); };
    el("thinkBtn").classList.toggle("active", state.think);
    el("webBtn").classList.toggle("active", state.web);
    el("thinkBtn").onclick = () => { state.think = !state.think; el("thinkBtn").classList.toggle("active", state.think); localStorage.setItem("cloud_think", String(state.think)); };
    el("webBtn").onclick = () => { state.web = !state.web; el("webBtn").classList.toggle("active", state.web); localStorage.setItem("cloud_web", String(state.web)); };
    el("attachBtn").onclick = () => el("chatFileInput").click();
    el("chatFileInput").onchange = async (e) => { for (const f of e.target.files || []) state.attachments.push({ name: f.name, content: (await f.text()).slice(0, 120000) }); e.target.value = ""; };
    el("sendBtn").onclick = sendMessage;
    el("chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } });
    el("chatInput").addEventListener("input", (e) => { e.target.style.height = "auto"; e.target.style.height = Math.min(e.target.scrollHeight, 180) + "px"; });

    let rec = null;
    el("micBtn").onclick = () => {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return;
      if (rec) { rec.stop(); rec = null; el("micBtn").classList.remove("recording"); return; }
      rec = new SR(); rec.lang = "fr-FR"; rec.interimResults = true;
      el("micBtn").classList.add("recording");
      rec.onresult = (ev) => { el("chatInput").value = Array.from(ev.results).map(r => r[0].transcript).join(""); };
      rec.onend = () => { rec = null; el("micBtn").classList.remove("recording"); };
      rec.start();
    };

    el("openAdminBtn").onclick = openAdminPanel;
    el("closeAdminBtn").onclick = () => el("adminModal").classList.remove("open");
    el("openSettingsBtn").onclick = () => {
      el("cfgCtx").value = String(state.numCtx);
      el("cfgTemp").value = state.temp; el("tempVal").textContent = state.temp;
      el("settingsModal").classList.add("open");
    };
    el("cfgTemp").oninput = (e) => (el("tempVal").textContent = e.target.value);
    el("closeSettingsBtn").onclick = () => el("settingsModal").classList.remove("open");
    el("sleepGpuBtn").onclick = async () => { await fetch("/api/shutdown", { method: "POST" }); el("settingsModal").classList.remove("open"); pollStatus(); };
    el("saveSettingsBtn").onclick = async () => {
      state.numCtx = parseInt(el("cfgCtx").value || "0", 10);
      state.temp = parseFloat(el("cfgTemp").value);
      localStorage.setItem("cloud_ctx", String(state.numCtx));
      localStorage.setItem("cloud_temp", String(state.temp));
      if (state.user?.role === "admin") {
        await fetch("/api/config", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ preferred_gpu: el("cfgGpu").value, idle_timeout_min: Number(el("cfgIdleMin").value || 5), preferred_ctx: state.numCtx }) });
      }
      el("settingsModal").classList.remove("open");
      pollStatus();
    };

    async function bootAuthenticated() {
      el("activeModelShort").textContent = fmtModel(state.model);
      await pollStatus();
      await loadChats();
    }

    (async () => {
      const r = await fetch("/api/me");
      if (r.status === 401) { el("authScreen").classList.add("open"); return; }
      await bootAuthenticated();
      setInterval(() => { if (!state.streaming && state.user) pollStatus(); }, 5000);
    })();
  </script>
</body>
</html>`;
