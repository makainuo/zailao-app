# 再捞我一下 · Android 课程版

需要 Android 8.0 或更新版本，以及可用的 Android System WebView。在「在线课程」中下载课程，或从「导入课程」选择 `.zip`、`.fuyan` 存档。下载后的正文、图片、题库和学习记录可离线使用。宽屏平板可同时显示目录和正文，窄屏可以点「目录」展开。

课程版使用与桌面版相同的 `fuyan/archive@1` 存档和正文运行时。刷题支持按主题筛选和重练错题。当前试用版的阅读位置、掌握标记和刷题记录保存在当前设备上。旧刷题版和课程版可同时安装。

## 构建

在仓库根目录准备 JDK 17、Gradle 8.5、Android SDK Platform 34 和 Build Tools 34.0.0，然后执行以下命令。

```powershell
gradle -p android assembleDebug
```

生成的试用安装包位于 `android/build/outputs/apk/debug/zailao-android-debug.apk`。
