@echo off
title Rifa Dia de las Madres - Servidor
cd /d "%~dp0"
echo Iniciando servidor de la Rifa Dia de las Madres...
echo.
powershell -ExecutionPolicy Bypass -NoProfile -File "%~dp0server.ps1"
pause
