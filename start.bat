@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"

echo ==================================================
echo  BulkMail ^& Number Vault - Windows Startup
echo ==================================================

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python 3.11+ was not found in PATH.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [1/4] Creating Python virtual environment...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment.
        pause
        exit /b 1
    )
)

echo [2/4] Ensuring backend dependencies are installed...
".venv\Scripts\python.exe" -c "import fastapi, uvicorn, sqlalchemy, cryptography, httpx, openpyxl, jwt" >nul 2>&1
if errorlevel 1 (
    ".venv\Scripts\python.exe" -m pip install --upgrade pip
    ".venv\Scripts\python.exe" -m pip install -r backend\requirements.txt
    if errorlevel 1 (
        echo [ERROR] Failed to install backend dependencies.
        pause
        exit /b 1
    )
)

if not exist "frontend\dist\index.html" (
    echo [3/4] Building React frontend...
    where npm.cmd >nul 2>&1
    if errorlevel 1 (
        echo [ERROR] Node.js / npm.cmd not found in PATH. Install Node.js to build the frontend.
        pause
        exit /b 1
    )
    pushd frontend
    if not exist "node_modules" (
        call npm.cmd install
        if errorlevel 1 (
            popd
            echo [ERROR] npm install failed.
            pause
            exit /b 1
        )
    )
    call npm.cmd run build
    if errorlevel 1 (
        popd
        echo [ERROR] Frontend build failed.
        pause
        exit /b 1
    )
    popd
) else (
    echo [3/4] Frontend build found ^(frontend\dist^). Skipping rebuild.
)

echo [4/4] Starting BulkMail ^& Number Vault on http://127.0.0.1:8000 ...
start "" http://127.0.0.1:8000
pushd backend
"..\.venv\Scripts\python.exe" -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
popd
endlocal
