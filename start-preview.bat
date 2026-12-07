@echo off
REM Flicker Kitchen - local preview on Windows. Double-click this file.
REM It runs scripts\preview\start-preview.ps1 (see docs\LOCAL_PREVIEW.md).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\preview\start-preview.ps1" %*
echo.
pause
