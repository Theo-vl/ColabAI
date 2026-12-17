package com.colabchat.app

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import okhttp3.Call
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.util.concurrent.TimeUnit

data class ServerStatus(
    val phase: String = "sleeping",
    val phaseLabel: String = "Instantané prêt · Colab en veille",
    val detail: String = "",
    val progress: Int = 0,
    val latencyMs: Int = 0,
    val instantReady: Boolean = true,
    val gpuName: String = "Instantané",
    val vramUsedMb: Int = 0,
    val vramTotalMb: Int = 0,
    val initialCu: Double = 200.0,
    val remainingCu: Double = 0.0,
    val hoursLeft: Double = 0.0,
    val idleTimeoutSec: Int = 300,
    val idleRemainingSec: Int = -1,
    val maxCtxChat: Int = 131072,
    val isAdmin: Boolean = false,
    val user: UserProfile? = null
)

data class AuthResult(
    val token: String,
    val user: UserProfile
)

data class MemoryItem(
    val id: String,
    val fact: String,
    val category: String = "general"
)

data class ProjectItem(
    val id: String,
    val name: String,
    val template: String = "web",
    val fileCount: Int = 0
)

data class ProjectFileItem(
    val path: String,
    val content: String
)

data class AgentPlanStep(
    val title: String,
    val status: String
)

data class AgentToolCard(
    val name: String,
    val path: String = "",
    val ok: Boolean = true,
    val running: Boolean = false,
    val summary: String = ""
)

object OllamaClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(25, TimeUnit.SECONDS)
        .readTimeout(360, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private fun JSONObject.toUserProfile(): UserProfile = UserProfile(
        email = optString("email", ""),
        name = optString("name", ""),
        photoUrl = optString("photo_url", ""),
        role = optString("role", "user"),
        monthlyLimitMin = optInt("monthly_limit_min", 1200),
        usedSeconds = optInt("used_seconds", 0)
    )

    suspend fun loginEmail(baseUrl: String, email: String, password: String, register: Boolean, name: String = ""): Result<AuthResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                val clean = baseUrl.trim().trimEnd('/')
                val ep = if (register) "/api/auth/register" else "/api/auth/login"
                val body = JSONObject().put("email", email.trim()).put("password", password).put("name", name.trim())
                val req = Request.Builder()
                    .url("$clean$ep")
                    .post(body.toString().toRequestBody("application/json".toMediaType()))
                    .build()
                client.newCall(req).execute().use { resp ->
                    val raw = resp.body?.string().orEmpty()
                    val o = runCatching { JSONObject(raw) }.getOrNull()
                    if (!resp.isSuccessful) error(o?.optString("error").orEmpty().ifBlank { "HTTP ${resp.code}" })
                    val tok = o?.optString("token").orEmpty()
                    if (tok.isBlank()) error("Jeton invalide")
                    val u = o?.optJSONObject("user")?.toUserProfile() ?: UserProfile(email = email)
                    AuthResult(tok, u)
                }
            }
        }

    suspend fun verifyToken(baseUrl: String, token: String): Result<AuthResult> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val tok = token.trim()
            if (tok.length < 20) error("Code de connexion invalide.")
            val req = Request.Builder()
                .url("$clean/api/me")
                .header("Authorization", "Bearer $tok")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("Code refusé ou expiré (HTTP ${resp.code}).")
                val u = JSONObject(resp.body?.string().orEmpty()).optJSONObject("user")?.toUserProfile()
                    ?: error("Profil introuvable.")
                AuthResult(tok, u)
            }
        }
    }

    suspend fun wakeServer(baseUrl: String, authToken: String, force: Boolean = false): Result<ServerStatus> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val body = JSONObject().put("force", force).toString().toRequestBody("application/json".toMediaType())
            val req = Request.Builder()
                .url("$clean/api/wake")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .post(body)
                .build()
            client.newCall(req).execute().use { resp ->
                if (resp.code == 401) error("AUTH_REQUIRED")
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val o = JSONObject(resp.body?.string().orEmpty())
                ServerStatus(
                    phase = o.optString("phase", "booting"),
                    phaseLabel = o.optString("phase_label", "Démarrage du serveur…"),
                    detail = o.optString("detail", "Mise en route…"),
                    progress = o.optInt("progress", 10)
                )
            }
        }
    }

    /**
     * Decoupled Wake -> Poll -> Ready helper.
     * Survives brief mobile network hiccups instead of dropping a 60s streaming HTTP request!
     */
    suspend fun ensureServerReady(
        baseUrl: String,
        authToken: String,
        onProgress: (phase: String, label: String, detail: String, percent: Int) -> Unit
    ): Result<ServerStatus> = runCatching {
        val initial = fetchStatus(baseUrl, authToken).getOrNull()
        if (initial != null && initial.phase == "ready") return@runCatching initial

        withContext(Dispatchers.Main) {
            onProgress("booting", "Réveil du serveur…", "Démarrage automatique (~45 s)…", 10)
        }
        wakeServer(baseUrl, authToken, force = false)

        val deadline = System.currentTimeMillis() + 210_000L
        var strikes = 0
        while (System.currentTimeMillis() < deadline) {
            delay(1800L)
            val res = fetchStatus(baseUrl, authToken)
            val st = res.getOrNull()
            if (st == null) {
                val msg = res.exceptionOrNull()?.message.orEmpty()
                if (msg == "AUTH_REQUIRED") error("AUTH_REQUIRED")
                strikes++
                if (strikes >= 6) error("Connexion perdue pendant le démarrage.")
                continue
            }
            strikes = 0
            if (st.phase == "ready") {
                withContext(Dispatchers.Main) { onProgress("generating", "Prêt !", "Envoi de votre message…", 95) }
                return@runCatching st
            }
            if (st.phase == "error") {
                error(st.detail.ifBlank { "Le serveur n'a pas pu démarrer." })
            }
            if (st.phase == "sleeping") {
                wakeServer(baseUrl, authToken, force = true)
            }
            withContext(Dispatchers.Main) {
                onProgress(st.phase, st.phaseLabel, st.detail, st.progress.coerceIn(12, 94))
            }
        }
        error("Le serveur a mis trop de temps à démarrer. Appuyez sur Réessayer.")
    }

    suspend fun fetchStatus(baseUrl: String, authToken: String = ""): Result<ServerStatus> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val builder = Request.Builder().url("$clean/api/status").get()
            if (authToken.isNotBlank()) builder.header("Authorization", "Bearer ${authToken.trim()}")
            val t0 = System.currentTimeMillis()
            client.newCall(builder.build()).execute().use { resp ->
                if (resp.code == 401) error("AUTH_REQUIRED")
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val latency = (System.currentTimeMillis() - t0).toInt()
                val o = JSONObject(resp.body?.string().orEmpty())
                val q = o.optJSONObject("quota") ?: o
                val maxCtxObj = o.optJSONObject("max_ctx")
                val uObj = o.optJSONObject("user")
                val idleTimeout = q.optInt("idle_timeout_sec", o.optInt("idle_timeout_sec", 300))
                val idleRem = if (q.has("idle_remaining_sec")) q.optInt("idle_remaining_sec", -1) else -1
                val gName = q.optString("gpu_name", "Instantané")
                val ph = o.optString("phase", "sleeping")
                val phLabel = o.optString("phase_label", "").ifBlank { if (ph == "ready") "Serveur prêt" else "Instantané prêt" }
                val det = o.optString("detail", "").ifBlank { "$gName · $latency ms" }
                ServerStatus(
                    phase = ph,
                    phaseLabel = phLabel,
                    detail = det,
                    progress = o.optInt("progress", if (ph == "ready") 100 else 0),
                    latencyMs = o.optInt("latency_ms", latency),
                    instantReady = o.optBoolean("instant_ready", true),
                    gpuName = gName,
                    vramUsedMb = q.optInt("vram_used_mb", 0),
                    vramTotalMb = q.optInt("vram_total_mb", 0),
                    initialCu = q.optDouble("initial_cu", 200.0),
                    remainingCu = q.optDouble("remaining_cu", 0.0),
                    hoursLeft = q.optDouble("hours_left", 0.0),
                    idleTimeoutSec = idleTimeout,
                    idleRemainingSec = idleRem,
                    maxCtxChat = maxCtxObj?.optInt("chat", 65536) ?: 65536,
                    isAdmin = o.optBoolean("is_admin", false),
                    user = uObj?.toUserProfile()
                )
            }
        }
    }

    // ===== SYNCED USER PREFS =====
    suspend fun savePrefs(
        baseUrl: String,
        authToken: String,
        defaultModel: String,
        persona: String,
        customPrompt: String,
        temperature: Float,
        autoPrewake: Boolean
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val body = JSONObject()
                .put("default_model", if (defaultModel == "puissant") "puissant" else "rapide")
                .put("persona", persona)
                .put("custom_prompt", customPrompt)
                .put("temperature", temperature.toDouble())
                .put("auto_prewake", autoPrewake)
            val req = Request.Builder()
                .url("$clean/api/prefs")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .put(body.toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(req).execute().use { if (!it.isSuccessful) error("HTTP ${it.code}") }
        }
    }

    // ===== PERSISTENT MEMORY =====
    suspend fun fetchMemories(baseUrl: String, authToken: String): Result<List<MemoryItem>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/memories").header("Authorization", "Bearer ${authToken.trim()}").get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("memories") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val o = arr.getJSONObject(i)
                        add(MemoryItem(o.optString("id"), o.optString("fact"), o.optString("category", "general")))
                    }
                }
            }
        }
    }

    suspend fun addMemory(baseUrl: String, authToken: String, fact: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/memories")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .post(JSONObject().put("fact", fact).toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(req).execute().use { if (!it.isSuccessful) error("HTTP ${it.code}") }
        }
    }

    suspend fun deleteMemory(baseUrl: String, authToken: String, id: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/memories/$id").header("Authorization", "Bearer ${authToken.trim()}").delete().build()
            client.newCall(req).execute().use { }
        }
    }

    // ===== CLOUD PROJECTS & AUTONOMOUS AGENT =====
    suspend fun fetchProjects(baseUrl: String, authToken: String): Result<List<ProjectItem>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/projects").header("Authorization", "Bearer ${authToken.trim()}").get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("projects") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val o = arr.getJSONObject(i)
                        add(ProjectItem(o.optString("id"), o.optString("name"), o.optString("template", "web"), o.optInt("file_count", 0)))
                    }
                }
            }
        }
    }

    suspend fun createProject(baseUrl: String, authToken: String, name: String, template: String = "web"): Result<ProjectItem> =
        withContext(Dispatchers.IO) {
            runCatching {
                val clean = baseUrl.trim().trimEnd('/')
                val req = Request.Builder()
                    .url("$clean/api/projects")
                    .header("Authorization", "Bearer ${authToken.trim()}")
                    .post(JSONObject().put("name", name).put("template", template).toString().toRequestBody("application/json".toMediaType()))
                    .build()
                client.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) error("HTTP ${resp.code}")
                    val p = JSONObject(resp.body?.string().orEmpty()).getJSONObject("project")
                    ProjectItem(p.optString("id"), p.optString("name"), p.optString("template", "web"), p.optInt("file_count", 0))
                }
            }
        }

    suspend fun deleteProject(baseUrl: String, authToken: String, id: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/projects/$id").header("Authorization", "Bearer ${authToken.trim()}").delete().build()
            client.newCall(req).execute().use { }
        }
    }

    suspend fun fetchProjectFiles(baseUrl: String, authToken: String, projectId: String): Result<List<ProjectFileItem>> =
        withContext(Dispatchers.IO) {
            runCatching {
                val clean = baseUrl.trim().trimEnd('/')
                val req = Request.Builder().url("$clean/api/projects/$projectId/files").header("Authorization", "Bearer ${authToken.trim()}").get().build()
                client.newCall(req).execute().use { resp ->
                    if (!resp.isSuccessful) error("HTTP ${resp.code}")
                    val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("files") ?: JSONArray()
                    buildList {
                        for (i in 0 until arr.length()) {
                            val o = arr.getJSONObject(i)
                            add(ProjectFileItem(o.optString("path"), o.optString("content")))
                        }
                    }
                }
            }
        }

    suspend fun streamAgent(
        baseUrl: String,
        authToken: String,
        projectId: String,
        prompt: String,
        model: String,
        history: List<Pair<String, String>>,
        onStatus: (label: String, detail: String, percent: Int) -> Unit,
        onPlan: (List<AgentPlanStep>) -> Unit,
        onToolStart: (name: String, path: String) -> Unit,
        onToolResult: (AgentToolCard) -> Unit,
        onMessage: (String) -> Unit
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val histArr = JSONArray().apply {
                history.takeLast(6).forEach { (r, c) -> put(JSONObject().put("role", r).put("content", c)) }
            }
            val body = JSONObject()
                .put("project_id", projectId)
                .put("prompt", prompt)
                .put("model", model)
                .put("history", histArr)
            val req = Request.Builder()
                .url("$clean/api/agent")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .post(body.toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(req).execute().use { resp ->
                if (resp.code == 401) error("AUTH_REQUIRED")
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val stream = resp.body?.byteStream() ?: error("Flux Agent vide")
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    while (true) {
                        val line = reader.readLine() ?: break
                        if (line.isBlank()) continue
                        val j = runCatching { JSONObject(line) }.getOrNull() ?: continue
                        val err = j.optString("agent_error", "")
                        if (err.isNotBlank()) error(err)
                        val sp = j.optString("status_phase", "")
                        if (sp.isNotBlank()) {
                            withContext(Dispatchers.Main) {
                                onStatus(j.optString("status_label", "Agent actif…"), j.optString("status_detail", ""), j.optInt("status_progress", 30))
                            }
                        }
                        val planArr = j.optJSONArray("agent_plan")
                        if (planArr != null) {
                            val steps = buildList {
                                for (i in 0 until planArr.length()) {
                                    val s = planArr.getJSONObject(i)
                                    add(AgentPlanStep(s.optString("title"), s.optString("status", "pending")))
                                }
                            }
                            withContext(Dispatchers.Main) { onPlan(steps) }
                        }
                        val ts = j.optJSONObject("agent_tool_start")
                        if (ts != null) {
                            withContext(Dispatchers.Main) { onToolStart(ts.optString("name"), ts.optString("path").ifBlank { ts.optString("query") }) }
                        }
                        val tr = j.optJSONObject("agent_tool_result")
                        if (tr != null) {
                            val card = AgentToolCard(
                                name = tr.optString("name"),
                                path = tr.optString("path"),
                                ok = tr.optBoolean("ok", true),
                                running = false,
                                summary = tr.optString("summary", "OK")
                            )
                            withContext(Dispatchers.Main) { onToolResult(card) }
                        }
                        val msg = j.optString("agent_message", "")
                        if (msg.isNotBlank()) {
                            withContext(Dispatchers.Main) { onMessage(msg) }
                        }
                    }
                }
            }
        }
    }

    // ===== CLOUD CHATS =====
    suspend fun fetchCloudChats(baseUrl: String, authToken: String): Result<List<ChatSession>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/chats").header("Authorization", "Bearer ${authToken.trim()}").get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("chats") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val c = arr.getJSONObject(i)
                        add(ChatSession(id = c.optString("id"), title = c.optString("title", "Discussion"), updatedAt = c.optLong("updated_at", System.currentTimeMillis()), messages = emptyList(), messagesLoaded = false))
                    }
                }
            }
        }
    }

    suspend fun fetchCloudMessages(baseUrl: String, authToken: String, chatId: String): Result<List<ChatMessage>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/chats/$chatId/messages").header("Authorization", "Bearer ${authToken.trim()}").get().build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("messages") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val m = arr.getJSONObject(i)
                        val srcArr = m.optJSONArray("sources") ?: JSONArray()
                        val srcs = buildList {
                            for (k in 0 until srcArr.length()) {
                                val s = srcArr.getJSONObject(k)
                                add(WebSource(s.optString("title"), s.optString("url"), s.optString("snippet")))
                            }
                        }
                        add(ChatMessage(id = m.optString("id"), role = m.optString("role", "user"), content = m.optString("content", ""), thinking = m.optString("thinking", ""), thinkSeconds = m.optString("thinkSec", ""), meta = m.optString("meta", ""), sources = srcs))
                    }
                }
            }
        }
    }

    suspend fun syncChatToCloud(baseUrl: String, authToken: String, chat: ChatSession): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (authToken.isBlank()) return@runCatching
            val clean = baseUrl.trim().trimEnd('/')
            val msgsArr = JSONArray()
            chat.messages.forEach { m ->
                val srcArr = JSONArray()
                m.sources.forEach { s -> srcArr.put(JSONObject().put("title", s.title).put("url", s.url).put("snippet", s.snippet)) }
                msgsArr.put(JSONObject().put("id", m.id).put("role", m.role).put("content", m.content).put("thinking", m.thinking).put("thinkSec", m.thinkSeconds).put("meta", m.meta).put("sources", srcArr))
            }
            val payload = JSONObject().put("title", chat.title).put("messages", msgsArr)
            val req = Request.Builder().url("$clean/api/chats/${chat.id}/messages").header("Authorization", "Bearer ${authToken.trim()}").put(payload.toString().toRequestBody("application/json".toMediaType())).build()
            client.newCall(req).execute().use { if (!it.isSuccessful) error("HTTP ${it.code}") }
        }
    }

    suspend fun renameCloudChat(baseUrl: String, authToken: String, chatId: String, title: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (authToken.isBlank()) return@runCatching
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/chats/$chatId").header("Authorization", "Bearer ${authToken.trim()}").patch(JSONObject().put("title", title).toString().toRequestBody("application/json".toMediaType())).build()
            client.newCall(req).execute().use { }
        }
    }

    suspend fun deleteCloudChat(baseUrl: String, authToken: String, chatId: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (authToken.isBlank()) return@runCatching
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder().url("$clean/api/chats/$chatId").header("Authorization", "Bearer ${authToken.trim()}").delete().build()
            client.newCall(req).execute().use { }
        }
    }

    suspend fun wakeGpu(baseUrl: String, authToken: String = ""): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val builder = Request.Builder().url("$clean/api/wake").post("{}".toRequestBody("application/json".toMediaType()))
            if (authToken.isNotBlank()) builder.header("Authorization", "Bearer ${authToken.trim()}")
            client.newCall(builder.build()).execute().use { if (!it.isSuccessful) error("HTTP ${it.code}") }
        }
    }

    suspend fun shutdownGpu(baseUrl: String, authToken: String = ""): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val builder = Request.Builder().url("$clean/api/shutdown").post("{}".toRequestBody("application/json".toMediaType()))
            if (authToken.isNotBlank()) builder.header("Authorization", "Bearer ${authToken.trim()}")
            client.newCall(builder.build()).execute().use { if (!it.isSuccessful) error("HTTP ${it.code}") }
        }
    }

    suspend fun updateIdleMinutes(baseUrl: String, authToken: String, idleMin: Int): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val payload = JSONObject().put("idle_timeout_min", idleMin).put("idle_timeout_sec", idleMin * 60)
            val builder = Request.Builder().url("$clean/api/config").post(payload.toString().toRequestBody("application/json".toMediaType()))
            if (authToken.isNotBlank()) builder.header("Authorization", "Bearer ${authToken.trim()}")
            client.newCall(builder.build()).execute().use { }
        }
    }

    suspend fun fetchModels(baseUrl: String, authToken: String = ""): Result<List<String>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val builder = Request.Builder().url("$clean/api/tags").get()
            if (authToken.isNotBlank()) builder.header("Authorization", "Bearer ${authToken.trim()}")
            client.newCall(builder.build()).execute().use { resp ->
                if (resp.code == 401) error("AUTH_REQUIRED")
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("models") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val name = arr.getJSONObject(i).optString("name")
                        if (name.isNotBlank()) add(name)
                    }
                }
            }
        }
    }

    // Serialized Main-thread callbacks + empty-stream guard (ZERO silent drops!)
    suspend fun streamChat(
        baseUrl: String,
        authToken: String,
        model: String,
        systemPrompt: String,
        temperature: Float,
        thinkEnabled: Boolean,
        webSearchEnabled: Boolean,
        numCtx: Int,
        history: List<ChatMessage>,
        onCallCreated: (Call) -> Unit,
        onProgress: (phase: String, label: String, detail: String, percent: Int, isColab: Boolean) -> Unit,
        onMemorySaved: (String) -> Unit,
        onSources: (List<WebSource>) -> Unit,
        onDelta: (thinkingDelta: String, contentDelta: String, meta: String?) -> Unit
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val msgs = JSONArray().apply {
                if (systemPrompt.isNotBlank()) put(JSONObject().put("role", "system").put("content", systemPrompt))
                history.filter { it.content.isNotBlank() }.forEach { m -> put(JSONObject().put("role", m.role).put("content", m.content)) }
            }
            val opts = JSONObject().put("temperature", temperature.toDouble())
            if (numCtx > 0) opts.put("num_ctx", numCtx)

            val payload = JSONObject()
                .put("model", model)
                .put("messages", msgs)
                .put("stream", true)
                .put("think", thinkEnabled)
                .put("web_search", webSearchEnabled)
                .put("options", opts)

            val reqBuilder = Request.Builder()
                .url("$clean/api/chat")
                .post(payload.toString().toRequestBody("application/json".toMediaType()))
            if (authToken.isNotBlank()) reqBuilder.header("Authorization", "Bearer ${authToken.trim()}")

            val call = client.newCall(reqBuilder.build())
            onCallCreated(call)

            call.execute().use { resp ->
                if (resp.code == 401) error("AUTH_REQUIRED")
                if (resp.code == 429) {
                    val err = runCatching { JSONObject(resp.body?.string().orEmpty()).optString("error") }.getOrNull()
                    error(err.orEmpty().ifBlank { "Quota mensuel atteint (20h / mois)." })
                }
                if (!resp.isSuccessful) error("Erreur serveur (HTTP ${resp.code})")
                val stream = resp.body?.byteStream() ?: error("Réponse vide du serveur")
                var receivedAny = false
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    var routedPrefix = ""
                    while (true) {
                        val line = reader.readLine() ?: break
                        if (line.isBlank()) continue
                        val json = runCatching { JSONObject(line) }.getOrNull() ?: continue

                        val mem = json.optString("memory_saved", "")
                        if (mem.isNotBlank()) {
                            withContext(Dispatchers.Main) { onMemorySaved(mem) }
                            continue
                        }

                        val webArr = json.optJSONArray("web_sources")
                        if (webArr != null) {
                            val srcs = buildList {
                                for (i in 0 until webArr.length()) {
                                    val s = webArr.getJSONObject(i)
                                    val u = s.optString("url")
                                    if (u.isNotBlank()) add(WebSource(s.optString("title"), u, s.optString("snippet")))
                                }
                            }
                            if (srcs.isNotEmpty()) withContext(Dispatchers.Main) { onSources(srcs) }
                            continue
                        }

                        val wakePhase = json.optString("status_phase", "")
                        if (wakePhase.isNotEmpty()) {
                            val lbl = json.optString("status_label", "Connexion…")
                            val det = json.optString("status_detail", "")
                            val pr = json.optInt("status_progress", 0)
                            val isCol = json.optString("engine") == "colab" || wakePhase in setOf("booting", "installing", "downloading", "prewarming")
                            withContext(Dispatchers.Main) { onProgress(wakePhase, lbl, det, pr, isCol) }
                            continue
                        }

                        val routed = json.optString("routed_model", "")
                        if (routed.isNotEmpty()) {
                            val tier = when (json.optString("route_tier")) {
                                "instant" -> "Instantané"
                                "fast" -> "Rapide"
                                "coder" -> "Code"
                                else -> "Chat"
                            }
                            val ctx = json.optInt("num_ctx", 0)
                            val ctxTxt = if (ctx > 0) " · ${ctx / 1024}K" else ""
                            val pretty = when (routed.lowercase()) {
                                "rapide", "fast" -> "Rapide"
                                "puissant", "chat", "coder" -> "Puissant"
                                else -> routed.substringAfter("/").replace("-abliterated", "", true)
                            }
                            routedPrefix = pretty
                            withContext(Dispatchers.Main) {
                                onProgress("generating", "Réponse ($pretty)…", "IA sans filtre active", 90, true)
                                onDelta("", "", routedPrefix)
                            }
                            continue
                        }

                        val msg = json.optJSONObject("message")
                        val thinking = msg?.optString("thinking").orEmpty()
                        val content = msg?.optString("content").orEmpty()
                        if (thinking.isNotEmpty() || content.isNotEmpty()) receivedAny = true
                        var meta: String? = null
                        if (json.optBoolean("done", false)) {
                            val count = json.optInt("eval_count", 0)
                            val dur = json.optLong("eval_duration", 0L)
                            if (count > 0 && dur > 0L) {
                                val tps = count / (dur / 1_000_000_000.0)
                                val perf = String.format("%.1f tok/s · %d tok", tps, count)
                                meta = if (routedPrefix.isNotEmpty()) "$routedPrefix · $perf" else perf
                            } else if (routedPrefix.isNotEmpty()) {
                                meta = routedPrefix
                            }
                        }
                        if (thinking.isNotEmpty() || content.isNotEmpty() || meta != null) {
                            withContext(Dispatchers.Main) { onDelta(thinking, content, meta) }
                        }
                    }
                }
                if (!receivedAny) error("Le serveur n'a renvoyé aucun texte. Appuyez sur Réessayer.")
            }
        }
    }
}
