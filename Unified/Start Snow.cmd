@echo off
setlocal
cd /d "%~dp0"
if not defined SNOW_NODE set "SNOW_NODE=node.exe"
if not exist "%SNOW_NODE%" set "SNOW_NODE=node.exe"
"%SNOW_NODE%" server.mjs
if errorlevel 1 pause

