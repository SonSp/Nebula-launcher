# Nebula-launcher

面向 *Stella Sora*（星塔旅人）本地 `Nebula` 服务端的一体化桌面启动与管理工具（基于 Tauri v2）。

> A Tauri v2 desktop launcher and control center for local *Stella Sora* (`Nebula`) server instances. Adapted for [Melledy/Nebula](https://github.com/Melledy/Nebula).

## 界面预览

![Nebula-launcher Dashboard](docs/screenshots/preview-main.png)

![Nebula-launcher Features & Multi-language](docs/screenshots/preview-showcase.png)

## 功能特性

- **一键启停与独立控制**：支持按顺序一键启动 / 停止全部组件，也支持单独管理服务端、Mitmproxy 进程代理与游戏客户端。
- **后台无窗托管**：以 `CREATE_NO_WINDOW` 托管子进程，并绑定 Win32 Job Object 确保退出时干净回收进程。
- **权限分离**：启动器单次提权用于进程流量重定向与根证书校验，游戏客户端以标准桌面权限启动。
- **实时日志与网络监测**：服务端 / 代理双频道日志流（搜索、级别筛选、自动滚动锁、导出 `.log`），周期性监测 HTTP 探活、数据库端口、系统代理绕过规则与端口冲突。
- **可视化 GM 工作台**：直接读取本地游戏资源表提供道具 / 旅人 / 秘纹搜索与星级筛选（内置中/日/英旅人与秘纹名录，无需记忆数字 ID），覆盖资源发放、养成、系统邮件、玩法与运维指令；影响数据的操作提供二次确认与「先存档再执行」，高危 / 全量操作提供三次确认保护。
- **多语言界面**：内置 **简体中文 / 日本語 / English** 三语即时切换（含系统托盘菜单与 GM 词库自动回退）。
- **灵活关闭策略**：点击关闭按钮可选择最小化到系统托盘、退出并安全停服，或退出并保持服务端后台运行，并支持记住选择。
- **存档与读档管理**：针对 `database.mv`（及可选 `config.json`）提供槽位快照、SHA-256 校验、还原前自动保护备份、启停自动滚动备份、GM 前快照以及 ZIP 导入导出。
- **配置编辑与外观**：内置 `server/data/config.json` 可视化编辑（保留未知字段）、自定义本地背景图、系统托盘常驻。

## 快速使用

1. 前往 [Releases](https://github.com/SonSp/Nebula-launcher/releases) 下载 `Nebula-launcher.exe`。
2. 将 `Nebula-launcher.exe` 放在包含 `server/`、`proxy/` 的项目根目录中运行。
3. 首次启动会自动探测可用的 Java 21、`mitmdump.exe` 与客户端路径，并生成本地 `launcher-config.json`（可在「系统设置」中手动调整）。

### 目录结构参考

```text
<项目根目录>/
├── Nebula-launcher.exe
├── server/
│   ├── Nebula.jar (或自定义 JAR)
│   ├── data/config.json
│   └── resources/{bin, language/zh_CN}/
├── proxy/
│   └── proxy.py
└── saves/                    # 自动生成的存档目录
```

## 源码构建

环境要求：Node.js 20+、pnpm、Rust (`x86_64-pc-windows-msvc`)、Windows MSVC 构建工具。

```bat
build-launcher.bat
```

或手动执行：

```bash
pnpm install --frozen-lockfile
pnpm tauri build --no-bundle
```

## 开源协议

本项目基于 [GNU General Public License v3.0](LICENSE)（GPL-3.0）开源发布。
