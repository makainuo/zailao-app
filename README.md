# 再捞我一下 · Windows 0.4.4

> 一个「外壳 + 存档」式的复习软件：软件负责阅读、检索、刷题、批注、问 AI；**存档**承载一门课的内容与题库。
> 换课 = 换存档，不用改代码。

- 现成存档：**传染病学**（196 题）、**消化系统**（63 题）、**心血管系统**（217 题）、**泌尿系统**（162 题）
- 来源：好友的 [shauti-app](https://github.com/Cheakerion/shauti-app)（Kotlin/Compose 刷题 App）+ 两份复习站的内容与视觉

### 已发布

| 内容 | 地址 |
|---|---|
| Windows 分支 | https://github.com/makainuo/zailao-app/tree/windows |
| Android 分支 | https://github.com/makainuo/zailao-app/tree/android |
| 上游（同步 / PR） | https://github.com/Cheakerion/shauti-app |
| 软件下载 | [GitHub Releases v0.4.4](https://github.com/makainuo/zailao-app/releases/tag/v0.4.4) |
| 在线存档清单 | `https://cdn.jsdelivr.net/gh/makainuo/zailao-app@windows/dist/archives.json` |
| 更新源 | 仓库 `makainuo/zailao-app` · 分支 `windows` · 路径空（分支根） |

> **桌面界面改版参考**　[Android 0.5.6 桌面适配经验与 Windows 验收清单](docs/ANDROID-TO-DESKTOP.md)

> **存档更新后旧批注怎么处理**：见 master 的 [跨版本批注策略](https://github.com/makainuo/zailao-app/blob/master/docs/archive-update-annotation-policy.md)。
>
> 约定：Windows 改动先推 `makainuo/zailao-app` 的 `windows` 分支（软件更新、在线存档、存档包下载都走这里）；
> 需要给上游时再同步到 `Cheakerion/shauti-app`，不再走 fork。

---

## 一、怎么跑起来

**双击桌面图标「再捞我一下」**（或开始菜单里的同名图标）。

- 桌面 / 开始菜单快捷方式已在安装时创建；图标是 `assets\icon.ico`。
- 快捷方式调用 `启动再捞我一下.vbs`：**不弹黑框**，直接起服务并打开应用窗口；
- 已经在运行时，再双击只会把已有窗口调到前面（单实例），不会开第二个服务；
- 想看日志/排错时，改用 `启动再捞我一下.bat`（带控制台）。

它会：
1. 启动本地服务（`127.0.0.1:5279`，端口被占会自动往后退）；
2. 用 Edge 的「应用窗口」打开界面（没有地址栏/标签页，像一个独立软件）；
3. 数据放在 `%APPDATA%\fuyan\`；「设置 → 退出软件」可以关掉服务。

命令行也可以：

```powershell
node server.js                 # 打开界面
node server.js --no-open       # 只起服务，自己开浏览器
node server.js --port 5300     # 指定端口
```

> **新安装默认配置**：在线存档清单和软件更新源已预填（`makainuo/zailao-app` · `windows` · 分支根），打开首页就能看到作者发布的在线存档；API Key 仍然留空，需要自己填或通过环境变量提供。
> 旧版本用户第一次启动新版时会自动补上这两个空字段，不会覆盖你已填的自定义地址。

> 不需要 npm install：整个程序零第三方依赖，只用 Node 自带模块。
> **开箱即用**：完整 Windows 发布包自带便携 Node，解压后双击即可，首次启动也不需要联网下载运行环境。
> 从源码启动时，程序会自动检测并补齐运行环境；首次下载需要联网，无需安装到系统或配置 PATH。
> 兼容已有 Node 18+，也支持用 `FUYAN_NODE` 指向已有的 node.exe。

---

## 二、现在能做什么

| 能力 | 说明 |
|---|---|
| **存档库** | 导入（本地 .zip / 链接 / GitHub 在线存档）、删除、导出、发布到网盘（作者通道） |
| **导入资料** | 直接选择 Word、PPT、Markdown、纯文本或 HTML，自动识别题目，并保留讲义或原文供阅读 |
| **阅读** | 存档自带原站样式与排版；按大章节跳转、滚动联动、阅读位置记忆、深浅色；左侧目录可展开到小节，点小节直达；左上角 ←/→ 前进后退（Alt+←/→） |
| **书签** | 阅读页右上角「🔖 书签」在当前位置加书签；左侧进度栏出现圆点，左键跳转、右键删除，数量不限 |
| **全站搜索** | `Ctrl+K`：章节 / 小标题 / 题目 / 批注一起搜，点结果直达对应文段（不是章节开头） |
| **刷题** | 顺序/随机 · 快速/正常/背题 · 全部/未做/做错/已做/收藏 · 专题/标签筛选 · 模拟卷 30 题 · 题号面板 · 断点续刷 · 完成页 |
| **批注** | 鼠标拖选/双击选词 → 「批注 / 问 DeepSeek / 站内查」；长按选句只给触摸/手写笔，鼠标拖选不再被抢；气泡跟随滚动、贴边自动翻转；批注永远贴在原文位置；管理页统一查看/定位/删除；正文里点高亮也能看/改/删；**同一段文字只有一条批注**，再编辑就是改这一条 |
| **问 DeepSeek** | 选区提问直接解释这个概念（不再套考试语境），流式回答自动存成批注；**同一个词再点开就是原来的对话，追问接在后面**；抽屉右上角「记录」能看到全部历史对话，关掉软件也在 |
| **GitHub 在线存档** | 设置里填 `archives.json` 地址，存档库直接列出作者发布的存档，点一下下载导入 |
| **AI 门禁** | 没配 DeepSeek Key 时，点「问 AI」会弹引导（DeepSeek 官方没有扫码登录，只能填 Key） |
| **软件更新** | 设置里填 GitHub 仓库（owner/repo），启动时自动比对 `version.json`；Windows 便携版可下载并重启更新 |

刷题语义（0.3.1）：

- **快速（点即判）**：单选/判断点选项立即判，但**不再自动跳下一题**；手动点「下一题 →」。
- **正常（先选再提交）**：点选项只是选中，选项还能改；点「提交答案」才判对错、出解析。
- **多选题**：两种模式都要选完再提交，不会再点第一个选项就出答案。
- **错题**：答错就进「做错」列表，做对不移除；「重做做错」保留记录只重置进度；「重设」可勾选同时清空本题型错题标记；「清除」真正写盘。
- 会话按「存档 × 题型」独立存，杀进程重进还在。

---

### 导入自己的复习资料

首页点「导入资料 → 选择文件」，直接选择 Word、PPT、Markdown、纯文本或 HTML。软件会保留可提取的原文，并把识别到的题目按题型放进复习工作台。带有可确认答案的题可进入刷题模式，缺少答案或题目结构不明确时可以回看原文。PDF 和扫描图片目前需要先转成可编辑文档。

### JSON 接口（用于程序或工具）

现有 JSON 资料仍可导入。格式版本为 `zailao-review@1`，课程名用 `title`，题型区块放在 `sections`。每个区块包含题型 `type` 和题目数组 `questions`。只写已有的题型即可，空题型不会显示。每题填 `stem`（题干）和 `answer`（答案），可加 `english`（英文）和 `explanation`（解析）。

| 题型 | `type` | 写法 |
|---|---|---|
| 单选题 | `single` | `options` 为选项文本数组，`answer` 是一个字母，如 `"B"` |
| 多选题 | `multi` | `options` 为选项文本数组，`answer` 是至少两个不同字母，如 `["A", "C"]` |
| 名词解释 | `explain` | `answer` 为定义文本 |
| 简答题 | `short` | `answer` 为参考答案文本 |
| 病例分析 | `case` | `answer` 为参考答案文本，可用 `caseText` 单独填写病例材料 |
| 填空题 | `fill` | `answer` 可按空的顺序填文本数组，也可填写一段答案文本 |

点击「选择文件」导入后，展板会按题型显示。点击题目可展开答案，也可以从存档库进入刷题。有人或 AI 从课件整理考点时，可以直接交付这个 JSON，前端排版由软件负责。模板见 [JSON 模板](web/content/review-template.json)。


## 二点五、Windows 版结构

- **共享核心**：`server.js`、`lib/`、`web/` 与 macOS 版保持一致；零 npm 依赖，只用 Node 自带模块。
- **Windows 外壳**：`启动再捞我一下.vbs` → `tools/launch.ps1` → 便携 Node 起本地服务 → 用 Edge「应用窗口」打开界面（无地址栏，像独立软件）。
- **平台桥**：`lib/winps.js` 在 Windows 用 `lib/winps-win32.js`（PowerShell 文件对话框 / zip / 更新），macOS 用 `lib/winps-darwin.js`（osascript / ditto）。
- **运行环境**：发布包带 `runtime\node\node.exe`；源码启动时 `tools/ensure-node.ps1` 会按 x64/ARM64 自动下载。
- **数据**：`%APPDATA%\fuyan`，升级只替换程序目录，不碰存档/批注/进度。

## 三、目录

```
.
├─ 启动再捞我一下.vbs            # 桌面图标调用它：无黑框启动
├─ 启动再捞我一下.bat            # 排错用：带控制台
├─ assets/icon.ico         # 应用图标（tools/make_icon.py 生成）
├─ server.js               # HTTP 服务 + API
├─ lib/                    # store / archive / ai / backup / update / winps-* / docconvert
├─ web/                    # 前端（原生 ES modules，无构建）
│  ├─ index.html  css/app.css
│  ├─ js/                  # app/library/reader/quiz/notes/search/settings/ai/e2e
│  └─ content/             # 注入存档文档的 runtime.js 与 overlay.css
├─ tools/
│  ├─ build_archive.py     # 复习站 HTML → 存档
│  ├─ make-catalog.mjs     # 生成 GitHub 在线存档清单 archives.json
│  ├─ make_icon.py         # 生成应用图标
│  ├─ e2e.mjs              # 无头 Edge 端到端测试
│  └─ ps/*.ps1             # 系统对话框 / zip 压缩解压
└─ docs/                   # 架构、存档格式、发布与分发、待办
```

**用户数据不在程序目录里**（换新版本时整个文件夹替换也不会丢）：

```
%APPDATA%\fuyan\                 # Windows；可用环境变量 FUYAN_DATA 改
├─ config.json                   # AI / 网盘 / 更新源 / 外观
├─ archives/<id>/                # 存档：manifest.json + content.html + questions.json
└─ user/<id>/                    # 批注 annotations.json、对话 ai-threads.json、进度 progress.json
```

> 从旧版本升级：程序目录里的 `data/` 会在第一次启动时自动整份搬到 `%APPDATA%\fuyan`，旧目录原样留着当备份，可以手动删。

```

---

## 四、界面

![存档库](docs/screens/01-library.png)

![阅读（消化系统存档）](docs/screens/02-reader.png)

![刷题（答错后展示解析）](docs/screens/03-quiz.png)

---

## 五、账号与密钥

- **DeepSeek**：默认读取本机 `~/.dsh/.credentials.yaml` 里的 `DEEPSEEK_API_KEY`（当前账号扣费）；也可以在「设置」里填自己的 Key。Key 只在本地服务端使用，前端拿不到。

---

## 六、自测

Windows 版与 macOS 共享 `web/` 里的同一套 `?e2e=` 页面内场景（`reader`、`quiz`、`quizmodes`、`bookmark`、`reader` 等）。在 Edge/Chromium 里打开：

```text
http://127.0.0.1:5279/?e2e=quizmodes
```

页面底部会输出逐项结果。Windows 外壳相关（VBS 启动、Edge 应用窗口、PowerShell 文件对话框、便携 Node）需要在 Windows 实机/虚拟机上手动验证；不要用 `/tmp` 或测试包覆盖真实 `%APPDATA%\fuyan` 数据。

---

## 七、已知限制（测试版）

1. **Windows 外壳**：v0.4.3 起使用内置 WebView2 桌面窗口；本地仍由 Node 服务提供界面，发布包自带运行环境。
2. **要联网才能问 AI**；DeepSeek 目前没有公开的「联网搜索 API」，所以回答基于模型知识 + 你选中的原文，不是实时网页检索（待办里有方案）。
3. 批注锚点用「全文文字偏移 + 原文」。存档内容大改后个别批注可能失效，会标成「原文已变，位置失效」，可在批注页删除。
4. 手机/平板没适配（PC 优先）；分屏窄窗口能用但不算好看。
5. 存档只支持本软件自己的格式（`fuyan/archive@1`），好友 App 的 Markdown 题库还没接入导入。

---

## 八、下一步

见 [`docs/TODO.md`](docs/TODO.md)：打包 exe、GitHub 自动更新、Markdown 题库导入、联网搜索、手机端、商用需要的账号与授权……都在里面。

发布给别人用的完整流程见 [`docs/发布与分发.md`](docs/发布与分发.md)：GitHub Release 放软件与存档包、`archives.json` 清单、网盘只作作者通道。

## 名称、图标与 Windows 启动

- 名称为「再捞我一下」，Logo 是被漏勺托起的蓝紫小人。设计说明见 [品牌说明](docs/brand.md)。
- 解压到固定目录后，可执行 `powershell -NoProfile -ExecutionPolicy Bypass -File tools/create-shortcuts.ps1` 创建桌面和开始菜单快捷方式；之后不要单独移动程序目录。
- 优先使用程序目录的 `runtime/node/node.exe`，再查系统 Node；缺失或版本过旧时自动下载便携运行环境。
- 默认以保留标题栏的普通最大化窗口打开；Edge 已运行时也会补做最大化。
- 任务栏使用独立应用标识 `ZaiLao.App`，从 12 尺寸 ICO 资源加载图标。
- `%APPDATA%/fuyan`、`fuyan/archive@1` 和内部 API 保留，旧课程及学习数据继续兼容。
- 仓库计划更名为 `zailao-app`；改名和更新地址迁移流程见 [迁移说明](docs/rename-repository.md)。
