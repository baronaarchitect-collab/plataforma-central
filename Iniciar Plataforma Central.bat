@echo off
title Plataforma Central - Life City BIM Hub
cd /d "%~dp0"
echo ============================================
echo   PLATAFORMA CENTRAL - Life City BIM Hub
echo ============================================
echo.
echo Iniciando servidor en http://localhost:8140 ...
echo (Cierra esta ventana para detener)
echo.
python serve.py 8140
if errorlevel 1 (
  echo.
  echo No se encontro Python. Instala Python 3 o abre index.html directamente en el navegador.
  pause
)
