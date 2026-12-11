# 再捞我一下 · Android 课程版

需要 Android 8.0 或更新版本，以及可用的 Android System WebView。在「在线课程」中下载课程，或从「导入课程」选择 `.zip`、`.fuyan` 存档。首页的「继续学习」可以恢复上次的正文位置或刷题会话。

已下载课程支持离线全文搜索，可跳到正文段落或题目。手机可以展开多级目录，宽屏平板可以并排查看目录与正文。阅读外观支持日间、纸色、夜间和字号、行距调整。

刷题提供标准、快速和背题三种模式，并支持按已做状态、题型、主题和标签筛选。可以收藏题目、重练错题、通过题号面板跳题。阅读位置、掌握标记和刷题记录按设备保存。

课程版使用与桌面版相同的 `fuyan/archive@1` 存档和正文运行时。安装 v0.2.0 可以从课程版 v0.1.0 就地升级。旧「刷题」应用使用独立的应用 ID。

## 构建

在仓库根目录准备 JDK 17、Gradle 8.5、Android SDK Platform 34 和 Build Tools 34.0.0，然后执行以下命令。

```powershell
gradle -p android assembleDebug
```

生成的试用安装包位于 `android/build/outputs/apk/debug/zailao-android-debug.apk`。
