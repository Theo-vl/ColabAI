package com.colabchat.app

import android.annotation.SuppressLint
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.compose.animation.core.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.net.URLEncoder

private val CardBg = Color(0xFF1A1A1A)
private val CardBorder = Color(0x22FFFFFF)
private val AccentGreen = Color(0xFF10A37F)
private val AccentAmber = Color(0xFFF59E0B)
private val AccentRed = Color(0xFFEF4444)
private val TxtMain = Color(0xFFECECEC)
private val TxtSec = Color(0xFFB4B4B4)
private val TxtMuted = Color(0xFF8E8E8E)

@Composable
fun AnimatedWaitingCard(
    phase: String,
    label: String,
    detail: String,
    percent: Int,
    isColab: Boolean,
    startTimeMs: Long,
    modifier: Modifier = Modifier
) {
    val transition = rememberInfiniteTransition(label = "waitOrb")
    val orbScale by transition.animateFloat(
        initialValue = 0.85f,
        targetValue = 1.2f,
        animationSpec = infiniteRepeatable(tween(900, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "scale"
    )
    val dot1 by transition.animateFloat(
        initialValue = 0.25f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(600), RepeatMode.Reverse), label = "d1"
    )
    val dot2 by transition.animateFloat(
        initialValue = 0.25f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(600, delayMillis = 160), RepeatMode.Reverse), label = "d2"
    )
    val dot3 by transition.animateFloat(
        initialValue = 0.25f, targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(600, delayMillis = 320), RepeatMode.Reverse), label = "d3"
    )

    var elapsed by remember(startTimeMs) { mutableStateOf(0.0) }
    LaunchedEffect(startTimeMs) {
        while (true) {
            elapsed = (System.currentTimeMillis() - startTimeMs) / 1000.0
            delay(100)
        }
    }

    val stages = if (isColab) {
        listOf("booting" to "GPU", "installing" to "Moteur", "downloading" to "Modèle", "prewarming" to "VRAM", "generating" to "Réponse")
    } else {
        listOf("connecting" to "Connexion", "searching" to "Web", "generating" to "Réponse")
    }
    val curIdx = stages.indexOfFirst { it.first == phase }.coerceAtLeast(0)

    Column(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(14.dp))
            .background(CardBg)
            .border(1.dp, CardBorder, RoundedCornerShape(14.dp))
            .padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                modifier = Modifier.weight(1f)
            ) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .scale(orbScale)
                        .clip(CircleShape)
                        .background(if (isColab) AccentAmber else AccentGreen)
                )
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                        Text(
                            label.ifBlank { "Préparation…" },
                            color = TxtMain,
                            fontSize = 13.5.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                            Box(Modifier.size(4.dp).alpha(dot1).clip(CircleShape).background(TxtSec))
                            Box(Modifier.size(4.dp).alpha(dot2).clip(CircleShape).background(TxtSec))
                            Box(Modifier.size(4.dp).alpha(dot3).clip(CircleShape).background(TxtSec))
                        }
                    }
                    if (detail.isNotBlank()) {
                        Text(detail, color = TxtMuted, fontSize = 11.5.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
            Text(String.format("%.1f s", elapsed), color = TxtMuted, fontSize = 11.5.sp)
        }

        if (percent in 1..99) {
            LinearProgressIndicator(
                progress = { percent / 100f },
                color = if (isColab) AccentAmber else AccentGreen,
                trackColor = Color(0x18FFFFFF),
                modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape)
            )
        } else {
            LinearProgressIndicator(
                color = if (isColab) AccentAmber else AccentGreen,
                trackColor = Color(0x18FFFFFF),
                modifier = Modifier.fillMaxWidth().height(3.dp).clip(CircleShape)
            )
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.horizontalScroll(rememberScrollState())) {
            stages.forEachIndexed { i, (_, title) ->
                val done = i < curIdx
                val active = i == curIdx
                val bg = when {
                    done -> Color(0x1F10A37F)
                    active -> Color(0x22FFFFFF)
                    else -> Color.Transparent
                }
                val fg = when {
                    done -> Color(0xFF6EE7B7)
                    active -> Color.White
                    else -> TxtMuted
                }
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(999.dp))
                        .background(bg)
                        .border(1.dp, if (done) Color(0x5510A37F) else CardBorder, RoundedCornerShape(999.dp))
                        .padding(horizontal = 8.dp, vertical = 2.dp)
                ) {
                    Text(title, color = fg, fontSize = 10.5.sp, fontWeight = if (active) FontWeight.SemiBold else FontWeight.Normal)
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MemoryBottomSheet(
    memories: List<MemoryItem>,
    onAdd: (String) -> Unit,
    onDelete: (String) -> Unit,
    onDismiss: () -> Unit
) {
    var draft by remember { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = Color(0xFF242424)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 18.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text("Mémoire persistante", color = TxtMain, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            Text(
                "Partagée entre tous les modèles (Instantané & Colab Sans Filtre) et synchronisée entre votre PC et votre téléphone.",
                color = TxtMuted, fontSize = 12.5.sp, lineHeight = 18.sp
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text("Ex : Appelle-moi Théo…", fontSize = 13.sp) },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                Button(
                    onClick = {
                        val clean = draft.trim()
                        if (clean.isNotEmpty()) { onAdd(clean); draft = "" }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFF171717))
                ) { Text("Ajouter") }
            }
            if (memories.isEmpty()) {
                Text(
                    "Aucune mémoire enregistrée. Ajoutez-en une ou dites « retiens que… » dans le chat.",
                    color = TxtMuted, fontSize = 12.5.sp, modifier = Modifier.padding(vertical = 10.dp)
                )
            } else {
                LazyColumn(modifier = Modifier.heightIn(max = 280.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(memories, key = { it.id }) { m ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(CardBg)
                                .border(1.dp, CardBorder, RoundedCornerShape(10.dp))
                                .padding(horizontal = 12.dp, vertical = 9.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween
                        ) {
                            Text(m.fact, color = TxtMain, fontSize = 13.sp, modifier = Modifier.weight(1f))
                            IconButton(onClick = { onDelete(m.id) }, modifier = Modifier.size(28.dp)) {
                                Icon(Icons.Default.DeleteOutline, contentDescription = "Supprimer", tint = TxtMuted, modifier = Modifier.size(16.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}

@SuppressLint("SetJavaScriptEnabled")
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProjectsWorkspaceScreen(
    baseUrl: String,
    authToken: String,
    activeModel: String,
    onBackToChat: () -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var projects by remember { mutableStateOf<List<ProjectItem>>(emptyList()) }
    var currentProject by remember { mutableStateOf<ProjectItem?>(null) }
    var files by remember { mutableStateOf<List<ProjectFileItem>>(emptyList()) }
    var activeTab by remember { mutableIntStateOf(0) } // 0 = Agent, 1 = Fichiers, 2 = Aperçu Live
    var selectedFile by remember { mutableStateOf<ProjectFileItem?>(null) }
    var previewVersion by remember { mutableIntStateOf(1) }

    var promptDraft by remember { mutableStateOf("") }
    var isRunning by remember { mutableStateOf(false) }
    var runStartMs by remember { mutableLongStateOf(0L) }
    var runLabel by remember { mutableStateOf("L'Agent planifie…") }
    var runDetail by remember { mutableStateOf("") }
    var runPercent by remember { mutableIntStateOf(15) }
    var planSteps by remember { mutableStateOf<List<AgentPlanStep>>(emptyList()) }
    var toolCards by remember { mutableStateOf<List<AgentToolCard>>(emptyList()) }
    var agentHistory by remember { mutableStateOf<List<Pair<String, String>>>(emptyList()) }
    var showNewDialog by remember { mutableStateOf(false) }

    fun loadFiles(pid: String) {
        scope.launch {
            OllamaClient.fetchProjectFiles(baseUrl, authToken, pid).onSuccess { list ->
                files = list
                if (selectedFile == null || list.none { it.path == selectedFile?.path }) {
                    selectedFile = list.firstOrNull()
                }
                previewVersion++
            }
        }
    }

    fun loadAll() {
        scope.launch {
            OllamaClient.fetchProjects(baseUrl, authToken).onSuccess { list ->
                if (list.isEmpty()) {
                    OllamaClient.createProject(baseUrl, authToken, "Mon Premier Projet", "web").onSuccess { created ->
                        projects = listOf(created)
                        currentProject = created
                        loadFiles(created.id)
                    }
                } else {
                    projects = list
                    val target = currentProject?.let { cur -> list.find { it.id == cur.id } } ?: list.first()
                    currentProject = target
                    loadFiles(target.id)
                }
            }
        }
    }

    LaunchedEffect(Unit) { loadAll() }

    fun launchAgent(custom: String? = null) {
        val pid = currentProject?.id ?: return
        val txt = (custom ?: promptDraft).trim()
        if (txt.isEmpty() || isRunning) return
        if (custom == null) promptDraft = ""

        isRunning = true
        runStartMs = System.currentTimeMillis()
        runLabel = "Préparation du serveur…"
        runDetail = if (activeModel == "puissant") "Mode Puissant" else "Mode Rapide"
        runPercent = 12
        planSteps = emptyList()
        toolCards = emptyList()
        agentHistory = agentHistory + ("user" to txt)

        scope.launch {
            val ready = OllamaClient.ensureServerReady(baseUrl, authToken) { _, lbl, det, pct ->
                runLabel = lbl; runDetail = det; runPercent = pct
            }
            if (ready.isFailure) {
                val msg = ready.exceptionOrNull()?.message ?: "Serveur indisponible"
                Toast.makeText(context, "Erreur : $msg", Toast.LENGTH_LONG).show()
                agentHistory = agentHistory + ("assistant" to "Erreur : $msg")
                isRunning = false
                return@launch
            }
            OllamaClient.streamAgent(
                baseUrl = baseUrl,
                authToken = authToken,
                projectId = pid,
                prompt = txt,
                model = activeModel,
                history = agentHistory.dropLast(1),
                onStatus = { lbl, det, pct ->
                    runLabel = lbl; runDetail = det; runPercent = pct
                },
                onPlan = { steps -> planSteps = steps },
                onToolStart = { name, path ->
                    toolCards = toolCards + AgentToolCard(name = name, path = path, running = true, summary = "En cours…")
                },
                onToolResult = { card ->
                    toolCards = if (toolCards.lastOrNull()?.running == true) toolCards.dropLast(1) + card else toolCards + card
                    if (card.path.isNotBlank()) loadFiles(pid)
                },
                onMessage = { msg ->
                    agentHistory = agentHistory + ("assistant" to msg)
                }
            ).onFailure { err ->
                Toast.makeText(context, "Erreur Agent : ${err.message}", Toast.LENGTH_LONG).show()
                agentHistory = agentHistory + ("assistant" to "Erreur : ${err.message}")
            }
            isRunning = false
            loadFiles(pid)
        }
    }

    Column(modifier = Modifier.fillMaxSize().background(Color(0xFF212121))) {
        // Project Selector Strip
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .background(Color(0xFF171717))
                .padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            IconButton(onClick = onBackToChat, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Default.ArrowBack, contentDescription = "Retour Chat", tint = TxtMain)
            }
            Row(
                modifier = Modifier.weight(1f).horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                projects.forEach { p ->
                    val sel = p.id == currentProject?.id
                    Box(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (sel) Color.White else Color(0xFF262626))
                            .clickable { currentProject = p; loadFiles(p.id) }
                            .padding(horizontal = 12.dp, vertical = 6.dp)
                    ) {
                        Text(p.name, color = if (sel) Color(0xFF171717) else TxtSec, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            IconButton(onClick = { showNewDialog = true }, modifier = Modifier.size(34.dp)) {
                Icon(Icons.Default.Add, contentDescription = "Nouveau projet", tint = TxtMain)
            }
        }

        // 3 Clean Tabs: Agent | Fichiers | Aperçu Live
        Row(
            modifier = Modifier.fillMaxWidth().background(Color(0xFF1B1B1B)).padding(horizontal = 12.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            listOf("Agent IA", "Fichiers (${files.size})", "Aperçu Live").forEachIndexed { idx, title ->
                val sel = activeTab == idx
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(9.dp))
                        .background(if (sel) Color(0xFF2F2F2F) else Color.Transparent)
                        .clickable { activeTab = idx; if (idx == 2) previewVersion++ }
                        .padding(vertical = 8.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(title, color = if (sel) Color.White else TxtMuted, fontSize = 12.5.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        when (activeTab) {
            0 -> {
                Column(modifier = Modifier.weight(1f).fillMaxWidth()) {
                    LazyColumn(
                        modifier = Modifier.weight(1f).fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        if (planSteps.isNotEmpty()) {
                            item {
                                Column(
                                    modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, CardBorder, RoundedCornerShape(12.dp)).padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Text("PLAN DE L'AGENT", color = TxtMuted, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                                    planSteps.forEach { st ->
                                        val icon = when (st.status) { "done" -> "✓"; "in_progress" -> "◉"; else -> "○" }
                                        val clr = when (st.status) { "done" -> Color(0xFF6EE7B7); "in_progress" -> Color.White; else -> TxtSec }
                                        Text("$icon  ${st.title}", color = clr, fontSize = 13.sp, fontWeight = if (st.status == "in_progress") FontWeight.SemiBold else FontWeight.Normal)
                                    }
                                }
                            }
                        }
                        if (agentHistory.isEmpty() && !isRunning) {
                            item {
                                Column(verticalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.padding(top = 18.dp)) {
                                    Text("Espace Projets · Agent IA", color = TxtMain, fontSize = 20.sp, fontWeight = FontWeight.SemiBold)
                                    Text("Demandez à l'Agent de créer une app web, un jeu ou un outil complet. Synchronisé en temps réel avec votre PC !", color = TxtMuted, fontSize = 13.5.sp, lineHeight = 20.sp)
                                    listOf(
                                        "Crée un jeu Snake néon jouable au tactile avec score et meilleur score.",
                                        "Crée une calculatrice scientifique sombre moderne et responsive.",
                                        "Crée une appli de notes / tâches avec sauvegarde locale et filtres."
                                    ).forEach { q ->
                                        Box(
                                            modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).background(CardBg).border(1.dp, CardBorder, RoundedCornerShape(12.dp)).clickable { launchAgent(q) }.padding(12.dp)
                                        ) { Text(q, color = TxtSec, fontSize = 13.sp) }
                                    }
                                }
                            }
                        }
                        items(agentHistory) { (role, content) ->
                            if (role == "user") {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                    Box(Modifier.clip(RoundedCornerShape(18.dp)).background(Color(0xFF2F2F2F)).padding(horizontal = 14.dp, vertical = 9.dp)) {
                                        Text(content, color = TxtMain, fontSize = 14.sp)
                                    }
                                }
                            } else {
                                MarkdownMessageBody(content)
                            }
                        }
                        items(toolCards) { card ->
                            Row(
                                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(CardBg).border(1.dp, CardBorder, RoundedCornerShape(10.dp)).clickable {
                                    if (card.path.isNotBlank()) {
                                        selectedFile = files.find { it.path == card.path }
                                        activeTab = if (card.path.endsWith(".html")) 2 else 1
                                    }
                                }.padding(horizontal = 11.dp, vertical = 9.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("${card.name} ${card.path}".trim(), color = TxtMain, fontSize = 12.5.sp, fontWeight = FontWeight.Medium, modifier = Modifier.weight(1f))
                                Box(
                                    modifier = Modifier.clip(RoundedCornerShape(999.dp)).background(if (card.running) Color(0x28F59E0B) else if (card.ok) Color(0x2410A37F) else Color(0x28EF4444)).padding(horizontal = 8.dp, vertical = 2.dp)
                                ) {
                                    Text(card.summary, color = if (card.running) Color(0xFFFCD34D) else if (card.ok) Color(0xFF6EE7B7) else Color(0xFFFCA5A5), fontSize = 11.sp)
                                }
                            }
                        }
                        if (isRunning) {
                            item {
                                AnimatedWaitingCard(phase = "generating", label = runLabel, detail = runDetail, percent = runPercent, isColab = true, startTimeMs = runStartMs)
                            }
                        }
                    }

                    // Agent Composer
                    Row(
                        modifier = Modifier.fillMaxWidth().padding(12.dp).clip(RoundedCornerShape(22.dp)).background(Color(0xFF2F2F2F)).padding(start = 14.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextField(
                            value = promptDraft,
                            onValueChange = { promptDraft = it },
                            placeholder = { Text("Demander à l'Agent de coder…", color = TxtMuted, fontSize = 14.sp) },
                            colors = TextFieldDefaults.colors(
                                focusedContainerColor = Color.Transparent, unfocusedContainerColor = Color.Transparent,
                                focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
                                focusedTextColor = TxtMain, unfocusedTextColor = TxtMain
                            ),
                            maxLines = 4,
                            modifier = Modifier.weight(1f)
                        )
                        IconButton(
                            enabled = !isRunning,
                            onClick = { launchAgent() },
                            modifier = Modifier.size(36.dp).clip(CircleShape).background(Color.White)
                        ) {
                            Icon(Icons.Default.ArrowUpward, contentDescription = "Lancer", tint = Color(0xFF171717), modifier = Modifier.size(18.dp))
                        }
                    }
                }
            }
            1 -> {
                Column(modifier = Modifier.weight(1f).fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(modifier = Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        files.forEach { f ->
                            val sel = f.path == selectedFile?.path
                            Box(
                                modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(if (sel) Color(0xFF2F2F2F) else CardBg).border(1.dp, CardBorder, RoundedCornerShape(8.dp)).clickable { selectedFile = f }.padding(horizontal = 10.dp, vertical = 6.dp)
                            ) { Text(f.path, color = if (sel) Color.White else TxtSec, fontFamily = FontFamily.Monospace, fontSize = 12.sp) }
                        }
                    }
                    Box(modifier = Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Color(0xFF0D0D0D)).border(1.dp, CardBorder, RoundedCornerShape(10.dp)).verticalScroll(rememberScrollState()).horizontalScroll(rememberScrollState()).padding(12.dp)) {
                        SelectionContainer {
                            Text(selectedFile?.content ?: "Aucun fichier sélectionné.", color = TxtMain, fontFamily = FontFamily.Monospace, fontSize = 12.sp, lineHeight = 18.sp)
                        }
                    }
                }
            }
            else -> {
                val pid = currentProject?.id
                if (pid != null) {
                    val url = "${baseUrl.trimEnd('/')}/api/projects/$pid/preview?token=${URLEncoder.encode(authToken, "UTF-8")}&v=$previewVersion"
                    AndroidView(
                        modifier = Modifier.weight(1f).fillMaxWidth(),
                        factory = { ctx ->
                            WebView(ctx).apply {
                                settings.javaScriptEnabled = true
                                settings.domStorageEnabled = true
                                webViewClient = WebViewClient()
                                loadUrl(url)
                            }
                        },
                        update = { wv -> if (wv.url != url) wv.loadUrl(url) }
                    )
                }
            }
        }
    }

    if (showNewDialog) {
        var nameDraft by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showNewDialog = false },
            containerColor = Color(0xFF242424),
            title = { Text("Nouveau Projet", color = TxtMain) },
            text = { OutlinedTextField(value = nameDraft, onValueChange = { nameDraft = it }, label = { Text("Nom du projet") }, singleLine = true, modifier = Modifier.fillMaxWidth()) },
            confirmButton = {
                Button(
                    onClick = {
                        val n = nameDraft.trim().ifBlank { "Nouveau Projet" }
                        showNewDialog = false
                        scope.launch {
                            OllamaClient.createProject(baseUrl, authToken, n, "web").onSuccess { p ->
                                currentProject = p
                                loadAll()
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Color(0xFF171717))
                ) { Text("Créer") }
            },
            dismissButton = { TextButton(onClick = { showNewDialog = false }) { Text("Annuler", color = TxtSec) } }
        )
    }
}
