package com.colabchat.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

const val DEFAULT_CLOUD_URL = "https://colab-ai.casimir9189.workers.dev"

data class WebSource(
    val title: String,
    val url: String,
    val snippet: String = ""
)

data class ChatMessage(
    val id: String = UUID.randomUUID().toString(),
    val role: String,
    val content: String,
    val thinking: String = "",
    val thinkSeconds: String = "",
    val meta: String = "",
    val sources: List<WebSource> = emptyList()
)

data class ChatSession(
    val id: String = UUID.randomUUID().toString(),
    val title: String = "Nouvelle discussion",
    val updatedAt: Long = System.currentTimeMillis(),
    val messages: List<ChatMessage> = emptyList(),
    val messagesLoaded: Boolean = false
)

data class UserProfile(
    val email: String = "",
    val name: String = "",
    val photoUrl: String = "",
    val role: String = "user",
    val monthlyLimitMin: Int = 1200,
    val usedSeconds: Int = 0
)

data class AppSettings(
    val colabUrl: String = DEFAULT_CLOUD_URL,
    val authToken: String = "",
    val userEmail: String = "",
    val userName: String = "",
    val userRole: String = "user",
    val model: String = "rapide",
    val persona: String = "libre",
    val systemPrompt: String = "Tu es un assistant IA privé, brillant, direct, franc et sans détour. Tu réponds toujours dans la langue de l'utilisateur avec précision, clarté et sans formules moralisatrices ni blabla inutile.",
    val temperature: Float = 0.7f,
    val thinkEnabled: Boolean = false,
    val webSearchEnabled: Boolean = false,
    val autoPrewake: Boolean = false,
    val numCtx: Int = 0,
    val idleMinutes: Int = 5,
    val githubRepo: String = BuildConfig.GITHUB_REPO
)

object PersonaPrompts {
    val items = listOf(
        "libre" to "Libre & Direct (Défaut)",
        "coder" to "Architecte & Code",
        "analyst" to "Analyste & Stratège",
        "writer" to "Rédacteur Pro",
        "custom" to "Personnalisé"
    )

    fun resolve(persona: String, customSystem: String): String = when (persona) {
        "coder", "dev" -> "Tu es un architecte logiciel senior (niveau Staff Engineer). Tu fournis du code complet, propre, performant, sécurisé et immédiatement exécutable."
        "writer" -> "Tu es un rédacteur professionnel francophone au style fluide, percutant et soigné."
        "analyst" -> "Tu es un analyste stratégique rigoureux. Tu structures tes réponses clairement avec faits clés et recommandations actionnables."
        "custom" -> customSystem.ifBlank { AppSettings().systemPrompt }
        else -> AppSettings().systemPrompt
    }
}

class ChatStore(context: Context) {
    private val prefs = context.getSharedPreferences("colab_chat_prefs", Context.MODE_PRIVATE)

    fun loadSettings(): AppSettings {
        val rawUrl = prefs.getString("colab_url_v21", null)
        // Auto-migrate from legacy local LAN URLs directly to the 24/7 Cloud URL
        val migratedUrl = if (rawUrl.isNullOrBlank() || rawUrl.contains("192.168.") || rawUrl.contains("trycloudflare.com")) {
            DEFAULT_CLOUD_URL
        } else rawUrl
        val rawModel = prefs.getString("model_v7", null) ?: run {
            val legacy = prefs.getString("model_v6", null) ?: ""
            if (legacy in setOf("colab-chat", "colab-coder", "puissant")) "puissant" else "rapide"
        }
        return AppSettings(
            colabUrl = migratedUrl,
            authToken = prefs.getString("jwt_token", "") ?: "",
            userEmail = prefs.getString("user_email", "") ?: "",
            userName = prefs.getString("user_name", "") ?: "",
            userRole = prefs.getString("user_role", "user") ?: "user",
            model = if (rawModel == "puissant") "puissant" else "rapide",
            persona = prefs.getString("persona", "libre") ?: "libre",
            systemPrompt = prefs.getString("system_prompt", null) ?: AppSettings().systemPrompt,
            temperature = prefs.getFloat("temperature", 0.7f),
            thinkEnabled = prefs.getBoolean("think_enabled", false),
            webSearchEnabled = prefs.getBoolean("web_search_enabled", false),
            autoPrewake = prefs.getBoolean("auto_prewake", false),
            numCtx = prefs.getInt("num_ctx", 0),
            idleMinutes = prefs.getInt("idle_minutes", 5),
            githubRepo = prefs.getString("github_repo", BuildConfig.GITHUB_REPO)?.ifBlank { BuildConfig.GITHUB_REPO }
                ?: BuildConfig.GITHUB_REPO
        )
    }

    fun saveSettings(s: AppSettings) {
        prefs.edit()
            .putString("colab_url_v21", s.colabUrl)
            .putString("jwt_token", s.authToken)
            .putString("user_email", s.userEmail)
            .putString("user_name", s.userName)
            .putString("user_role", s.userRole)
            .putString("model_v7", s.model)
            .putString("persona", s.persona)
            .putString("system_prompt", s.systemPrompt)
            .putFloat("temperature", s.temperature)
            .putBoolean("think_enabled", s.thinkEnabled)
            .putBoolean("web_search_enabled", s.webSearchEnabled)
            .putBoolean("auto_prewake", s.autoPrewake)
            .putInt("num_ctx", s.numCtx)
            .putInt("idle_minutes", s.idleMinutes)
            .putString("github_repo", s.githubRepo)
            .apply()
    }

    fun loadChats(): List<ChatSession> {
        val raw = prefs.getString("chats_json", null) ?: return emptyList()
        return runCatching {
            val arr = JSONArray(raw)
            buildList {
                for (i in 0 until arr.length()) {
                    val o = arr.getJSONObject(i)
                    val msgsArr = o.optJSONArray("messages") ?: JSONArray()
                    val msgs = buildList {
                        for (j in 0 until msgsArr.length()) {
                            val m = msgsArr.getJSONObject(j)
                            val srcArr = m.optJSONArray("sources") ?: JSONArray()
                            val srcs = buildList {
                                for (k in 0 until srcArr.length()) {
                                    val s = srcArr.getJSONObject(k)
                                    add(WebSource(s.optString("title"), s.optString("url"), s.optString("snippet")))
                                }
                            }
                            add(
                                ChatMessage(
                                    id = m.optString("id", UUID.randomUUID().toString()),
                                    role = m.optString("role", "user"),
                                    content = m.optString("content", ""),
                                    thinking = m.optString("thinking", ""),
                                    thinkSeconds = m.optString("thinkSeconds", ""),
                                    meta = m.optString("meta", ""),
                                    sources = srcs
                                )
                            )
                        }
                    }
                    add(
                        ChatSession(
                            id = o.optString("id", UUID.randomUUID().toString()),
                            title = o.optString("title", "Discussion"),
                            updatedAt = o.optLong("updatedAt", System.currentTimeMillis()),
                            messages = msgs,
                            messagesLoaded = true
                        )
                    )
                }
            }
        }.getOrDefault(emptyList())
    }

    fun saveChats(chats: List<ChatSession>) {
        val arr = JSONArray()
        chats.take(40).forEach { c ->
            val msgsArr = JSONArray()
            c.messages.forEach { m ->
                val srcArr = JSONArray()
                m.sources.forEach { s ->
                    srcArr.put(JSONObject().put("title", s.title).put("url", s.url).put("snippet", s.snippet))
                }
                msgsArr.put(
                    JSONObject()
                        .put("id", m.id)
                        .put("role", m.role)
                        .put("content", m.content)
                        .put("thinking", m.thinking)
                        .put("thinkSeconds", m.thinkSeconds)
                        .put("meta", m.meta)
                        .put("sources", srcArr)
                )
            }
            arr.put(
                JSONObject()
                    .put("id", c.id)
                    .put("title", c.title)
                    .put("updatedAt", c.updatedAt)
                    .put("messages", msgsArr)
            )
        }
        prefs.edit().putString("chats_json", arr.toString()).apply()
    }
}
