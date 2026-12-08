@echo off
title Qwen3 Auto-Colab Orchestrator (Chat + Work)
echo Demarrage de l'orchestrateur automatique Google Colab (port 8765)...
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*colab-chat*server.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
timeout /t 1 /nobreak >nul
start "" http://127.0.0.1:8765
python "%~dp0colab-chat\server.py"
pause
