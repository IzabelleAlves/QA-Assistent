@echo off
cd /d "%~dp0"
wscript.exe //nologo "%~dp0scripts\launch-hidden.vbs" "%~dp0scripts\install-wizard.ps1"
