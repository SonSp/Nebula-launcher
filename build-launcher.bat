@echo off
chcp 65001 >nul
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
set "PROJECT_ROOT=%SCRIPT_DIR%.."
set "CARGO_HOME=%PROJECT_ROOT%\.cargo"
set "PNPM_STORE=%PROJECT_ROOT%\.pnpm-store"
set "NOPAUSE=0"
if /I "%~1"=="--nopause" set "NOPAUSE=1"

:: Auto-enable local proxy 127.0.0.1:7890 if listening
powershell -NoProfile -Command "$t = New-Object System.Net.Sockets.TcpClient; try { $t.Connect('127.0.0.1', 7890); $t.Close(); exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
    echo [构建] 检测到 127.0.0.1:7890 在线，已为依赖下载启用本地代理。
    set "HTTP_PROXY=http://127.0.0.1:7890"
    set "HTTPS_PROXY=http://127.0.0.1:7890"
    set "NO_PROXY=127.0.0.1,localhost"
)

cd /d "%SCRIPT_DIR%"
echo [构建] 1/2 编译前端 (Vite + TypeScript)...
if exist "node_modules\.bin\tsc.cmd" (
    call "node_modules\.bin\tsc.cmd" --noEmit
    if %errorlevel% neq 0 (
        echo [错误] TypeScript 检查失败。
        if "%NOPAUSE%"=="0" pause
        exit /b 1
    )
    call "node_modules\.bin\vite.cmd" build
) else (
    call pnpm build
)
if %errorlevel% neq 0 (
    echo [错误] 前端编译失败。
    if "%NOPAUSE%"=="0" pause
    exit /b 1
)

echo [构建] 2/2 编译 Tauri Release (CARGO_HOME=%CARGO_HOME%)...
if exist "node_modules\.bin\tauri.cmd" (
    call "node_modules\.bin\tauri.cmd" build --no-bundle
) else (
    call pnpm tauri build --no-bundle
)
if %errorlevel% neq 0 (
    echo [错误] Rust / Tauri 编译失败。
    if "%NOPAUSE%"=="0" pause
    exit /b 1
)

set "BUILT_EXE=%SCRIPT_DIR%src-tauri\target\release\nebula-launcher.exe"
set "DEST_EXE=%PROJECT_ROOT%\Nebula-launcher.exe"
if exist "%BUILT_EXE%" (
    copy /y "%BUILT_EXE%" "%DEST_EXE%" >nul 2>&1
    if %errorlevel%==0 (
        echo [完成] 已部署到 %DEST_EXE%
    ) else (
        copy /y "%BUILT_EXE%" "%DEST_EXE%.new" >nul
        echo [提示] 目标文件正在运行，已暂存新版本至 %DEST_EXE%.new，退出旧版启动器后替换即可。
    )
) else (
    echo [错误] 未找到编译产物: %BUILT_EXE%
    if "%NOPAUSE%"=="0" pause
    exit /b 1
)

if "%NOPAUSE%"=="0" pause
exit /b 0