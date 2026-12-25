@echo off
setlocal
cd /d "%~dp0"
set "LIFE_OS_DATA_DIR=%~dp0data"
if not exist "runtime\node.exe" (
  echo This launcher is for the portable ZIP. Use npm start in the source folder.
  pause
  exit /b 1
)
"runtime\node.exe" "tools\portable\launcher.mjs" start %*
if errorlevel 1 pause
