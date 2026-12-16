@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem 1. 停掉這個遊戲舊的伺服器（5173 開發版、4317 舊版預覽），其他程式不動
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*vite*' -and ($_.CommandLine -like '*taiwan-strait-2027*' -or $_.CommandLine -like '*v0.4*') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"
rem 2. 啟動最新版（另開一個視窗，關掉那個視窗就停止伺服器）
if not exist node_modules call npm install
start "台海2027 伺服器" cmd /k npm run dev -- --port 5173 --strictPort
rem 3. 等伺服器起來後開瀏覽器（網址加時間戳避免快取）
powershell -NoProfile -Command "for($i=0;$i -lt 30;$i++){ try { Invoke-WebRequest -UseBasicParsing http://localhost:5173 -TimeoutSec 1 | Out-Null; break } catch { Start-Sleep 1 } }"
start "" "http://localhost:5173/?t=%RANDOM%%RANDOM%"
