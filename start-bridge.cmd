@echo off
rem Double-click to start the reMarkable AI bridge. Close this window to stop it.
title reMarkable AI bridge
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed. Install the LTS version from https://nodejs.org and double-click this file again. & pause & exit /b 1)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>23||(a===23&&b>=6)||(a===22&&b>=18)?0:1)" || (echo Your Node.js is too old. Install the LTS version from https://nodejs.org and double-click this file again. & pause & exit /b 1)
if not exist "%LOCALAPPDATA%\remarkable-ai-bridge\live\gemini-key.txt" if "%GEMINI_API_KEY%"=="" node src\live\main.ts setup
node src\live\main.ts check || (echo. & echo Fix the item above, then double-click this file again. & pause & exit /b 1)
node src\live\main.ts run
pause
