@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "TENSION_PYTHON=C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime.v26-1123-915-0_26.1123.915.0_x64__3k8sg7r9htsxt\dependencies\python\python.exe"
if exist "%TENSION_PYTHON%" goto bundled
py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)" >nul 2>nul
if not errorlevel 1 goto launcher
python -c "import sys; sys.exit(0 if sys.version_info >= (3,11) else 1)" >nul 2>nul
if not errorlevel 1 goto pythonpath
echo Python 3.11 이상이 필요합니다. https://www.python.org/downloads/windows/
pause
exit /b 1
:bundled
"%TENSION_PYTHON%" -X utf8 "%~dp0threshold_settings.py"
goto finished
:launcher
py -3 -X utf8 "%~dp0threshold_settings.py"
goto finished
:pythonpath
python -X utf8 "%~dp0threshold_settings.py"
:finished
pause
