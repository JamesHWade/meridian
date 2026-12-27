@echo off
setlocal
py -3 -c "import sys; sys.exit(sys.version_info < (3, 12))" >nul 2>&1
if not errorlevel 1 (
    set "launcher=py -3"
    goto play
)
python -c "import sys; sys.exit(sys.version_info < (3, 12))" >nul 2>&1
if errorlevel 1 (
    echo Install Python 3.12 or newer with py or python on PATH to play Meridian.
    pause
    exit /b 1
)
set "launcher=python"

:play
%launcher% "%~dp0server.py" --open --watch %*
if errorlevel 1 (
    pause
    exit /b 1
)
