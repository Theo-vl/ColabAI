package com.colabchat.app

import kotlinx.coroutines.Dispatchers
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
    val phaseLabel: String = "En veille",
    val detail: String = "",
    val progress: Int = 0,
    val latencyMs: Int = 0,
    val instantReady: Boolean = false,
    val gpuName: String = "Arrêté",
    val vramUsedMb: Int = 0,
    val vramTotalMb: Int = 0,
    val initialCu: Double = 200.0,
    val remainingCu: Double = 0.0,
    val hoursLeft: Double = 0.0,
    val idleTimeoutSec: Int = 300,
    val idleRemainingSec: Int = -1,
    val maxCtxChat: Int = 65536,
    val isAdmin: Boolean = false,
    val user: UserProfile? = null
)

data class AuthResult(
    val token: String,
    val user: UserProfile
)

object OllamaClient {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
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
                val gName = q.optString("gpu_name", "Arrêté")
                val ph = o.optString("phase", "sleeping")
                val phLabel = o.optString("phase_label", "").ifBlank { if (ph == "ready") "Serveur prêt" else "En veille" }
                val det = o.optString("detail", "").ifBlank { "$gName · $latency ms" }
                ServerStatus(
                    phase = ph,
                    phaseLabel = phLabel,
                    detail = det,
                    progress = o.optInt("progress", if (ph == "ready") 100 else 0),
                    latencyMs = o.optInt("latency_ms", latency),
                    instantReady = o.optBoolean("instant_ready", false),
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

    suspend fun fetchCloudChats(baseUrl: String, authToken: String): Result<List<ChatSession>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/chats")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("chats") ?: JSONArray()
                buildList {
                    for (i in 0 until arr.length()) {
                        val c = arr.getJSONObject(i)
                        add(
                            ChatSession(
                                id = c.optString("id"),
                                title = c.optString("title", "Discussion"),
                                updatedAt = c.optLong("updated_at", System.currentTimeMillis()),
                                messages = emptyList(),
                                messagesLoaded = false
                            )
                        )
                    }
                }
            }
        }
    }

    suspend fun fetchCloudMessages(baseUrl: String, authToken: String, chatId: String): Result<List<ChatMessage>> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/chats/$chatId/messages")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .get()
                .build()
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
                        add(
                            ChatMessage(
                                id = m.optString("id"),
                                role = m.optString("role", "user"),
                                content = m.optString("content", ""),
                                thinking = m.optString("thinking", ""),
                                thinkSeconds = m.optString("thinkSec", ""),
                                meta = m.optString("meta", ""),
                                sources = srcs
                            )
                        )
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
                msgsArr.put(
                    JSONObject()
                        .put("id", m.id)
                        .put("role", m.role)
                        .put("content", m.content)
                        .put("thinking", m.thinking)
                        .put("thinkSec", m.thinkSeconds)
                        .put("meta", m.meta)
                        .put("sources", srcArr)
                )
            }
            val payload = JSONObject().put("title", chat.title).put("messages", msgsArr)
            val req = Request.Builder()
                .url("$clean/api/chats/${chat.id}/messages")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .put(payload.toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
            }
        }
    }

    suspend fun renameCloudChat(baseUrl: String, authToken: String, chatId: String, title: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (authToken.isBlank()) return@runCatching
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/chats/$chatId")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .patch(JSONObject().put("title", title).toString().toRequestBody("application/json".toMediaType()))
                .build()
            client.newCall(req).execute().use { }
        }
    }

    suspend fun deleteCloudChat(baseUrl: String, authToken: String, chatId: String): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            if (authToken.isBlank()) return@runCatching
            val clean = baseUrl.trim().trimEnd('/')
            val req = Request.Builder()
                .url("$clean/api/chats/$chatId")
                .header("Authorization", "Bearer ${authToken.trim()}")
                .delete()
                .build()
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
        onProgress: (phase: String, label: String, percent: Int) -> Unit,
        onSources: (List<WebSource>) -> Unit,
        onDelta: (thinkingDelta: String, contentDelta: String, meta: String?) -> Unit
    ): Result<Unit> = withContext(Dispatchers.IO) {
        runCatching {
            val clean = baseUrl.trim().trimEnd('/')
            val msgs = JSONArray().apply {
                if (systemPrompt.isNotBlank()) put(JSONObject().put("role", "system").put("content", systemPrompt))
                history.forEach { m -> put(JSONObject().put("role", m.role).put("content", m.content)) }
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
                if (resp.code == 401) error("Session expirée — reconnectez-vous.")
                if (resp.code == 429) {
                    val err = runCatching { JSONObject(resp.body?.string().orEmpty()).optString("error") }.getOrNull()
                    error(err.orEmpty().ifBlank { "Quota mensuel atteint (20h / mois)." })
                }
                if (!resp.isSuccessful) error("HTTP ${resp.code}")
                val stream = resp.body?.byteStream() ?: error("Réponse vide")
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { reader ->
                    var routedPrefix = ""
                    while (true) {
                        val line = reader.readLine() ?: break
                        if (line.isBlank()) continue
                        val json = JSONObject(line)

                        val webArr = json.optJSONArray("web_sources")
                        if (webArr != null) {
                            val srcs = buildList {
                                for (i in 0 until webArr.length()) {
                                    val s = webArr.getJSONObject(i)
                                    val u = s.optString("url")
                                    if (u.isNotBlank()) add(WebSource(s.optString("title"), u, s.optString("snippet")))
                                }
                            }
                            if (srcs.isNotEmpty()) onSources(srcs)
                            continue
                        }

                        val wakePhase = json.optString("status_phase", "")
                        if (wakePhase.isNotEmpty()) {
                            val lbl = json.optString("status_label", "Réveil…")
                            val pr = json.optInt("status_progress", 0)
                            onProgress(wakePhase, lbl, pr)
                            onDelta("", "", "$lbl ($pr%)")
                            continue
                        }

                        val routed = json.optString("routed_model", "")
                        if (routed.isNotEmpty()) {
                            onProgress("ready", "", 100)
                            val tier = when (json.optString("route_tier")) {
                                "instant" -> "Instantané"
                                "fast" -> "Rapide"
                                "coder" -> "Code"
                                else -> "Chat"
                            }
                            val ctx = json.optInt("num_ctx", 0)
                            val ctxTxt = if (ctx > 0) " · ${ctx / 1024}K" else ""
                            val pretty = when (routed) {
                                "instant-qwen", "instant" -> "Qwen 3.8 27B"
                                "instant-gpt" -> "GPT-OSS 120B"
                                "instant-glm" -> "GLM-4.7 Flash"
                                "instant-gemma" -> "Gemma 4 26B"
                                "instant-coder" -> "Qwen Coder 32B"
                                else -> routed.substringAfter("/").replace("-abliterated", "", true)
                            }
                            routedPrefix = "$tier · $pretty$ctxTxt"
                            onDelta("", "", routedPrefix)
                            continue
                        }

                        val msg = json.optJSONObject("message")
                        val thinking = msg?.optString("thinking").orEmpty()
                        val content = msg?.optString("content").orEmpty()
                        var meta: String? = null
                        if (json.optBoolean("done", false)) {
                            val count = json.optInt("eval_count", 0)
                            val dur = json.optLong("eval_duration", 0L)
                            if (count > 0 && dur > 0L) {
                                val tps = count / (dur / 1_000_000_000.0)
                                val perf = String.format("%.1f tok/s · %d tok", tps, count)
                                meta = if (routedPrefix.isNotEmpty()) "$routedPrefix · $perf" else perf
                            }
                        }
                        if (thinking.isNotEmpty() || content.isNotEmpty() || meta != null) {
                            onDelta(thinking, content, meta)
                        }
                    }
                }
            }
        }
    }
}
