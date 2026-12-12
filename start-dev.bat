@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  == Procedural Shenzhen - dev server ==
echo  Folder: %CD%
echo.
if not exist "node_modules" (
  echo  Installing dependencies (first run only)...
  call npm install --no-audit --no-fund
)
echo.
echo  Starting server... open http://127.0.0.1:5173/
echo  Press Ctrl+C to stop.
echo.
call npm run dev
pause
