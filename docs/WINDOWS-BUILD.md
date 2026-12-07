# Windows 发行包构建（0.3.1）

Windows 版是「共享 Node/Web 核心 + Edge 应用窗口外壳」，没有 Electron、没有 npm 依赖。

## 组成

- `server.js`、`lib/`、`web/`：与 macOS 版共享；平台差异集中在：
  - `lib/winps.js`：按 `process.platform` 分派到 `winps-win32.js`（PowerShell）或 `winps-darwin.js`（osascript/ditto）；
  - `server.js#openWindow`：Windows 用 Edge/Chrome `--app` 窗口；
  - `lib/store.js`：数据目录走 `%APPDATA%\fuyan`。
- `启动再捞我一下.vbs` / `.bat` → `tools/launch.ps1`；
- `tools/ensure-node.ps1`：找便携 Node；没有则按架构下载（x64 / ARM64）；
- `runtime\node\node.exe`：发布包自带，安装后不需要联网准备运行时；
- `tools/ps/*.ps1`：文件选择、zip、更新辅助；
- `assets/`：快捷方式/窗口图标。

## 构建步骤

1. 准备 Windows 便携 Node：把 `node-v22.11.0-win-x64.zip`（或 `win-arm64`）解压为
   `runtime\node\`，确认 `runtime\node\node.exe` 存在。
2. 程序目录应包含根目录的 `server.js`、`lib\`、`web\`、`tools\`、`assets\`、启动器、`version.json`、`package.json`。
3. 推荐使用仓库自带的跨平台 Python 脚本打包（macOS / Linux / Windows 均可，自动写入 ZIP UTF-8 文件名标志位）：
   ```bash
   python3 tools/build-release-zip.py
   ```
   （Windows 也可用 PowerShell `Compress-Archive` 把根目录内容而非外层目录压成 `zailao-v0.3.1.zip`。）不要在 macOS 上直接用系统 `zip` 命令或访达压缩，否则中文文件名缺少 UTF-8 标志位会导致 Windows 解压乱码；也不要包含 `data\`、`runtime` 以外的个人数据、`.git`、测试包。
4. 上传到 GitHub Release `v0.3.1`，资源名必须是 `zailao-v0.3.1.zip`（自动更新器按这个格式匹配）。
5. 发布前在 Windows 实机/虚拟机验证：
   - 双击 `启动再捞我一下.vbs`，进程无黑框，Edge 应用窗口打开；
   - 设置页数据目录为 `%APPDATA%\fuyan`；
   - 导入一个存档、阅读正文、刷题（快速/正常/多选）、关闭再开；
   - 退出后 `node.exe` 不残留；再次双击只开已有窗口（单实例）。

## 数据与升级

- `%APPDATA%\fuyan` 独立于程序目录，覆盖程序文件夹不会丢存档/批注/进度。
- 旧版把数据放在程序目录 `data\` 时，第一次启动会迁移到 `%APPDATA%\fuyan`。
- 自动更新只在**便携包**（存在 `runtime\node\node.exe`）且 Release 资源名匹配时可用；否则回退为浏览器下载。
