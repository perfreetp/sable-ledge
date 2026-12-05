@echo off
chcp 65001 >nul
title 燎原电竞公会赛季平台 - 开发启动器
cd /d "%~dp0"

echo ============================================================
echo   燎原电竞公会 · 赛季活动运营平台
echo   API 服务 : http://127.0.0.1:8797 (SQLite)
echo   前端页面 : http://127.0.0.1:5173
echo ============================================================
echo.

if not exist "web\node_modules" (
  echo [初始化] 首次运行，正在安装前端依赖...
  call npm install --prefix web
  if errorlevel 1 (
    echo 前端依赖安装失败，请检查 Node.js(^>=22.5) 与网络。
    pause
    exit /b 1
  )
)

call npm run dev
pause
