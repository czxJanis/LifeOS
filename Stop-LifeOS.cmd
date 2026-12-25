@echo off
setlocal
cd /d "%~dp0"
set "LIFE_OS_DATA_DIR=%~dp0data"
if not exist "runtime\node.exe" exit /b 1
"runtime\node.exe" "tools\portable\launcher.mjs" stop
pause
