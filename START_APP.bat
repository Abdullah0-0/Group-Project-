@echo off
title University of Peshawar - Campus Lost ^& Found Launcher
echo ========================================================
echo   University of Peshawar - Campus Lost ^& Found
echo   Setting up SQLite database (no MySQL required)...
echo ========================================================
cd /d "%~dp0backend"
call npm.cmd run setup
if errorlevel 1 (
  echo.
  echo [ERROR] Database setup failed. If dev.db is outdated, close any running node window and run:
  echo   del prisma\dev.db
  echo   npm.cmd run setup
  pause
  exit /b 1
)

echo.
echo Starting Backend server on http://localhost:4000 ...
start "CLF Backend (Port 4000)" cmd /k "cd /d ""%~dp0backend"" && npm.cmd run dev"

echo Starting Frontend server on http://localhost:5173 ...
start "CLF Frontend (Port 5173)" cmd /k "cd /d ""%~dp0frontend"" && npm.cmd run dev"

timeout /t 4 /nobreak > nul
start http://localhost:5173
echo.
echo Both servers started! Keep the Backend and Frontend windows open while presenting.
echo   Frontend : http://localhost:5173
echo   Health   : http://localhost:4000/api/v1/health
echo   Admin    : admin@uop.edu.pk / admin123
echo   Admin Invite Code (for creating more admins): uop-admin-2026
echo.
pause
