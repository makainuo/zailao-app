# 再捞我一下 · Android

> 原生 Android 刷题版。课程内容与题库随仓库存档同步，刷题记录、批注和学习进度保存在设备本地。

## 版本

- **应用版本**：3.3（`versionCode 18`）
- **最新 Android 发布**：[android-v0.4.1](https://github.com/makainuo/zailao-app/releases/tag/android-v0.4.1) · [下载 APK](https://github.com/makainuo/zailao-app/releases/download/android-v0.4.1/zailao-android-v0.4.1.apk)
- **Windows 桌面版**：切到 [`windows`](https://github.com/makainuo/zailao-app/tree/windows) 分支（发布标签 `v*`）

## 源码结构

```
app/                 Kotlin / Jetpack Compose Android 应用
题库/                课程题库与解析
releases/shuati.apk  随仓库保留的 APK
gradle/              Gradle wrapper
version.json         Android 内容/构建版本
```

## 构建

```bash
./gradlew assembleDebug       # 调试包
./gradlew assembleRelease     # 发布包（需要本地 keystore 配置）
```

Android Studio 直接打开仓库根目录即可。签名密钥、`local.properties` 和构建产物不入库。

## 发布约定

- Android 分支只放 Android 工程和 APK 相关文件，不再包含 Windows 的 `fuyan/` 目录；
- Android 发布使用 `android-v*` 标签，例如 `android-v0.4.1`；
- Windows 发布使用 `v*` 标签，在 `windows` 分支维护；
- `master` 是整理前的兼容分支，保留旧链接与历史，不作为新的开发分支。

## 存档更新与批注

存档更新后旧批注的处理约定见 master 的 [跨版本批注策略](https://github.com/makainuo/zailao-app/blob/master/docs/archive-update-annotation-policy.md)。

## 与 Windows 版的关系

两个版本共享课程存档格式和内容规范，但应用外壳、构建方式和发布包独立：

- Android：Kotlin / Compose 原生应用；
- Windows：`windows` 分支中的 Node + Web 桌面版；
- 课程存档仍按原有机制同步，用户批注和进度互不影响。
