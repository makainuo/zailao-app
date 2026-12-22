# 从 Android 0.5.6 到桌面端 · Windows 适配指南

2026-12-22 · 供接手 `windows` 分支的开发者和 Agent 使用。本文记录 Mac 0.5.6（build 19）的实现和实测结果。Windows 对照基线为 `d1464be`（0.4.4），下文是待移植和验收的工作，Windows 发布包尚未改版。

## 1. 先确定参考版本

- 视觉与交互以 [Android 源码](https://github.com/makainuo/zailao-app/tree/android-v0.5.6/android-release/src/main/java/com/zailao/courses) 和 [原始图片](https://github.com/makainuo/zailao-app/tree/android-v0.5.6/android-release/src/main/res/drawable-nodpi) 为准。固定标签 `android-v0.5.6`（`7fbb3ea`），单看 `android` 分支可能会读到较早的版本。可以在 Windows 工作树中执行 `git fetch origin tag android-v0.5.6`，用 `git show android-v0.5.6:android-release/src/main/java/com/zailao/courses/TabletHome.java` 查看。
- Windows 的 `server.js`、`lib/`、`web/`、`tools/` 在分支根目录。Mac 本地对应目录多一层 `app/`，下文省略它。表中的新模块名用于说明职责，Windows 0.4.4 尚未包含这些新文件。仅有 GitHub 仓库也可按下面的接口与验收条件实现。
- 保留 Windows 的 `tools/launch.ps1`、`tools/win-shell/`、`tools/ps/`、文档转换、`lib/install-update.js`、便携 Node 和 WebView2 启动与更新逻辑。沿用 `windows/dist/archives.json` 所指的在线清单和原数据目录。移植前用 `git status` 确认本地改动，再分下面几步提交。

## 2. 按页面逐步迁移

| 顺序 | Android 参考 | 在桌面实现的行为 |
|---|---|---|
| 1 · 全局框架 | MainActivity、TabletHome、Glass | `web/index.html` 和 `web/js/app.js` 管导航、前进后退、全局检索和滚动恢复。`desktop.js` 集中图标、外观和动画。路由异步加载带序号，快速切课时丢弃过期返回。 |
| 2 · 首页与课程 | TabletHome、CourseMorph、LiquidBar | `library.js` 放继续学习、学科卡、考试日期与在线更新。`course.js` 实现 `#/course/:id`，按题型、按课次、速查标签由存档提供。详情页保留返回入口，切换标签时保持所选项可见。 |
| 3 · 阅读 | Learning、ReadingStyle、AnswerSwitch、ComparisonTable | `reader.js` 管目录和 iframe，`reading-tools.js` 管单条/连续、上一条/下一条、掌握和关联题。`web/content/runtime.js` 负责正文内的答案切换。`figures.js` 支持插图放大、拖动和 Esc。表格独立横滚。 |
| 4 · 选区与批注 | SelectionBar | 鼠标拖选、触控长按分开处理。`notes.js` 支持独立高亮、批注、问答。保留 Windows 的悬停预览、`note-format.js` 和 Markdown、公式渲染依赖。 |
| 5 · 刷题与记录 | QuizChoice、Learning | `quiz.js` 判题原位更新，已选正确用实心勾，漏选用空心勾，错选用叉。`study.js` 提供 `#/practice`、`#/records` 和分课记录。关联练习写答题结果，单独保留常规刷题轮次。 |
| 6 · 偏好与更新 | ReadingStyle、GlassPrompt | `settings.js` 分通用、数据与备份、在线与更新。全局提供日间、夜间、类纸、跟随系统。字号行距同时作用于正文、题干与批注，和整窗缩放分开。 |

## 3. 窗口、动效与输入

按 WebView 实际 CSS 视口选断点。1440 × 900 的窗口在 180% 页面缩放下，网页只有约 800 × 500 的可用空间。按显示器分辨率选布局会让工具栏消失。

| 视口宽度 | 首页 | 阅读器 |
|---|---|---|
| ≥ 941 px | 展开文字侧栏 | 目录常驻，可收起、可拖动 |
| 761–940 px | 图标侧栏，提供提示和可访问名称 | 目录同上，拖动宽度限制在 200–520 px，另设上限为视口的 42% |
| 680–760 px | 图标侧栏 | 目录改抽屉，Windows 移植时检查关闭后的焦点 |
| ≤ 679 px | 底部导航，正文预留约 70 px | 抽屉和独立阅读工具栏，隐藏全局底栏 |

- `web/index.html` 在 Windows 基线上实际加载 `/css/macos.css?v=36`。先查网络请求，再改 `web/css/macos.base.css` 并同步实际样式表、更新资源版本。Mac 用 `python3 scripts/scale-ui.py` 生成 1 倍样式。Windows 需自行建立等效的复制或生成步骤。正文样式要在存档内联 CSS 后注入，外层 CSS 无法直接控制 iframe。
- `tools/win-shell/ZaiLaoShell.cs` 中在 `EnsureCoreWebView2Async` 后、首次 `core.Navigate` 前设置保存的 `ZoomFactor`，背景提前匹配主题。监听缩放变化，验证 Ctrl 加减、Ctrl+0、跨屏 DPI 和重启。不要再叠加 CSS zoom。启动缩放延迟一帧会导致先小后大。
- `MotionKit` 的节奏可以用 Web Animations 实现。按压约 90 ms，卡片进入 245 ms，标签滑动 345 ms，课程图标和标题共享过渡 405 ms。先记起点矩形，新页面排版后计算末端，用反向位移和缩放回到原位。鼠标高光取指针相对坐标。系统减少动态效果时直接落到终态，任何导航和写入都不能等待动画结束。
- 把目录与底栏放在正文 iframe 外。主内容独立滚动，固定控件下面为最后一行留空间。快捷键先判断输入框、文本选区、弹窗、搜索和抽屉，中文输入法组词时不触发答题。Esc 先关闭最上层。Windows 采用 Ctrl 快捷键并检查浏览器默认动作。

### 3.1 桌面细节修正与验收（2026-12-22）

以下三项已在 Mac 0.5.6 上验证。移植到 Windows 时，在 WebView2 中按同样的操作复测。

#### 首页两个导入按钮等宽等高

「导入存档」多了一个加号，按内容排版时会比「导入资料」宽。在 `web/css/macos.base.css` 中给 `.head-actions` 设置 `display: grid` 和 `grid-template-columns: repeat(2, 1fr)`。两列随较宽的按钮一起伸缩，共用按钮高度，保留加号和主次配色。窄窗允许整组换到标题下方。

验收时比较 `#btn-convert` 与 `#btn-import-open` 的 `offsetWidth`、`offsetHeight`，检查图标和文字是否完整。Mac 端用 Chromium 在 390、478、655、760、800、941、1238、1422 CSS px 下测得两者尺寸均一致。

#### 全屏切换只调整一次正文

复现时的页面缩放始终是 180%。标题栏先改变可用高度，随后窗口变宽，目录又开始过渡，阅读框还会被脚本临时固定到整数像素宽度。排查时分别记录原生窗口大小、外层页面和正文 iframe 的 `innerWidth/innerHeight`，区分真实尺寸变化和脚本派发的 `resize`。

- **窗口外壳**　Mac 在切换开始时暂时关闭容器的 `autoresizesSubviews`，到 `windowDidResize` 再让 WKWebView 一次填满容器。切换完成、失败或取消也要恢复自动布局。Windows 基线的 `ZaiLaoShell.cs` 已用 `DockStyle.Fill`。优先让停靠布局管理尺寸，避免在每次 `Resize` 中同时写控件宽高和 `ZoomFactor`。若仍有中间帧，只合并窗口状态切换期间的重复调整，普通拖动窗口仍应实时响应。
- **目录与正文**　用 `min(var(--side-w), 42vw)` 同步限制目录宽度和 `flex-basis`。仅手动收放目录时启用 `.switching` 过渡，窗口尺寸变化时移除它。`sidebar-resize.js` 不再把过渡中的宽度写回。临时固定 iframe 宽度、模拟滚动的重绘措施只用于手动拖动分隔线。

验收时打开 `#/read/neurology?s=sec-terms&el=T04`，分别从窄窗和宽窗进入全屏再退出。Windows 另测最大化与还原。目标是每个方向各完成一次可见的正文调整，窗口动画结束后文字不再跳动。再检查手动收放、拖动目录及阅读位置。Mac 在 180% 下从 1180 × 800 和 2228 × 1347 切到 2560 × 1440 再返回，外层页面与正文每个方向各记录到一次尺寸变化。

#### 章节与条目编号共用高对比配色

神经系统 2.1.2 中，Horner syndrome 前的「04」曾出现蓝底蓝字。阅读样式只覆盖了文字颜色，沿用了存档自带的深蓝底。应在存档样式之后加载的 `web/content/reading.css` 中同时指定前景和背景，保留正文节点与批注锚点。

```css
html:root .study-entry .entry-no,
html:root .chapter-title > b {
  background: var(--fy-primary);
  color: var(--fy-primary-ink);
}
```

验收时在正文 iframe 内用 `getComputedStyle` 检查「04」和章节编号，逐主题核对实际文字与底色的对比度，目标至少 4.5∶1。Mac 端抽取了该存档全部 137 个编号，日间、夜间、类纸分别为 6.09∶1、7.99∶1、6.39∶1。

## 4. 复习数据的兼容约定

### 课程与阅读

1. 在 `lib/course-index.js` 读取可选的 `content.json`（`fuyan/content@1`）。只向前端传 `panes` 和 `groups` 的目录投影。按 `groups[id].ids` 引用 `blocks`，保留 `direct`、`masterKey`、去重的 `questions`。遇到重复 ID、缺块、引用错误或坏 JSON 时回退 `manifest.nav`，不要改用户文件。正文仍加载课程原始 HTML。
2. 神经系统 2.0.2 有旧式折叠块，2.1.0 使用 `section > article`，2.1.1 使用 `.study-entry`。2.1.1 的 JSON 顺序和正文顺序可能不同。目录按分组配置，上一篇/下一篇按正文节点排列，二者通过稳定 ID 连接。用 `#/read/neurology?s=sec-terms&el=T01` 测试直达。2.1.1 样本有 126 个条目，其中 32 组双版本答案。只有确实成对的内容才显示「帮我理解 / 考场背诵」，逐块切换，避免隐藏无配对内容。
3. 先解析显式链接或书签，再尝试已保存的正文位置。除章节和块 ID 外，记录当前可见文本的位置（`read.point`）。展开对应内容、等待排版、按文字重新测量后滚动，失败再用旧偏移。收放或拖动侧栏、切字号和切单条模式同样处理。恢复完成前暂停自动保存，否则会把页首写回。重置阅读位置应清掉新旧位置字段，保留书签。
4. 取消高亮时，只删除没有其他内容的纯高亮。含文字或 AI 问答的标注保留，用下划线提示。选区落在重叠标注内时优先定位包含它的最短范围。更新后先按 [跨版本批注策略](https://github.com/makainuo/zailao-app/blob/master/docs/archive-update-annotation-policy.md) 复核锚点，不用数组序号迁移。

### 刷题、统计和在线更新

- 课程列表的摘要只读。筛出当前题库仍存在的题号，仅 `quiz.records[qid].ok` 为布尔值时算已练。草稿、过期 ID、空轮次不计入。不要为了预览课程触发批注迁移或更改时间戳。
- `web/js/api.js` 在请求入队时复制进度，按课程串行提交，切到记录页前等写入完成。取消掌握或清空错误时用完整替换对应子表的语义，递归合并会让删除项复活。关闭窗口先请求页面结束会话，等待写入完成再停服务。Mac 设了 2 秒超时，Windows 可在 FormClosing 中做带重入保护的异步关闭。
- 在线下载确认时传 `expected = { id, version, previous }`，服务端解包到临时位置后核对课程 ID、目标版本和当前本地版本。先备份、再替换，失败恢复。测试取消、Esc、重复点击、并发改版、快照失败和同版本重复下载。课程包不能覆盖 `user/`。软件更新入口沿用 Windows 自己的发布源。

## 5. Windows 验收步骤

在 `windows` 分支根目录使用 PowerShell 和 Node 24。准备脱敏的测试课程目录，目录下直接放各课程 ID 文件夹。下面用独立数据目录和端口运行，避免误写已启动的正式服务。测试夹具至少包含 `reader` 场景需要的 `infectious`（传染病学），结构化场景另放对应版本的神经系统。

```powershell
$fixture = Read-Host '输入脱敏 archives 目录的完整路径'
if (!(Test-Path -LiteralPath (Join-Path $fixture 'infectious') -PathType Container)) { throw '目录无效' }
$oldData = $env:FUYAN_DATA
$testData = Join-Path $env:TEMP ("zailao-e2e-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $testData | Out-Null
Copy-Item -LiteralPath $fixture -Destination (Join-Path $testData 'archives') -Recurse
$env:FUYAN_DATA = $testData
$base = 'http://127.0.0.1:5648'
$server = $null
try {
    node tools/test-review.cjs
    if ($LASTEXITCODE) { throw '解析器测试失败' }
    $server = Start-Process node -ArgumentList 'server.js','--port','5648','--no-open' -PassThru
    $health = $null
    for ($i = 0; $i -lt 40; $i++) {
        if ($server.HasExited) { throw '测试服务已退出' }
        try { $health = Invoke-RestMethod "$base/api/health" -TimeoutSec 1; break }
        catch { Start-Sleep -Milliseconds 250 }
    }
    if ($health.pid -ne $server.Id -or $health.dataDir -ne $testData) { throw '服务或数据目录不匹配' }
    node tools/e2e.mjs reader --url $base
    if ($LASTEXITCODE) { throw '阅读测试失败' }
} finally {
    if ($server -and !$server.HasExited) { $server.Kill(); $server.WaitForExit() }
    $env:FUYAN_DATA = $oldData
    Write-Host "测试副本位于 $testData"
}
```

- 用现有 `web/js/e2e.js` 继续跑 `quiz`、`quizmodes`、`search`。新增 `desktop` 和 `structured` 场景后再调用这两个名称。测试不要携带真实密钥或调用付费 AI。检查完清理临时副本。
- 测 679/680、760/761、940/941 px 两侧，另测 478 × 311、800 × 500 和宽屏。检查正文横向溢出、底栏遮字、最后一条能否点击、浮层点击穿透、题号栏和弹窗是否超出视口。检查亮色、暗色、类纸及系统减少动态效果。
- 导航至 T01，滚至中段，连续收放目录并放大字号，对比同一行的纵向坐标。再切 T02、返回、关闭重开。核对取消高亮后文字仍在，关联练习不挤掉普通轮次。用旧存档检查选区、批注预览和公式显示。
- Mac 首轮验证为 WKWebView 默认 20 场景 130 项通过，神经系统 2.1.0、2.1.1 各 15 项通过，Chromium 18 种页面状态 × 13 种尺寸未发现所测越界。第 3.1 节修正后，在 180% 缩放下复测 `desktop`、`structured`、`toc`、`reader`，分别通过 10、16、9、21 项，共 56 项。离屏 WebView 可能暂停动画时钟，终态测试和真实过渡要分开跑。Windows 应当用真实 WebView2 再验首帧、跨屏、触控板、中文输入和退出保存。
- 打包前检查 `tools/win-shell/build-shell.ps1` 的 WebView2 依赖，准备 `runtime/node/node.exe` 后执行 `python tools/build-release-zip.py`。在干净目录解包试启动，再测试覆盖升级。发布版本号、在线清单与发布包属于单独的发布步骤。
