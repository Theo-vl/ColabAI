package com.colabchat.app

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.automirrored.filled.Logout
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import okhttp3.Call
import java.util.Calendar
import java.util.Locale

private val BgMain = Color(0xFF212121)
private val BgSidebar = Color(0xFF171717)
private val BgSheet = Color(0xFF242424)
private val BgSurface = Color(0xFF2F2F2F)
private val BgCode = Color(0xFF0D0D0D)
private val BgCodeHeader = Color(0xFF1B1B1B)
private val BorderSubtle = Color(0x16FFFFFF)
private val BorderStrong = Color(0x28FFFFFF)
private val TextMain = Color(0xFFECECEC)
private val TextSecondary = Color(0xFFB4B4B4)
private val TextMuted = Color(0xFF8E8E8E)
private val OnlineGreen = Color(0xFF10A37F)
private val OfflineRed = Color(0xFFEF4444)
private val PendingAmber = Color(0xFFD97706)

data class DeepLinkAuth(
    val token: String,
    val email: String,
    val name: String,
    val role: String
)

class MainActivity : ComponentActivity() {
    private val deepLinkAuthState = mutableStateOf<DeepLinkAuth?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        handleAuthIntent(intent)
        enableEdgeToEdge()
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    background = BgMain,
                    surface = BgSheet,
                    primary = Color.White,
                    onPrimary = BgSidebar,
                    onBackground = TextMain,
                    onSurface = TextMain
                )
            ) {
                ColabChatApp(
                    incomingAuth = deepLinkAuthState.value,
                    onAuthConsumed = { deepLinkAuthState.value = null }
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleAuthIntent(intent)
    }

    private fun handleAuthIntent(intent: Intent?) {
        val uri = intent?.data ?: return
        if (uri.scheme == "colabai" && uri.host == "auth") {
            val tok = uri.getQueryParameter("token").orEmpty()
            if (tok.isNotBlank()) {
                deepLinkAuthState.value = DeepLinkAuth(
                    token = tok,
                    email = uri.getQueryParameter("email").orEmpty(),
                    name = uri.getQueryParameter("name").orEmpty(),
                    role = uri.getQueryParameter("role").orEmpty().ifBlank { "user" }
                )
            }
        }
    }
}

private fun formatModelShort(name: String): String {
    if (name == "auto" || name.isBlank()) return "Auto · Hybride"
    if (name == "instant" || name == "instant-qwen") return "Turbo · Qwen 3.8 27B"
    if (name == "instant-gpt") return "Turbo · GPT-OSS 120B"
    if (name == "instant-glm") return "Turbo · GLM-4.7 Flash"
    if (name == "instant-gemma") return "Turbo · Gemma 4 26B"
    if (name == "instant-coder") return "Turbo · Qwen Coder 32B"
    if (name == "colab-auto") return "Colab Libre · Sans Filtre"
    if (name == "colab-fast" || name == "fast") return "Colab Libre · 8B-v2"
    if (name == "colab-chat" || name == "chat") return "Colab Libre · 30B-A3B"
    if (name == "colab-coder" || name == "coder" || name == "heavy") return "Colab Libre · Coder 30B"
    val clean = name.substringAfter("/")
    return clean.replace("-abliterated", "", ignoreCase = true)
        .replace(":", " ")
        .replaceFirstChar { it.uppercase() }
}

private fun formatModelDesc(name: String): String = when (name) {
    "colab-auto" -> "GPU Colab Pro · 100 % open-weight sans filtre · réveil auto"
    "colab-fast", "fast" -> "GPU Colab Pro · Qwen 3 8B-v2 Abliterated · ultra rapide"
    "colab-chat", "chat" -> "GPU Colab Pro · Qwen 3 MoE 30B-A3B Abliterated · 70+ tok/s"
    "colab-coder", "coder", "heavy" -> "GPU Colab Pro · Qwen 3 Coder 30B Abliterated · 64K ctx"
    "instant-glm" -> "Cloud Turbo · GLM-4.7 Flash · < 0.5 s · 0 CU · 128K ctx"
    "instant", "instant-qwen" -> "Cloud Turbo · Qwen 3.8 27B · Raisonnement · 128K ctx"
    "instant-gpt" -> "Cloud Turbo · GPT-OSS 120B · Raisonnement · 128K ctx"
    "instant-gemma" -> "Cloud Turbo · Gemma 4 26B Vision · 128K ctx"
    "instant-coder" -> "Cloud Turbo · Qwen Coder 32B · Spécialiste Code"
    "auto" -> "Hybride · Colab Libre si actif, sinon Turbo (< 0.5 s)"
    else -> name
}

private fun formatUsageHours(sec: Int): String {
    val totalMin = sec / 60
    val h = totalMin / 60
    val m = totalMin % 60
    return if (h > 0) "${h}h ${String.format("%02d", m)}m" else "${m}m"
}

private fun dateBucket(ts: Long): String {
    val cal = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY, 0)
        set(Calendar.MINUTE, 0)
        set(Calendar.SECOND, 0)
        set(Calendar.MILLISECOND, 0)
    }
    val startToday = cal.timeInMillis
    val diffDays = (startToday - ts) / 86_400_000L
    return when {
        ts >= startToday -> "Aujourd'hui"
        diffDays <= 1 -> "Hier"
        diffDays <= 7 -> "7 derniers jours"
        else -> "Plus ancien"
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun ColabChatApp(
    incomingAuth: DeepLinkAuth? = null,
    onAuthConsumed: () -> Unit = {}
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val store = remember { ChatStore(context) }
    val scope = rememberCoroutineScope()
    val drawerState = rememberDrawerState(DrawerValue.Closed)

    var settings by remember { mutableStateOf(store.loadSettings()) }
    var chats by remember { mutableStateOf(store.loadChats().ifEmpty { listOf(ChatSession(messagesLoaded = true)) }) }
    var currentChatId by remember { mutableStateOf(chats.first().id) }
    var availableModels by remember {
        mutableStateOf(
            listOf("colab-auto", "colab-fast", "colab-chat", "colab-coder", "instant-glm", "instant-qwen", "instant-gpt", "instant-gemma", "instant-coder", "auto")
        )
    }
    var speakingMsgId by remember { mutableStateOf<String?>(null) }
    var ttsEngine by remember { mutableStateOf<TextToSpeech?>(null) }
    DisposableEffect(context) {
        var engine: TextToSpeech? = null
        engine = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                engine?.language = Locale.FRENCH
                ttsEngine = engine
            }
        }
        onDispose {
            engine?.stop()
            engine?.shutdown()
        }
    }
    var isConnected by remember { mutableStateOf<Boolean?>(null) }
    var serverStatus by remember { mutableStateOf<ServerStatus?>(null) }
    var statusErrorDetail by remember { mutableStateOf("Connexion au serveur cloud…") }
    var localIdleSec by remember { mutableStateOf<Int?>(null) }
    var needsLogin by remember { mutableStateOf(settings.authToken.isBlank()) }
    var isSyncingChats by remember { mutableStateOf(false) }

    // Visual top loading bar & animated waiting stage state
    var liveWakePercent by remember { mutableIntStateOf(0) }
    var liveWaitPhase by remember { mutableStateOf("connecting") }
    var liveWaitLabel by remember { mutableStateOf("Connexion au cloud…") }
    var liveWaitDetail by remember { mutableStateOf("") }
    var liveWaitIsColab by remember { mutableStateOf(false) }
    var liveWaitStartMs by remember { mutableLongStateOf(0L) }

    // Memory & Agentic Projects mode
    var memories by remember { mutableStateOf<List<MemoryItem>>(emptyList()) }
    var showMemorySheet by remember { mutableStateOf(false) }
    var showProjectsMode by remember { mutableStateOf(false) }

    // OTA GitHub Auto-Update state
    var pendingUpdate by remember { mutableStateOf<ReleaseUpdate?>(null) }
    var isDownloadingUpdate by remember { mutableStateOf(false) }
    var downloadPercent by remember { mutableIntStateOf(0) }
    var downloadLabel by remember { mutableStateOf("") }
    var updateCheckStatus by remember { mutableStateOf<String?>(null) }

    var drawerSearch by remember { mutableStateOf("") }
    var showModelSheet by remember { mutableStateOf(false) }
    var showSettingsSheet by remember { mutableStateOf(false) }
    var showShutdownConfirm by remember { mutableStateOf(false) }
    var renameTarget by remember { mutableStateOf<ChatSession?>(null) }
    var editMsgTarget by remember { mutableStateOf<Pair<Int, ChatMessage>?>(null) }

    var inputText by remember { mutableStateOf("") }
    var attachedFile by remember { mutableStateOf<Pair<String, String>?>(null) }
    var isStreaming by remember { mutableStateOf(false) }
    var streamingMsgId by remember { mutableStateOf<String?>(null) }
    var activeThinkStartMs by remember { mutableStateOf<Long?>(null) }
    var liveThinkSec by remember { mutableStateOf("0.0") }
    var activeCall by remember { mutableStateOf<Call?>(null) }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) {
            runCatching {
                var name = "fichier.txt"
                context.contentResolver.query(uri, null, null, null, null)?.use { c ->
                    val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (c.moveToFirst() && idx >= 0) name = c.getString(idx)
                }
                val content = context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
                attachedFile = name to content.take(80000)
            }.onFailure {
                Toast.makeText(context, "Impossible de lire ce fichier", Toast.LENGTH_SHORT).show()
            }
        }
    }

    val voiceLauncher = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        if (res.resultCode == Activity.RESULT_OK) {
            val matches = res.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)
            val spoken = matches?.firstOrNull().orEmpty()
            if (spoken.isNotBlank()) inputText = if (inputText.isBlank()) spoken else "$inputText $spoken"
        }
    }

    val currentChat = chats.find { it.id == currentChatId } ?: chats.first()
    val listState = rememberLazyListState()

    val showJumpToBottom by remember {
        derivedStateOf {
            val total = listState.layoutInfo.totalItemsCount
            val lastVis = listState.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            total > 0 && lastVis < total - 1
        }
    }

    fun checkForUpdates(repo: String = settings.githubRepo, silent: Boolean = true) {
        scope.launch {
            if (!silent) updateCheckStatus = "Vérification GitHub…"
            AppUpdater.checkLatestRelease(repo).onSuccess { rel ->
                if (rel != null) {
                    pendingUpdate = rel
                    updateCheckStatus = "Mise à jour ${rel.versionTag} disponible !"
                } else if (!silent) {
                    updateCheckStatus = "Vous avez la dernière version (v${BuildConfig.VERSION_NAME})."
                }
            }.onFailure { err ->
                if (!silent) updateCheckStatus = "Erreur vérification : ${err.message}"
            }
        }
    }

    fun loadCloudMessagesFor(chatId: String, s: AppSettings = settings) {
        if (s.authToken.isBlank()) return
        scope.launch {
            isSyncingChats = true
            OllamaClient.fetchCloudMessages(s.colabUrl, s.authToken, chatId).onSuccess { msgs ->
                chats = chats.map { c ->
                    if (c.id == chatId) c.copy(messages = msgs, messagesLoaded = true) else c
                }
                store.saveChats(chats)
            }
            isSyncingChats = false
        }
    }

    fun loadMemories(s: AppSettings = settings) {
        if (s.authToken.isBlank()) return
        scope.launch {
            OllamaClient.fetchMemories(s.colabUrl, s.authToken).onSuccess { memories = it }
        }
    }

    fun loadCloudChats(s: AppSettings = settings) {
        if (s.authToken.isBlank() || isStreaming) return
        scope.launch {
            isSyncingChats = true
            OllamaClient.fetchCloudChats(s.colabUrl, s.authToken).onSuccess { remote ->
                if (!isStreaming) {
                    if (remote.isNotEmpty()) {
                        val activeLocal = chats.find { it.id == currentChatId && it.messages.isNotEmpty() }
                        if (activeLocal != null && remote.none { it.id == activeLocal.id }) {
                            chats = listOf(activeLocal) + remote
                        } else {
                            chats = remote
                            if (remote.none { it.id == currentChatId }) currentChatId = remote.first().id
                            loadCloudMessagesFor(currentChatId, s)
                        }
                    } else if (chats.isEmpty()) {
                        val fresh = ChatSession(messagesLoaded = true)
                        chats = listOf(fresh)
                        currentChatId = fresh.id
                    }
                }
            }
            isSyncingChats = false
        }
    }

    fun refreshStatus(s: AppSettings = settings) {
        if (s.authToken.isBlank()) {
            needsLogin = true
            return
        }
        scope.launch {
            OllamaClient.fetchStatus(s.colabUrl, s.authToken).onSuccess { st ->
                serverStatus = st
                localIdleSec = st.idleRemainingSec
                isConnected = st.phase == "ready" || st.phase == "sleeping" || st.phase in setOf("booting", "installing", "starting_ollama", "downloading", "prewarming", "connecting")
                statusErrorDetail = st.detail
                needsLogin = false
                st.user?.let { u ->
                    if (u.email.isNotBlank() && (u.email != s.userEmail || u.name != s.userName || u.role != s.userRole)) {
                        val upd = s.copy(userEmail = u.email, userName = u.name, userRole = u.role)
                        settings = upd
                        store.saveSettings(upd)
                    }
                }
            }.onFailure { err ->
                if (err.message == "AUTH_REQUIRED") {
                    needsLogin = true
                    isConnected = null
                } else {
                    serverStatus = null
                    localIdleSec = null
                    isConnected = false
                    statusErrorDetail = "Réseau indisponible. Vérifiez votre connexion Internet."
                }
            }
        }
    }

    fun refreshConnection(s: AppSettings = settings) {
        if (s.authToken.isBlank()) {
            needsLogin = true
            return
        }
        scope.launch {
            isConnected = null
            OllamaClient.fetchModels(s.colabUrl, s.authToken).onSuccess { models ->
                if (models.isNotEmpty()) availableModels = models
                refreshStatus(s)
                loadCloudChats(s)
                loadMemories(s)
            }.onFailure { err ->
                if (err.message == "AUTH_REQUIRED") needsLogin = true
                else refreshStatus(s)
            }
        }
    }

    // Consume Google Sign-In deep link (colabai://auth?token=...)
    LaunchedEffect(incomingAuth) {
        val auth = incomingAuth ?: return@LaunchedEffect
        val updated = settings.copy(
            authToken = auth.token,
            userEmail = auth.email,
            userName = auth.name,
            userRole = auth.role
        )
        settings = updated
        store.saveSettings(updated)
        needsLogin = false
        onAuthConsumed()
        Toast.makeText(context, "Connecté : ${auth.name.ifBlank { auth.email }}", Toast.LENGTH_SHORT).show()
        refreshConnection(updated)
    }

    LaunchedEffect(settings.githubRepo) { checkForUpdates(settings.githubRepo, silent = true) }
    LaunchedEffect(Unit) { if (!needsLogin) refreshConnection() }

    LaunchedEffect(activeThinkStartMs) {
        val start = activeThinkStartMs ?: return@LaunchedEffect
        while (activeThinkStartMs == start) {
            liveThinkSec = String.format("%.1f", (System.currentTimeMillis() - start) / 1000.0)
            delay(120)
        }
    }

    LaunchedEffect(serverStatus, isStreaming) {
        while (serverStatus != null && !isStreaming) {
            delay(1000)
            val cur = localIdleSec
            if (cur != null && cur > 0) localIdleSec = cur - 1
        }
    }

    LaunchedEffect(settings.colabUrl, needsLogin) {
        while (!needsLogin) {
            delay(8000)
            if (!isStreaming) refreshStatus(settings)
        }
    }

    LaunchedEffect(currentChat.messages.size, currentChat.messages.lastOrNull()?.content?.length) {
        if (currentChat.messages.isNotEmpty() && !showJumpToBottom) {
            listState.scrollToItem(currentChat.messages.lastIndex)
        }
    }

    fun updateChatMessages(targetChatId: String, transform: (List<ChatMessage>) -> List<ChatMessage>, newTitle: String? = null) {
        chats = chats.map { c ->
            if (c.id == targetChatId) {
                c.copy(
                    title = newTitle ?: c.title,
                    updatedAt = System.currentTimeMillis(),
                    messages = transform(c.messages),
                    messagesLoaded = true
                )
            } else c
        }
        store.saveChats(chats)
    }

    fun runStream(targetChatId: String, historyForApi: List<ChatMessage>, aiMsgId: String, overrideModel: String? = null) {
        val effModel = overrideModel ?: settings.model
        isStreaming = true
        streamingMsgId = aiMsgId
        activeThinkStartMs = null
        liveWakePercent = -1
        liveWaitPhase = "connecting"
        liveWaitLabel = if (effModel.startsWith("colab-")) "Connexion Colab Libre…" else "Connexion Turbo…"
        liveWaitDetail = formatModelShort(effModel)
        liveWaitIsColab = effModel.startsWith("colab-")
        liveWaitStartMs = System.currentTimeMillis()
        val reqStart = System.currentTimeMillis()
        var thinkEnded = false

        scope.launch {
            val result = OllamaClient.streamChat(
                baseUrl = settings.colabUrl,
                authToken = settings.authToken,
                model = effModel,
                systemPrompt = PersonaPrompts.resolve(settings.persona, settings.systemPrompt),
                temperature = settings.temperature,
                thinkEnabled = settings.thinkEnabled,
                webSearchEnabled = settings.webSearchEnabled,
                numCtx = settings.numCtx,
                history = historyForApi,
                onCallCreated = { activeCall = it },
                onProgress = { phase, lbl, det, pct, isCol ->
                    liveWaitPhase = phase
                    liveWaitLabel = lbl
                    liveWaitDetail = det
                    liveWaitIsColab = isCol
                    liveWakePercent = if (pct in 1..99) pct else -1
                },
                onMemorySaved = { fact ->
                    Toast.makeText(context, "Mémoire enregistrée : $fact", Toast.LENGTH_SHORT).show()
                    loadMemories(settings)
                },
                onSources = { srcs ->
                    updateChatMessages(targetChatId, { msgs -> msgs.map { m -> if (m.id == aiMsgId) m.copy(sources = srcs) else m } })
                },
                onDelta = { thinkDelta, contentDelta, meta ->
                    if (thinkDelta.isNotEmpty() || contentDelta.isNotEmpty()) liveWakePercent = 0
                    var finishedThinkSec: String? = null
                    if (thinkDelta.isNotEmpty() && activeThinkStartMs == null && !thinkEnded) {
                        activeThinkStartMs = System.currentTimeMillis()
                    }
                    if (contentDelta.isNotEmpty() && activeThinkStartMs != null && !thinkEnded) {
                        thinkEnded = true
                        finishedThinkSec = String.format("%.1f", (System.currentTimeMillis() - activeThinkStartMs!!) / 1000.0)
                        activeThinkStartMs = null
                    }
                    val fullMeta = meta?.let {
                        val totalSec = String.format("%.1f s", (System.currentTimeMillis() - reqStart) / 1000.0)
                        "$it · $totalSec"
                    }
                    updateChatMessages(targetChatId, { msgs ->
                        msgs.map { m ->
                            if (m.id == aiMsgId) {
                                m.copy(
                                    thinking = m.thinking + thinkDelta,
                                    content = m.content + contentDelta,
                                    thinkSeconds = finishedThinkSec ?: m.thinkSeconds,
                                    meta = fullMeta ?: m.meta
                                )
                            } else m
                        }
                    })
                }
            )
            if (activeThinkStartMs != null) {
                val sec = String.format("%.1f", (System.currentTimeMillis() - activeThinkStartMs!!) / 1000.0)
                activeThinkStartMs = null
                updateChatMessages(targetChatId, { msgs ->
                    msgs.map { m -> if (m.id == aiMsgId && m.thinkSeconds.isBlank()) m.copy(thinkSeconds = sec) else m }
                })
            }
            result.onFailure { err ->
                if (err.message == "AUTH_REQUIRED") {
                    needsLogin = true
                    Toast.makeText(context, "Session expirée — reconnectez-vous.", Toast.LENGTH_LONG).show()
                } else if (err.message?.contains("Canceled", ignoreCase = true) != true) {
                    updateChatMessages(targetChatId, { msgs ->
                        msgs.map { m ->
                            if (m.id == aiMsgId && m.content.isBlank()) {
                                m.copy(content = "Erreur : ${err.message}")
                            } else m
                        }
                    })
                }
            }
            isStreaming = false
            streamingMsgId = null
            activeCall = null
            liveWakePercent = 0
            val latestChat = chats.find { it.id == targetChatId }
            if (latestChat != null) {
                OllamaClient.syncChatToCloud(settings.colabUrl, settings.authToken, latestChat)
            }
            refreshStatus(settings)
        }
    }

    fun sendPrompt(overrideText: String? = null, forceWeb: Boolean = false) {
        if (isStreaming) {
            activeCall?.cancel()
            isStreaming = false
            activeThinkStartMs = null
            liveWakePercent = 0
            return
        }
        if (forceWeb && !settings.webSearchEnabled) {
            settings = settings.copy(webSearchEnabled = true)
            store.saveSettings(settings)
        }
        val baseText = (overrideText ?: inputText).trim()
        val file = attachedFile
        if (baseText.isEmpty() && file == null) return

        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        val text = if (file != null) {
            attachedFile = null
            (baseText.ifBlank { "Analyse ce fichier." }) + "\n\n--- Fichier joint : ${file.first} ---\n```\n${file.second}\n```"
        } else baseText

        if (overrideText == null) inputText = ""
        val targetChatId = currentChat.id
        val isFirst = currentChat.messages.isEmpty()
        val title = if (isFirst) text.take(36) + if (text.length > 36) "…" else "" else null

        val userMsg = ChatMessage(role = "user", content = text)
        val aiMsg = ChatMessage(role = "assistant", content = "")
        val historyForApi = currentChat.messages + userMsg

        updateChatMessages(targetChatId, { it + userMsg + aiMsg }, title)
        scope.launch {
            chats.find { it.id == targetChatId }?.let { OllamaClient.syncChatToCloud(settings.colabUrl, settings.authToken, it) }
            listState.animateScrollToItem(historyForApi.size)
        }
        runStream(targetChatId, historyForApi, aiMsg.id)
    }

    fun regenerateAt(index: Int, overrideModel: String? = null) {
        if (isStreaming) return
        val targetChatId = currentChat.id
        val historyForApi = currentChat.messages.take(index)
        val aiMsg = ChatMessage(role = "assistant", content = "")
        updateChatMessages(targetChatId, { historyForApi + aiMsg })
        runStream(targetChatId, historyForApi, aiMsg.id, overrideModel)
    }

    // Native Dark Login Screen (Google Sign-In + Email/Password)
    if (needsLogin) {
        CloudLoginScreen(
            baseUrl = settings.colabUrl,
            onGoogleClick = {
                val url = "${settings.colabUrl.trimEnd('/')}/mobile-login"
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
            },
            onEmailAuthSuccess = { res ->
                val updated = settings.copy(
                    authToken = res.token,
                    userEmail = res.user.email,
                    userName = res.user.name,
                    userRole = res.user.role
                )
                settings = updated
                store.saveSettings(updated)
                needsLogin = false
                refreshConnection(updated)
            }
        )
    } else {
        ModalNavigationDrawer(
            drawerState = drawerState,
            drawerContent = {
                ModalDrawerSheet(drawerContainerColor = BgSidebar, modifier = Modifier.width(300.dp)) {
                    Column(modifier = Modifier.fillMaxHeight().padding(horizontal = 12.dp, vertical = 12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(Color(0xFF242424)).padding(horizontal = 12.dp, vertical = 2.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Icon(Icons.Default.Search, contentDescription = null, tint = TextMuted, modifier = Modifier.size(18.dp))
                            TextField(
                                value = drawerSearch,
                                onValueChange = { drawerSearch = it },
                                placeholder = { Text("Rechercher", color = TextMuted, fontSize = 14.sp) },
                                singleLine = true,
                                colors = TextFieldDefaults.colors(
                                    focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent,
                                    focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
                                    focusedTextColor = TextMain, unfocusedTextColor = TextMain
                                ),
                                modifier = Modifier.weight(1f)
                            )
                            if (drawerSearch.isNotEmpty()) {
                                Icon(Icons.Default.Close, contentDescription = "Effacer", tint = TextMuted, modifier = Modifier.size(16.dp).clickable { drawerSearch = "" })
                            }
                        }

                        Spacer(Modifier.height(10.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable {
                                if (isStreaming) activeCall?.cancel()
                                showProjectsMode = false
                                val fresh = ChatSession(messagesLoaded = true)
                                chats = listOf(fresh) + chats
                                currentChatId = fresh.id
                                store.saveChats(chats)
                                scope.launch { drawerState.close() }
                            }.padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(Icons.Default.Edit, contentDescription = null, tint = TextMain, modifier = Modifier.size(18.dp))
                            Text("Nouveau chat", color = TextMain, fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable {
                                showProjectsMode = true
                                scope.launch { drawerState.close() }
                            }.padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(Icons.Default.Code, contentDescription = null, tint = OnlineGreen, modifier = Modifier.size(18.dp))
                            Text("Projets · Agent IA", color = TextMain, fontSize = 14.5.sp, fontWeight = FontWeight.Medium)
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).clickable {
                                loadMemories(settings)
                                showMemorySheet = true
                                scope.launch { drawerState.close() }
                            }.padding(horizontal = 10.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Icon(Icons.Default.Psychology, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(18.dp))
                                Text("Mémoire persistante", color = TextSecondary, fontSize = 14.sp)
                            }
                            if (memories.isNotEmpty()) {
                                Text("${memories.size}", color = OnlineGreen, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }

                        Spacer(Modifier.height(6.dp))

                        val filtered = remember(chats, drawerSearch) {
                            val q = drawerSearch.trim().lowercase()
                            if (q.isEmpty()) chats
                            else chats.filter { c -> c.title.lowercase().contains(q) || c.messages.any { it.content.lowercase().contains(q) } }
                        }
                        val grouped = remember(filtered) {
                            listOf("Aujourd'hui", "Hier", "7 derniers jours", "Plus ancien").mapNotNull { g ->
                                val items = filtered.filter { dateBucket(it.updatedAt) == g }
                                if (items.isEmpty()) null else g to items
                            }
                        }

                        LazyColumn(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            grouped.forEach { (bucket, groupChats) ->
                                item(key = "hdr_$bucket") {
                                    Text(bucket, color = TextMuted, fontSize = 11.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.padding(start = 10.dp, top = 12.dp, bottom = 4.dp))
                                }
                                itemsIndexed(groupChats, key = { _, c -> c.id }) { _, c ->
                                    val selected = c.id == currentChat.id
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .clip(RoundedCornerShape(9.dp))
                                            .background(if (selected) BgSurface else Color.Transparent)
                                            .clickable {
                                                if (isStreaming) activeCall?.cancel()
                                                currentChatId = c.id
                                                if (!c.messagesLoaded) loadCloudMessagesFor(c.id)
                                                scope.launch { drawerState.close() }
                                            }
                                            .padding(start = 10.dp, end = 4.dp, top = 9.dp, bottom = 9.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(c.title, color = if (selected) TextMain else TextSecondary, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                        IconButton(onClick = { renameTarget = c }, modifier = Modifier.size(26.dp)) {
                                            Icon(Icons.Default.Edit, contentDescription = "Renommer", tint = TextMuted, modifier = Modifier.size(14.dp))
                                        }
                                        IconButton(
                                            onClick = {
                                                scope.launch { OllamaClient.deleteCloudChat(settings.colabUrl, settings.authToken, c.id) }
                                                val remaining = chats.filterNot { it.id == c.id }
                                                chats = remaining.ifEmpty { listOf(ChatSession(messagesLoaded = true)) }
                                                if (currentChatId == c.id) currentChatId = chats.first().id
                                                store.saveChats(chats)
                                            },
                                            modifier = Modifier.size(26.dp)
                                        ) {
                                            Icon(Icons.Default.DeleteOutline, contentDescription = "Supprimer", tint = TextMuted, modifier = Modifier.size(15.dp))
                                        }
                                    }
                                }
                            }
                        }

                        HorizontalDivider(color = BorderSubtle, modifier = Modifier.padding(vertical = 8.dp))

                        // Live Status Window ABOVE Quota
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFF1A1A1A)).border(1.dp, BorderSubtle, RoundedCornerShape(10.dp)).padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(5.dp)
                        ) {
                            val st = serverStatus
                            val dotColor = when {
                                st?.phase == "ready" || (st?.phase == "sleeping" && st.instantReady) -> OnlineGreen
                                st?.phase == "sleeping" -> Color(0xFF737373)
                                isConnected == null || (st != null && st.phase != "error") -> PendingAmber
                                else -> OfflineRed
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(7.dp), modifier = Modifier.weight(1f)) {
                                    Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(dotColor))
                                    Text(st?.phaseLabel ?: if (isConnected == null) "Connexion…" else "Hors ligne", color = TextMain, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Text(st?.let { if (it.phase == "ready") "${it.latencyMs} ms" else if (it.phase == "sleeping") "0 CU/h" else "${it.progress}%" } ?: "cloud", color = TextMuted, fontSize = 10.5.sp)
                            }
                            if (st != null && st.progress in 1..99) {
                                Box(modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape).background(Color(0x16FFFFFF))) {
                                    Box(modifier = Modifier.fillMaxWidth(st.progress / 100f).fillMaxHeight().clip(CircleShape).background(Color(0xFFE5E5E5)))
                                }
                            }
                            Text(st?.detail ?: statusErrorDetail, color = TextMuted, fontSize = 11.sp, lineHeight = 15.sp)
                        }

                        Spacer(Modifier.height(6.dp))

                        // Monthly User Quota + Colab Card
                        Column(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFF1E1E1E)).border(1.dp, BorderSubtle, RoundedCornerShape(10.dp)).padding(10.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            val u = serverStatus?.user
                            val limitMin = u?.monthlyLimitMin ?: 1200
                            val usedSec = u?.usedSeconds ?: 0
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("Mon quota mensuel", color = TextMuted, fontSize = 11.5.sp)
                                Text(
                                    if (limitMin < 0) "${formatUsageHours(usedSec)} / Illimité" else "${formatUsageHours(usedSec)} / ${limitMin / 60}h",
                                    color = TextMain, fontSize = 12.sp, fontWeight = FontWeight.SemiBold
                                )
                            }
                            val pct = if (limitMin < 0) 0.12f else (usedSec.toFloat() / maxOf(60f, limitMin * 60f)).coerceIn(0f, 1f)
                            Box(modifier = Modifier.fillMaxWidth().height(3.5.dp).clip(CircleShape).background(Color(0x16FFFFFF))) {
                                Box(modifier = Modifier.fillMaxWidth(pct).fillMaxHeight().clip(CircleShape).background(Color(0xFFD4D4D4)))
                            }
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(serverStatus?.let { "${it.gpuName.replace("Tesla ", "")} · ${it.maxCtxChat / 1024}K" } ?: "Cloud 24/7", color = TextMuted, fontSize = 11.sp)
                                if (serverStatus?.isAdmin == true) {
                                    Text(serverStatus?.let { String.format("%.0f CU", it.remainingCu) } ?: "", color = TextMuted, fontSize = 11.sp)
                                }
                            }
                            if (serverStatus?.isAdmin == true) {
                                HorizontalDivider(color = BorderSubtle)
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    val idleLabel = when {
                                        isStreaming -> "GPU actif"
                                        localIdleSec == null || localIdleSec!! < 0 -> "Veille · 0 CU/h"
                                        else -> "Arrêt : ${localIdleSec!! / 60}m ${String.format("%02d", localIdleSec!! % 60)}s"
                                    }
                                    Text(idleLabel, color = TextMuted, fontSize = 11.sp)
                                    Box(
                                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).border(1.dp, BorderStrong, RoundedCornerShape(6.dp)).clickable { showShutdownConfirm = true }.padding(horizontal = 8.dp, vertical = 3.dp)
                                    ) { Text("Couper GPU", color = TextSecondary, fontSize = 11.sp) }
                                }
                            }
                        }

                        Spacer(Modifier.height(6.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(9.dp)).clickable {
                                scope.launch { drawerState.close() }
                                showSettingsSheet = true
                            }.padding(horizontal = 10.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Icon(Icons.Default.Settings, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(18.dp))
                            Column(modifier = Modifier.weight(1f)) {
                                Text(settings.userName.ifBlank { settings.userEmail.ifBlank { "Paramètres" } }, color = TextMain, fontSize = 13.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text("Paramètres · v${BuildConfig.VERSION_NAME}", color = TextMuted, fontSize = 11.sp)
                            }
                            IconButton(
                                onClick = {
                                    val cleared = settings.copy(authToken = "", userEmail = "", userName = "", userRole = "user")
                                    settings = cleared
                                    store.saveSettings(cleared)
                                    needsLogin = true
                                    scope.launch { drawerState.close() }
                                },
                                modifier = Modifier.size(28.dp)
                            ) {
                                Icon(Icons.AutoMirrored.Filled.Logout, contentDescription = "Déconnexion", tint = TextMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        ) {
            Scaffold(
                containerColor = BgMain,
                topBar = {
                    val st = serverStatus
                    val isBusy = isConnected == null || isSyncingChats || liveWakePercent != 0 ||
                        (st != null && st.phase in setOf("booting", "installing", "starting_ollama", "downloading", "prewarming", "connecting"))
                    val topDotColor = when {
                        st?.phase == "ready" || (st?.phase == "sleeping" && st.instantReady) -> OnlineGreen
                        isBusy -> PendingAmber
                        isConnected == false || st?.phase == "error" -> OfflineRed
                        else -> Color(0xFF737373)
                    }

                    Column(modifier = Modifier.fillMaxWidth().background(BgMain)) {
                        CenterAlignedTopAppBar(
                            colors = TopAppBarDefaults.centerAlignedTopAppBarColors(containerColor = BgMain),
                            navigationIcon = {
                                IconButton(onClick = { scope.launch { drawerState.open() } }) {
                                    Icon(Icons.Default.Menu, contentDescription = "Menu", tint = TextMain)
                                }
                            },
                            title = {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    modifier = Modifier
                                        .clip(RoundedCornerShape(10.dp))
                                        .clickable { showModelSheet = true }
                                        .padding(horizontal = 10.dp, vertical = 6.dp)
                                ) {
                                    Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(topDotColor))
                                    Text(
                                        formatModelShort(settings.model),
                                        fontSize = 16.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = TextMain,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Icon(Icons.Default.KeyboardArrowDown, contentDescription = null, tint = TextMuted, modifier = Modifier.size(18.dp))
                                }
                            },
                            actions = {
                                IconButton(onClick = { showProjectsMode = !showProjectsMode }) {
                                    Icon(
                                        if (showProjectsMode) Icons.Default.ChatBubbleOutline else Icons.Default.Code,
                                        contentDescription = "Projets Agent IA",
                                        tint = if (showProjectsMode) OnlineGreen else TextSecondary,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                                IconButton(onClick = {
                                    if (isStreaming) activeCall?.cancel()
                                    showProjectsMode = false
                                    val fresh = ChatSession(messagesLoaded = true)
                                    chats = listOf(fresh) + chats
                                    currentChatId = fresh.id
                                    store.saveChats(chats)
                                }) {
                                    Icon(Icons.Default.Edit, contentDescription = "Nouveau chat", tint = TextMain, modifier = Modifier.size(20.dp))
                                }
                            }
                        )

                        // Sleek visual top loading/progress indicator (zero clutter!)
                        if (isBusy) {
                            val pct = if (liveWakePercent in 1..99) liveWakePercent else (st?.progress?.takeIf { it in 1..99 } ?: 0)
                            if (pct > 0) {
                                LinearProgressIndicator(
                                    progress = { pct / 100f },
                                    color = Color(0xFFECECEC),
                                    trackColor = Color(0x18FFFFFF),
                                    modifier = Modifier.fillMaxWidth().height(2.5.dp)
                                )
                            } else {
                                LinearProgressIndicator(
                                    color = Color(0xFFECECEC),
                                    trackColor = Color(0x18FFFFFF),
                                    modifier = Modifier.fillMaxWidth().height(2.5.dp)
                                )
                            }
                        }
                    }
                }
            ) { padding ->
                Box(modifier = Modifier.fillMaxSize().padding(padding).imePadding()) {
                    if (showProjectsMode) {
                        ProjectsWorkspaceScreen(
                            baseUrl = settings.colabUrl,
                            authToken = settings.authToken,
                            activeModel = settings.model,
                            onBackToChat = { showProjectsMode = false }
                        )
                    } else Column(modifier = Modifier.fillMaxSize()) {
                        if (isConnected == false) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 4.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Color(0xFF28201B))
                                    .clickable { refreshConnection() }
                                    .padding(horizontal = 12.dp, vertical = 7.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween
                            ) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(OfflineRed))
                                    Text("Connexion interrompue", color = TextSecondary, fontSize = 12.5.sp)
                                }
                                Text("Réessayer", color = TextMain, fontSize = 12.sp, fontWeight = FontWeight.Medium)
                            }
                        }

                        if (currentChat.messages.isEmpty()) {
                            WelcomeScreen(
                                onSelectPrompt = { prompt, web -> sendPrompt(prompt, forceWeb = web) },
                                onAttachFile = { filePicker.launch(arrayOf("*/*")) },
                                modifier = Modifier.weight(1f)
                            )
                        } else {
                            Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                LazyColumn(
                                    state = listState,
                                    modifier = Modifier.fillMaxSize(),
                                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
                                    verticalArrangement = Arrangement.spacedBy(20.dp)
                                ) {
                                    itemsIndexed(currentChat.messages, key = { _, m -> m.id }) { idx, msg ->
                                        val isActivelyThinking = msg.id == streamingMsgId && activeThinkStartMs != null
                                        val isActivelyStreaming = msg.id == streamingMsgId
                                        MessageRow(
                                            msg = msg,
                                            isThinkingNow = isActivelyThinking,
                                            isStreamingNow = isActivelyStreaming,
                                            liveThinkSec = liveThinkSec,
                                            waitPhase = liveWaitPhase,
                                            waitLabel = liveWaitLabel,
                                            waitDetail = liveWaitDetail,
                                            waitPercent = liveWakePercent,
                                            waitIsColab = liveWaitIsColab,
                                            waitStartMs = liveWaitStartMs,
                                            onEditUser = { editMsgTarget = idx to msg },
                                            onRegenerate = { regenerateAt(idx) },
                                            onRetryColab = { regenerateAt(idx, "colab-auto") },
                                            isSpeaking = speakingMsgId == msg.id,
                                            onToggleSpeak = {
                                                if (speakingMsgId == msg.id) {
                                                    ttsEngine?.stop()
                                                    speakingMsgId = null
                                                } else {
                                                    val clean = msg.content.replace(Regex("```[\\s\\S]*?```"), " bloc de code ").replace(Regex("[#*_`]"), "")
                                                    ttsEngine?.speak(clean, TextToSpeech.QUEUE_FLUSH, null, msg.id)
                                                    speakingMsgId = msg.id
                                                }
                                            }
                                        )
                                    }
                                }

                                if (showJumpToBottom) {
                                    SmallFloatingActionButton(
                                        onClick = { scope.launch { listState.animateScrollToItem(currentChat.messages.lastIndex) } },
                                        containerColor = BgSurface,
                                        contentColor = TextMain,
                                        shape = CircleShape,
                                        modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 10.dp).border(1.dp, BorderStrong, CircleShape)
                                    ) {
                                        Icon(Icons.Default.ArrowDownward, contentDescription = "Aller en bas", modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }

                        // Exact same floating ChatGPT-style Composer
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 8.dp)
                                .clip(RoundedCornerShape(24.dp))
                                .background(BgSurface)
                                .border(1.dp, BorderSubtle, RoundedCornerShape(24.dp))
                                .padding(start = 12.dp, end = 10.dp, top = 4.dp, bottom = 8.dp)
                        ) {
                            attachedFile?.let { (fname, _) ->
                                Row(
                                    modifier = Modifier.padding(top = 4.dp, bottom = 2.dp).clip(RoundedCornerShape(8.dp)).background(BgSheet).border(1.dp, BorderStrong, RoundedCornerShape(8.dp)).padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Icon(Icons.Default.Description, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(14.dp))
                                    Text(fname, color = TextSecondary, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Icon(Icons.Default.Close, contentDescription = "Retirer", tint = TextMuted, modifier = Modifier.size(14.dp).clickable { attachedFile = null })
                                }
                            }

                            TextField(
                                value = inputText,
                                onValueChange = { inputText = it },
                                placeholder = { Text("Poser une question", color = TextMuted, fontSize = 15.sp) },
                                colors = TextFieldDefaults.colors(
                                    focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent,
                                    focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
                                    focusedTextColor = TextMain, unfocusedTextColor = TextMain
                                ),
                                maxLines = 5,
                                modifier = Modifier.fillMaxWidth()
                            )

                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    IconButton(onClick = { filePicker.launch(arrayOf("*/*")) }, modifier = Modifier.size(32.dp)) {
                                        Icon(Icons.Default.Add, contentDescription = "Joindre un fichier", tint = TextSecondary, modifier = Modifier.size(20.dp))
                                    }
                                    val isColabNow = settings.model.startsWith("colab-")
                                    ComposerPill(
                                        label = if (isColabNow) "Libre" else "Turbo",
                                        icon = if (isColabNow) Icons.Default.LockOpen else Icons.Default.Bolt,
                                        active = isColabNow
                                    ) {
                                        val nextModel = if (isColabNow) "instant-glm" else "colab-auto"
                                        val nextEngine = if (isColabNow) "instant" else "colab"
                                        settings = settings.copy(model = nextModel)
                                        store.saveSettings(settings)
                                        scope.launch {
                                            OllamaClient.savePrefs(settings.colabUrl, settings.authToken, nextEngine, settings.persona, settings.systemPrompt, settings.temperature, settings.autoPrewake)
                                        }
                                    }
                                    ComposerPill(label = "Raisonner", icon = Icons.Default.Lightbulb, active = settings.thinkEnabled) {
                                        settings = settings.copy(thinkEnabled = !settings.thinkEnabled)
                                        store.saveSettings(settings)
                                    }
                                    ComposerPill(label = "Web", icon = Icons.Default.Language, active = settings.webSearchEnabled) {
                                        settings = settings.copy(webSearchEnabled = !settings.webSearchEnabled)
                                        store.saveSettings(settings)
                                    }
                                }

                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    IconButton(
                                        onClick = {
                                            runCatching {
                                                val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.FRENCH.toLanguageTag())
                                                    putExtra(RecognizerIntent.EXTRA_PROMPT, "Parlez maintenant…")
                                                }
                                                voiceLauncher.launch(intent)
                                            }.onFailure {
                                                Toast.makeText(context, "Dictée vocale indisponible", Toast.LENGTH_SHORT).show()
                                            }
                                        },
                                        modifier = Modifier.size(32.dp)
                                    ) {
                                        Icon(Icons.Default.Mic, contentDescription = "Dictée vocale", tint = TextSecondary, modifier = Modifier.size(19.dp))
                                    }
                                    IconButton(onClick = { sendPrompt() }, modifier = Modifier.size(34.dp).clip(CircleShape).background(Color.White)) {
                                        Icon(if (isStreaming) Icons.Default.Stop else Icons.Default.ArrowUpward, contentDescription = null, tint = BgSidebar, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // 1-Click GitHub OTA Update Dialog (works even from login screen!)
    pendingUpdate?.let { upd ->
        AlertDialog(
            onDismissRequest = { if (!isDownloadingUpdate) pendingUpdate = null },
            containerColor = BgSheet,
            title = { Text("Mise à jour ${upd.versionTag} disponible", color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.SemiBold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("Version installée : v${BuildConfig.VERSION_NAME} → Nouvelle : ${upd.versionTag}", color = TextMuted, fontSize = 12.sp)
                    Text(upd.notes.take(400), color = TextSecondary, fontSize = 13.5.sp, lineHeight = 20.sp)
                    if (isDownloadingUpdate) {
                        LinearProgressIndicator(progress = { (downloadPercent / 100f).coerceIn(0f, 1f) }, color = Color.White, trackColor = Color(0x22FFFFFF), modifier = Modifier.fillMaxWidth())
                        Text(downloadLabel, color = TextMuted, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !isDownloadingUpdate,
                    onClick = {
                        if (!AppUpdater.canInstallPackages(context)) {
                            Toast.makeText(context, "Autorisez Colab AI à installer des mises à jour, puis réappuyez.", Toast.LENGTH_LONG).show()
                            AppUpdater.openInstallPermissionSettings(context)
                            return@Button
                        }
                        isDownloadingUpdate = true
                        downloadPercent = 0
                        downloadLabel = "Téléchargement de l'APK…"
                        scope.launch {
                            AppUpdater.downloadApk(context, upd.apkUrl) { pct, dlMb, totMb ->
                                downloadPercent = pct
                                downloadLabel = if (totMb > 0f) String.format("Téléchargement : %d%% (%.1f / %.1f Mo)", pct, dlMb, totMb) else String.format("Téléchargement : %.1f Mo", dlMb)
                            }.onSuccess { apkFile ->
                                isDownloadingUpdate = false
                                pendingUpdate = null
                                AppUpdater.launchApkInstaller(context, apkFile)
                            }.onFailure { err ->
                                isDownloadingUpdate = false
                                Toast.makeText(context, "Erreur : ${err.message}", Toast.LENGTH_LONG).show()
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BgSidebar)
                ) { Text(if (isDownloadingUpdate) "$downloadPercent%" else "Mettre à jour") }
            },
            dismissButton = { if (!isDownloadingUpdate) TextButton(onClick = { pendingUpdate = null }) { Text("Plus tard", color = TextSecondary) } }
        )
    }

    if (showModelSheet) {
        ModalBottomSheet(onDismissRequest = { showModelSheet = false }, containerColor = BgSheet) {
            Column(
                modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 18.dp, vertical = 6.dp).padding(bottom = 26.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text("Modèle, Contexte & Assistant", fontSize = 16.sp, fontWeight = FontWeight.SemiBold, color = TextMain)
                availableModels.forEach { m ->
                    val sel = m == settings.model
                    Row(
                        modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(if (sel) Color(0x16FFFFFF) else Color.Transparent).clickable {
                            settings = settings.copy(model = m)
                            store.saveSettings(settings)
                            showModelSheet = false
                        }.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(formatModelShort(m), color = TextMain, fontWeight = FontWeight.Medium, fontSize = 14.5.sp)
                            Text(formatModelDesc(m), color = TextMuted, fontSize = 12.sp)
                        }
                        if (sel) Icon(Icons.Default.Check, contentDescription = null, tint = TextMain, modifier = Modifier.size(18.dp))
                    }
                }
                HorizontalDivider(color = BorderSubtle, modifier = Modifier.padding(vertical = 4.dp))
                Text("Fenêtre de contexte max", color = TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(0 to "Auto Max GPU", 32768 to "32K", 65536 to "64K", 131072 to "128K").forEach { (ctx, lbl) ->
                        val active = settings.numCtx == ctx
                        Box(
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(if (active) Color(0x24FFFFFF) else Color.Transparent).border(1.dp, if (active) Color.White else BorderStrong, RoundedCornerShape(999.dp)).clickable {
                                settings = settings.copy(numCtx = ctx); store.saveSettings(settings)
                            }.padding(horizontal = 12.dp, vertical = 6.dp)
                        ) { Text(lbl, color = if (active) TextMain else TextSecondary, fontSize = 12.sp) }
                    }
                }
                HorizontalDivider(color = BorderSubtle, modifier = Modifier.padding(vertical = 4.dp))
                Text("Assistant (Persona)", color = TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    PersonaPrompts.items.forEach { (id, lbl) ->
                        val active = settings.persona == id
                        Box(
                            modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(if (active) Color(0x24FFFFFF) else Color.Transparent).border(1.dp, if (active) Color.White else BorderStrong, RoundedCornerShape(999.dp)).clickable {
                                settings = settings.copy(persona = id); store.saveSettings(settings)
                            }.padding(horizontal = 12.dp, vertical = 6.dp)
                        ) { Text(lbl, color = if (active) TextMain else TextSecondary, fontSize = 12.sp) }
                    }
                }
            }
        }
    }

    if (showSettingsSheet) {
        SettingsBottomSheet(
            settings = settings,
            availableModels = availableModels,
            updateCheckStatus = updateCheckStatus,
            onCheckUpdate = { repo -> checkForUpdates(repo, silent = false) },
            onDismiss = { showSettingsSheet = false },
            onSave = { updated ->
                settings = updated
                store.saveSettings(updated)
                showSettingsSheet = false
                scope.launch {
                    val eng = if (updated.model.startsWith("colab-")) "colab" else if (updated.model.startsWith("instant")) "instant" else "hybrid"
                    OllamaClient.savePrefs(updated.colabUrl, updated.authToken, eng, updated.persona, updated.systemPrompt, updated.temperature, updated.autoPrewake)
                    if (serverStatus?.isAdmin == true) OllamaClient.updateIdleMinutes(updated.colabUrl, updated.authToken, updated.idleMinutes)
                    refreshConnection(updated)
                }
            }
        )
    }

    renameTarget?.let { target ->
        var titleDraft by remember(target.id) { mutableStateOf(target.title) }
        AlertDialog(
            onDismissRequest = { renameTarget = null }, containerColor = BgSheet,
            title = { Text("Renommer la discussion", color = TextMain, fontSize = 16.sp) },
            text = { OutlinedTextField(value = titleDraft, onValueChange = { titleDraft = it }, singleLine = true, modifier = Modifier.fillMaxWidth()) },
            confirmButton = {
                Button(
                    onClick = {
                        val cleaned = titleDraft.trim()
                        if (cleaned.isNotEmpty()) {
                            chats = chats.map { if (it.id == target.id) it.copy(title = cleaned) else it }
                            store.saveChats(chats)
                            scope.launch { OllamaClient.renameCloudChat(settings.colabUrl, settings.authToken, target.id, cleaned) }
                        }
                        renameTarget = null
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BgSidebar)
                ) { Text("OK") }
            },
            dismissButton = { TextButton(onClick = { renameTarget = null }) { Text("Annuler", color = TextSecondary) } }
        )
    }

    editMsgTarget?.let { (idx, msg) ->
        var editDraft by remember(msg.id) { mutableStateOf(msg.content) }
        AlertDialog(
            onDismissRequest = { editMsgTarget = null }, containerColor = BgSheet,
            title = { Text("Modifier le message", color = TextMain, fontSize = 16.sp) },
            text = { OutlinedTextField(value = editDraft, onValueChange = { editDraft = it }, maxLines = 6, modifier = Modifier.fillMaxWidth()) },
            confirmButton = {
                Button(
                    onClick = {
                        val updated = editDraft.trim()
                        editMsgTarget = null
                        if (updated.isNotEmpty() && !isStreaming) {
                            val prefix = currentChat.messages.take(idx)
                            val newUser = ChatMessage(role = "user", content = updated)
                            val newAi = ChatMessage(role = "assistant", content = "")
                            val apiHist = prefix + newUser
                            val targetChatId = currentChat.id
                            updateChatMessages(targetChatId, { apiHist + newAi })
                            runStream(targetChatId, apiHist, newAi.id)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BgSidebar)
                ) { Text("Envoyer") }
            },
            dismissButton = { TextButton(onClick = { editMsgTarget = null }) { Text("Annuler", color = TextSecondary) } }
        )
    }

    if (showMemorySheet) {
        MemoryBottomSheet(
            memories = memories,
            onAdd = { fact ->
                scope.launch {
                    OllamaClient.addMemory(settings.colabUrl, settings.authToken, fact).onSuccess { loadMemories(settings) }
                }
            },
            onDelete = { id ->
                scope.launch {
                    OllamaClient.deleteMemory(settings.colabUrl, settings.authToken, id).onSuccess { loadMemories(settings) }
                }
            },
            onDismiss = { showMemorySheet = false }
        )
    }

    if (showShutdownConfirm) {
        AlertDialog(
            onDismissRequest = { showShutdownConfirm = false }, containerColor = BgSheet,
            title = { Text("Couper le GPU Colab ?", color = TextMain, fontSize = 16.sp, fontWeight = FontWeight.SemiBold) },
            text = { Text("Le runtime Google Colab sera coupé immédiatement (0.00 CU/h). Il se réveillera au prochain message.", color = TextSecondary, fontSize = 13.5.sp) },
            confirmButton = {
                Button(
                    onClick = {
                        showShutdownConfirm = false
                        scope.launch {
                            OllamaClient.shutdownGpu(settings.colabUrl, settings.authToken)
                            refreshStatus(settings)
                            Toast.makeText(context, "GPU Google Colab coupé", Toast.LENGTH_SHORT).show()
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = OfflineRed, contentColor = Color.White)
                ) { Text("Couper maintenant") }
            },
            dismissButton = { TextButton(onClick = { showShutdownConfirm = false }) { Text("Annuler", color = TextSecondary) } }
        )
    }
}

@Composable
fun CloudLoginScreen(
    baseUrl: String,
    onGoogleClick: () -> Unit,
    onEmailAuthSuccess: (AuthResult) -> Unit
) {
    val scope = rememberCoroutineScope()
    var registerMode by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier.fillMaxSize().background(BgSidebar).imePadding().padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(22.dp))
                .background(BgMain)
                .border(1.dp, BorderStrong, RoundedCornerShape(22.dp))
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("Colab AI", fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = TextMain)
            Text(
                "Connectez-vous pour synchroniser vos discussions sur tous vos appareils.",
                fontSize = 13.5.sp, color = TextMuted, textAlign = TextAlign.Center, lineHeight = 19.sp
            )
            Spacer(Modifier.height(4.dp))

            Button(
                onClick = onGoogleClick,
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BgSidebar)
            ) {
                Icon(Icons.Default.AccountCircle, contentDescription = null, modifier = Modifier.size(20.dp))
                Spacer(Modifier.width(8.dp))
                Text("Continuer avec Google", fontSize = 14.5.sp, fontWeight = FontWeight.SemiBold)
            }

            Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                HorizontalDivider(color = BorderSubtle, modifier = Modifier.weight(1f))
                Text("  ou par email  ", color = TextMuted, fontSize = 12.sp)
                HorizontalDivider(color = BorderSubtle, modifier = Modifier.weight(1f))
            }

            if (registerMode) {
                OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Prénom / Pseudo") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            }
            OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Mot de passe (6+ car.)") }, visualTransformation = PasswordVisualTransformation(), singleLine = true, modifier = Modifier.fillMaxWidth())

            if (!errorMsg.isNullOrBlank()) {
                Text(errorMsg!!, color = OfflineRed, fontSize = 12.5.sp, textAlign = TextAlign.Center)
            }

            Button(
                enabled = !loading,
                onClick = {
                    errorMsg = null
                    loading = true
                    scope.launch {
                        OllamaClient.loginEmail(baseUrl, email, password, registerMode, name).onSuccess { res ->
                            loading = false
                            onEmailAuthSuccess(res)
                        }.onFailure { err ->
                            loading = false
                            errorMsg = err.message ?: "Erreur de connexion"
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth().height(44.dp),
                shape = RoundedCornerShape(999.dp),
                colors = ButtonDefaults.buttonColors(containerColor = BgSurface, contentColor = TextMain)
            ) {
                if (loading) CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = TextMain)
                else Text(if (registerMode) "Créer un compte" else "Se connecter", fontSize = 14.sp)
            }

            Text(
                if (registerMode) "Déjà un compte ? Se connecter" else "Pas encore de compte ? Créer un compte",
                color = TextSecondary, fontSize = 13.sp,
                modifier = Modifier.clickable { registerMode = !registerMode; errorMsg = null }.padding(top = 4.dp)
            )
        }
    }
}

@Composable
private fun ComposerPill(label: String, icon: ImageVector, active: Boolean, onClick: () -> Unit) {
    Row(
        modifier = Modifier
            .clip(RoundedCornerShape(999.dp))
            .background(if (active) Color(0x1FFFFFFF) else Color.Transparent)
            .border(1.dp, if (active) BorderStrong else BorderSubtle, RoundedCornerShape(999.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp)
    ) {
        Icon(icon, contentDescription = null, tint = if (active) TextMain else TextMuted, modifier = Modifier.size(14.dp))
        Text(label, fontSize = 12.sp, color = if (active) TextMain else TextMuted, fontWeight = FontWeight.Medium)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WelcomeScreen(
    onSelectPrompt: (String, Boolean) -> Unit,
    onAttachFile: () -> Unit,
    modifier: Modifier = Modifier
) {
    val chips: List<Triple<String, ImageVector, () -> Unit>> = listOf(
        Triple("Recherche Web", Icons.Default.Language) {
            onSelectPrompt("Fais une synthèse à jour des dernières nouveautés IA open-source.", true)
        },
        Triple("Écrire du code", Icons.Default.Code) {
            onSelectPrompt("Écris un script Python propre et rapide pour analyser un fichier JSON.", false)
        },
        Triple("Joindre un fichier", Icons.Default.Description) { onAttachFile() },
        Triple("Raisonnement 27B", Icons.Default.Lightbulb) {
            onSelectPrompt("Explique clairement et en profondeur un sujet complexe avec des exemples concrets.", false)
        }
    )

    Column(
        modifier = modifier.fillMaxWidth().padding(horizontal = 24.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text("Comment puis-je vous aider ?", fontSize = 24.sp, fontWeight = FontWeight.SemiBold, color = TextMain)
        Spacer(Modifier.height(20.dp))
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            chips.forEach { (label, icon, action) ->
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).border(1.dp, BorderStrong, RoundedCornerShape(999.dp)).clickable { action() }.padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Icon(icon, contentDescription = null, tint = TextSecondary, modifier = Modifier.size(16.dp))
                    Text(label, color = TextSecondary, fontSize = 13.5.sp)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MessageRow(
    msg: ChatMessage,
    isThinkingNow: Boolean,
    isStreamingNow: Boolean,
    liveThinkSec: String,
    waitPhase: String = "connecting",
    waitLabel: String = "Connexion…",
    waitDetail: String = "",
    waitPercent: Int = 0,
    waitIsColab: Boolean = false,
    waitStartMs: Long = 0L,
    onEditUser: () -> Unit,
    onRegenerate: () -> Unit,
    onRetryColab: () -> Unit = {},
    isSpeaking: Boolean = false,
    onToggleSpeak: () -> Unit = {}
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current

    if (msg.role == "user") {
        Column(modifier = Modifier.fillMaxWidth(), horizontalAlignment = Alignment.End) {
            Box(
                modifier = Modifier.widthIn(max = 310.dp).clip(RoundedCornerShape(22.dp)).background(BgSurface).clickable { onEditUser() }.padding(horizontal = 15.dp, vertical = 10.dp)
            ) {
                SelectionContainer { Text(msg.content, color = TextMain, fontSize = 15.sp, lineHeight = 22.sp) }
            }
        }
        return
    }

    var userToggled by remember(msg.id) { mutableStateOf(false) }
    var isExpanded by remember(msg.id) { mutableStateOf(false) }
    LaunchedEffect(isThinkingNow, msg.content.isNotEmpty()) { if (!userToggled) isExpanded = isThinkingNow }

    Column(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (msg.sources.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                msg.sources.take(5).forEach { src ->
                    Row(
                        modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(Color(0xFF1B1B1B)).border(1.dp, BorderStrong, RoundedCornerShape(8.dp)).clickable {
                            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(src.url))) }
                        }.padding(horizontal = 9.dp, vertical = 5.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)
                    ) {
                        Icon(Icons.Default.Language, contentDescription = null, tint = TextMuted, modifier = Modifier.size(12.dp))
                        Text(src.title, color = TextSecondary, fontSize = 11.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 170.dp))
                    }
                }
            }
        }

        if (msg.thinking.isNotBlank() || isThinkingNow) {
            val headerText = when {
                isThinkingNow -> "Réflexion en cours… $liveThinkSec s"
                msg.thinkSeconds.isNotBlank() -> "A réfléchi pendant ${msg.thinkSeconds} s"
                else -> "Voir le raisonnement"
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable { userToggled = true; isExpanded = !isExpanded }.padding(vertical = 3.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    if (isThinkingNow) CircularProgressIndicator(modifier = Modifier.size(12.dp), strokeWidth = 1.6.dp, color = TextSecondary)
                    Text(headerText, fontSize = 13.5.sp, fontWeight = FontWeight.Medium, color = if (isThinkingNow) TextMain else TextMuted)
                    Icon(if (isExpanded) Icons.Default.KeyboardArrowDown else Icons.AutoMirrored.Filled.KeyboardArrowRight, contentDescription = null, tint = TextMuted, modifier = Modifier.size(16.dp))
                }
                AnimatedVisibility(visible = isExpanded && msg.thinking.isNotBlank()) {
                    Row(modifier = Modifier.padding(start = 6.dp).height(IntrinsicSize.Min)) {
                        Box(modifier = Modifier.width(2.dp).fillMaxHeight().background(BorderStrong))
                        SelectionContainer { Text(msg.thinking.trim(), color = TextMuted, fontSize = 13.sp, lineHeight = 20.sp, modifier = Modifier.padding(start = 12.dp)) }
                    }
                }
            }
        }

        if (msg.content.isNotBlank()) {
            MarkdownMessageBody(if (isStreamingNow) msg.content + " ▍" else msg.content)
            if (!isStreamingNow && msg.content.startsWith("Erreur :")) {
                OutlinedButton(
                    onClick = onRegenerate,
                    shape = RoundedCornerShape(999.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, tint = TextMain, modifier = Modifier.size(15.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Réessayer", color = TextMain, fontSize = 12.5.sp)
                }
            }
        } else if (isStreamingNow && !isThinkingNow) {
            AnimatedWaitingCard(
                phase = waitPhase,
                label = waitLabel,
                detail = waitDetail,
                percent = waitPercent,
                isColab = waitIsColab,
                startTimeMs = if (waitStartMs > 0L) waitStartMs else System.currentTimeMillis()
            )
        }

        if (!isStreamingNow && msg.content.isNotBlank()) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.padding(top = 2.dp)) {
                Icon(Icons.Default.ContentCopy, contentDescription = "Copier", tint = TextMuted, modifier = Modifier.size(16.dp).clickable {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                    cm.setPrimaryClip(ClipData.newPlainText("Réponse", msg.content))
                    Toast.makeText(context, "Copié", Toast.LENGTH_SHORT).show()
                })
                Icon(if (isSpeaking) Icons.Default.Stop else Icons.Default.VolumeUp, contentDescription = "Lire", tint = if (isSpeaking) OnlineGreen else TextMuted, modifier = Modifier.size(17.dp).clickable { onToggleSpeak() })
                Icon(Icons.Default.Refresh, contentDescription = "Régénérer", tint = TextMuted, modifier = Modifier.size(17.dp).clickable { onRegenerate() })
                Icon(Icons.Default.LockOpen, contentDescription = "Relancer sur Colab Libre", tint = TextMuted, modifier = Modifier.size(16.dp).clickable {
                    Toast.makeText(context, "Relance sur Colab Libre (sans filtre)…", Toast.LENGTH_SHORT).show()
                    onRetryColab()
                })
                if (msg.meta.isNotBlank()) Text(msg.meta, fontSize = 11.5.sp, color = TextMuted, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

@Composable
fun MarkdownMessageBody(text: String) {
    val context = LocalContext.current
    val parts = remember(text) { splitCodeBlocks(text) }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        parts.forEach { part ->
            if (part.isCode) {
                Column(modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(BgCode).border(1.dp, BorderSubtle, RoundedCornerShape(10.dp))) {
                    Row(modifier = Modifier.fillMaxWidth().background(BgCodeHeader).padding(horizontal = 12.dp, vertical = 7.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(part.lang.ifBlank { "code" }, fontSize = 11.5.sp, color = TextMuted)
                        Text("Copier", fontSize = 11.5.sp, color = TextSecondary, modifier = Modifier.clickable {
                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                            cm.setPrimaryClip(ClipData.newPlainText("Code", part.text))
                            Toast.makeText(context, "Code copié", Toast.LENGTH_SHORT).show()
                        })
                    }
                    SelectionContainer {
                        Text(part.text, fontFamily = FontFamily.Monospace, fontSize = 12.5.sp, lineHeight = 19.sp, color = TextMain, modifier = Modifier.horizontalScroll(rememberScrollState()).padding(12.dp))
                    }
                }
            } else {
                SelectionContainer {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        part.text.lines().forEach { line ->
                            val t = line.trim()
                            when {
                                t.isEmpty() -> Spacer(Modifier.height(2.dp))
                                t.startsWith("### ") -> Text(formatInlineMarkdown(t.removePrefix("### ")), color = TextMain, fontSize = 15.5.sp, fontWeight = FontWeight.SemiBold)
                                t.startsWith("## ") -> Text(formatInlineMarkdown(t.removePrefix("## ")), color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
                                t.startsWith("# ") -> Text(formatInlineMarkdown(t.removePrefix("# ")), color = TextMain, fontSize = 19.sp, fontWeight = FontWeight.Bold)
                                t == "---" -> HorizontalDivider(color = BorderSubtle, modifier = Modifier.padding(vertical = 4.dp))
                                t.startsWith("- ") || t.startsWith("* ") -> {
                                    Row(modifier = Modifier.padding(start = 6.dp)) {
                                        Text("•  ", color = TextSecondary, fontSize = 15.sp)
                                        Text(formatInlineMarkdown(t.drop(2)), color = TextMain, fontSize = 15.sp, lineHeight = 23.sp)
                                    }
                                }
                                else -> Text(formatInlineMarkdown(line), color = TextMain, fontSize = 15.sp, lineHeight = 23.sp)
                            }
                        }
                    }
                }
            }
        }
    }
}

private data class MdPart(val text: String, val isCode: Boolean, val lang: String = "")

private fun splitCodeBlocks(input: String): List<MdPart> {
    val regex = Regex("```([\\w+-]*)\\n?([\\s\\S]*?)```")
    val out = mutableListOf<MdPart>()
    var last = 0
    for (m in regex.findAll(input)) {
        if (m.range.first > last) {
            val prose = input.substring(last, m.range.first).trim()
            if (prose.isNotEmpty()) out.add(MdPart(prose, false))
        }
        out.add(MdPart(m.groupValues[2].trimEnd(), true, m.groupValues[1]))
        last = m.range.last + 1
    }
    if (last < input.length) {
        val rem = input.substring(last).trim()
        if (rem.isNotEmpty()) out.add(MdPart(rem, false))
    }
    return out.ifEmpty { listOf(MdPart(input, false)) }
}

private fun formatInlineMarkdown(raw: String) = buildAnnotatedString {
    val tokenRegex = Regex("(\\*\\*(.+?)\\*\\*|`([^`]+)`|\\*([^*]+)\\*)")
    var idx = 0
    for (m in tokenRegex.findAll(raw)) {
        if (m.range.first > idx) append(raw.substring(idx, m.range.first))
        when {
            m.groupValues[2].isNotEmpty() -> withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = TextMain)) { append(m.groupValues[2]) }
            m.groupValues[3].isNotEmpty() -> withStyle(SpanStyle(fontFamily = FontFamily.Monospace, background = Color(0x1AFFFFFF), fontSize = 13.5.sp)) { append(" ${m.groupValues[3]} ") }
            m.groupValues[4].isNotEmpty() -> withStyle(SpanStyle(fontStyle = FontStyle.Italic, color = TextSecondary)) { append(m.groupValues[4]) }
        }
        idx = m.range.last + 1
    }
    if (idx < raw.length) append(raw.substring(idx))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsBottomSheet(
    settings: AppSettings,
    availableModels: List<String>,
    updateCheckStatus: String?,
    onCheckUpdate: (String) -> Unit,
    onDismiss: () -> Unit,
    onSave: (AppSettings) -> Unit
) {
    var url by remember { mutableStateOf(settings.colabUrl) }
    var model by remember { mutableStateOf(settings.model) }
    var system by remember { mutableStateOf(settings.systemPrompt) }
    var temp by remember { mutableFloatStateOf(settings.temperature) }
    var idleStr by remember { mutableStateOf(settings.idleMinutes.toString()) }
    var autoPrewake by remember { mutableStateOf(settings.autoPrewake) }
    var repo by remember { mutableStateOf(settings.githubRepo) }

    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = BgSheet) {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("Paramètres & Mises à jour", color = TextMain, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            OutlinedTextField(value = url, onValueChange = { url = it }, label = { Text("URL du serveur Cloud 24/7") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = model, onValueChange = { model = it }, label = { Text("Modèle (${availableModels.take(4).joinToString()})") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            OutlinedTextField(value = system, onValueChange = { system = it }, label = { Text("Instructions système (mode Personnalisé)") }, maxLines = 3, modifier = Modifier.fillMaxWidth())
            Column {
                Text("Température : ${String.format("%.1f", temp)}", fontSize = 12.5.sp, color = TextSecondary)
                Slider(value = temp, onValueChange = { temp = it }, valueRange = 0f..1.5f)
            }
            OutlinedTextField(value = idleStr, onValueChange = { idleStr = it.filter { ch -> ch.isDigit() } }, label = { Text("Arrêt auto GPU (minutes)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Pré-réveil Colab à l'ouverture", color = TextSecondary, fontSize = 13.sp, modifier = Modifier.weight(1f))
                Switch(checked = autoPrewake, onCheckedChange = { autoPrewake = it })
            }

            HorizontalDivider(color = BorderSubtle, modifier = Modifier.padding(vertical = 2.dp))
            Text("Mises à jour 1-clic (GitHub Releases)", color = TextSecondary, fontSize = 12.5.sp, fontWeight = FontWeight.Medium)
            OutlinedTextField(value = repo, onValueChange = { repo = it }, label = { Text("Dépôt GitHub") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                Text("Installée : v${BuildConfig.VERSION_NAME}", color = TextMuted, fontSize = 12.sp)
                OutlinedButton(onClick = { onCheckUpdate(repo) }, shape = RoundedCornerShape(999.dp)) {
                    Text("Vérifier MAJ", color = TextMain, fontSize = 12.sp)
                }
            }
            if (!updateCheckStatus.isNullOrBlank()) Text(updateCheckStatus, color = TextSecondary, fontSize = 12.sp)

            Row(modifier = Modifier.fillMaxWidth().padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onDismiss, modifier = Modifier.weight(1f), shape = RoundedCornerShape(999.dp)) { Text("Annuler", color = TextMain) }
                Button(
                    onClick = {
                        onSave(
                            settings.copy(
                                colabUrl = url.trim().ifBlank { DEFAULT_CLOUD_URL },
                                model = model.trim().ifBlank { settings.model },
                                systemPrompt = system.trim(),
                                temperature = temp,
                                autoPrewake = autoPrewake,
                                idleMinutes = idleStr.toIntOrNull()?.coerceIn(0, 120) ?: 5,
                                githubRepo = repo.trim().ifBlank { BuildConfig.GITHUB_REPO }
                            )
                        )
                    },
                    modifier = Modifier.weight(1f), shape = RoundedCornerShape(999.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = BgSidebar)
                ) { Text("Enregistrer") }
            }
        }
    }
}
