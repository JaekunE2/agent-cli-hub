@echo off
setlocal
set "CCD_BASE="
set "CCD_TOKEN="
set "CCD_PORT=7777"
set "HUB_UI_CHECK="
set "HUB_DIR=%~dp0..\..\..\..\Agent CLI Hub_Rust\hub"
if not exist "%HUB_DIR%\public\index.html" (
  echo Installed Hub not found.
  exit /b 1
)
"%~dp0..\dist\native-target\debug\ccd.exe" ui-dev
exit /b %errorlevel%