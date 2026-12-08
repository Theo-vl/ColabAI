<#
.SYNOPSIS
    Compile ColabAI.apk, pousse sur GitHub et publie une Release OTA 1-clic pour vos amis Android.
.EXAMPLE
    .\publier-maj-github.ps1 -Version "2.0.1" -Notes "Nouveau mode Recherche Web + 64K contexte"
#>
param(
    [Parameter(Mandatory=$true)][string]$Version,
    [string]$Notes = "Mise a jour Colab AI (ameliorations et correctifs).",
    [string]$Repo = "Theo-vl/ColabAI"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$GradleFile = Join-Path $Root "colab-chat-android\app\build.gradle.kts"
$Jdk = "C:\Program Files\Microsoft\jdk-21.0.13.103-hotspot"
if (Test-Path $Jdk) { $env:JAVA_HOME = $Jdk; $env:Path = "$Jdk\bin;$env:Path" }

# 1. Bump versionName & versionCode in build.gradle.kts
$content = Get-Content $GradleFile -Raw
if ($content -match 'versionCode\s*=\s*(\d+)') {
    $newCode = [int]$Matches[1] + 1
    $content = $content -replace 'versionCode\s*=\s*\d+', "versionCode = $newCode"
}
$content = $content -replace 'versionName\s*=\s*"[^"]+"', "versionName = `"$Version`""
$content = $content -replace 'GITHUB_REPO",\s*"\\"[^\\"]+\\""', "GITHUB_REPO`", `"\`"$Repo\`"`""
Set-Content -Path $GradleFile -Value $content -NoNewline

# 2. Build Android APK
Write-Host "Compilation de ColabAI v$Version..." -ForegroundColor Cyan
Push-Location (Join-Path $Root "colab-chat-android")
$gradleBat = Get-ChildItem -Path "$env:USERPROFILE\.gradle\wrapper\dists\gradle-*\*\*\bin\gradle.bat" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $gradleBat) { throw "gradle.bat introuvable dans $env:USERPROFILE\.gradle" }
& $gradleBat.FullName assembleDebug --no-daemon
Pop-Location

$ApkSrc = Join-Path $Root "colab-chat-android\app\build\outputs\apk\debug\app-debug.apk"
$ApkDst = Join-Path $Root "ColabAI.apk"
Copy-Item $ApkSrc $ApkDst -Force
Write-Host "APK genere : $ApkDst" -ForegroundColor Green

# 3. Git commit + tag + push
Push-Location $Root
git add -A
git commit -m "Release v$Version"
git tag -f "v$Version"
git push origin main
git push origin "v$Version" --force
Pop-Location

# 4. Publish GitHub Release with ColabAI.apk attached (via gh CLI or GITHUB_TOKEN)
$gh = Get-Command gh -ErrorAction SilentlyContinue
if ($gh) {
    gh release create "v$Version" $ApkDst --repo $Repo --title "Colab AI v$Version" --notes $Notes
    Write-Host "Release v$Version publiee sur https://github.com/$Repo/releases !" -ForegroundColor Green
} elseif ($env:GITHUB_TOKEN) {
    $headers = @{ Authorization = "Bearer $env:GITHUB_TOKEN"; Accept = "application/vnd.github+json" }
    $body = @{ tag_name = "v$Version"; name = "Colab AI v$Version"; body = $Notes } | ConvertTo-Json
    $rel = Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$Repo/releases" -Headers $headers -Body $body -ContentType "application/json"
    $uploadUrl = ($rel.upload_url -replace '\{\?name,label\}', '') + "?name=ColabAI.apk"
    Invoke-RestMethod -Method Post -Uri $uploadUrl -Headers $headers -InFile $ApkDst -ContentType "application/vnd.android.package-archive"
    Write-Host "Release v$Version publiee via API GitHub !" -ForegroundColor Green
} else {
    Write-Host "Code pousse ! Creez la release v$Version sur https://github.com/$Repo/releases/new et glissez ColabAI.apk (ou installez gh CLI)." -ForegroundColor Yellow
}
