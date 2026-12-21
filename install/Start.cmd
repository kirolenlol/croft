@echo off
cd /d "%~dp0.."
echo Open http://127.0.0.1:4310 when Croft is ready. Close this window to stop.
call pnpm.cmd start
if errorlevel 1 pause
