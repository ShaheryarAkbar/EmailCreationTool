@echo off
setlocal
cd /d "%~dp0"

if not exist ".venv\Scripts\python.exe" (
    echo Run start.bat first to initialize the virtual environment.
    pause
    exit /b 1
)

echo Starting FastAPI backend (port 8000) and Vite dev server (port 5173)...
start "BulkMail Backend" cmd /k "cd /d %~dp0backend && ..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload --no-access-log"
start "BulkMail Frontend" cmd /k "cd /d %~dp0frontend && npm.cmd run dev"
timeout /t 3 >nul
start "" http://127.0.0.1:5173
endlocal
