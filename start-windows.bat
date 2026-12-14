@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title GramSheba
cd /d "%~dp0"

echo.
echo   ==========================================
echo     GramSheba - Union Parishad Digital Services
echo   ==========================================
echo.

rem ---------- 1. Node.js check (version 20 or newer) ----------
where node >nul 2>nul
if errorlevel 1 (
  echo   [X] Node.js is not installed.
  echo       Download the LTS version from https://nodejs.org , install it,
  echo       then run this file again.
  echo.
  pause
  exit /b 1
)
for /f "tokens=1 delims=v." %%a in ('node -v') do set NODE_MAJOR=%%a
for /f "delims=" %%v in ('node -v') do set NODE_VER=%%v
if !NODE_MAJOR! LSS 20 (
  echo   [X] Node.js !NODE_VER! is too old. GramSheba needs Node.js 20 or newer.
  echo       Install the LTS version from https://nodejs.org
  echo.
  pause
  exit /b 1
)
echo   [OK] Node.js !NODE_VER!

rem ---------- 2. Settings file ----------
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo   [OK] Created .env from .env.example ^(edit it to configure email, SMS, port^)
)

rem ---------- 3. Choose what to start ----------
set MODE=%~1
if "%MODE%"=="" (
  echo.
  echo   What do you want to start?
  echo     [1] Web server  - open in the browser, other office PCs can connect  ^(default^)
  echo     [2] Desktop app - GramSheba window on this computer only
  echo     [3] Build the Windows installer ^(GramSheba Setup .exe^)
  echo.
  set /p MODE="  Choose 1, 2 or 3 and press Enter: "
)
if "%MODE%"=="" set MODE=1
if /i "%MODE%"=="web" set MODE=1
if /i "%MODE%"=="desktop" set MODE=2
if /i "%MODE%"=="installer" set MODE=3

if "%MODE%"=="1" goto web
if "%MODE%"=="2" goto desktop
if "%MODE%"=="3" goto installer
echo   Unknown choice "%MODE%".
pause
exit /b 1

rem ---------- Web server ----------
:web
if not exist "node_modules\express\package.json" (
  echo.
  echo   Installing server packages ^(first run only, needs internet^)...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 goto npmfail
)
if not exist "client\dist\index.html" call :buildclient || goto npmfail

set PORT=3000
for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
  if /i "%%a"=="PORT" if not "%%b"=="" set PORT=%%b
)
echo.
echo   Starting GramSheba on http://localhost:!PORT!
echo   Keep this window open. Press Ctrl+C to stop the server.
echo.
set OPEN_BROWSER=1
node server\index.js
if errorlevel 1 (
  echo.
  echo   GramSheba stopped with an error. See TROUBLESHOOTING in README.md
  pause
)
exit /b 0

rem ---------- Desktop app ----------
:desktop
if not exist "node_modules\electron\package.json" (
  echo.
  echo   Installing all packages including the desktop runtime ^(first run only, needs internet^)...
  call npm install --no-audit --no-fund
  if errorlevel 1 goto npmfail
)
if not exist "client\dist\index.html" call :buildclient || goto npmfail
echo.
echo   Opening the GramSheba desktop app...
echo   Desktop data is stored in %%APPDATA%%\GramSheba\data
call npx electron .
exit /b 0

rem ---------- Installer ----------
:installer
echo.
echo   Installing build tools ^(needs internet^)...
call npm install --no-audit --no-fund
if errorlevel 1 goto npmfail
call npm run dist:win
if errorlevel 1 (
  echo   [X] The installer build failed. See the messages above.
  pause
  exit /b 1
)
echo.
echo   [OK] Installer created in the dist-electron folder.
explorer dist-electron
pause
exit /b 0

rem ---------- helpers ----------
:buildclient
echo.
echo   Building the web interface ^(first run only^)...
if not exist "node_modules\vite\package.json" (
  call npm install --no-audit --no-fund
  if errorlevel 1 exit /b 1
)
call npm run build
exit /b %errorlevel%

:npmfail
echo.
echo   [X] Package installation or build failed.
echo       Check your internet connection and try again.
echo       If it keeps failing, delete the node_modules folder and run this file again.
pause
exit /b 1
