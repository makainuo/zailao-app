# 再捞我一下 · ZaiLao

本地优先的医学课程复习工具，目前有两个独立版本，分别放在两个分支维护：

| 版本 | 分支 | 最新发布 | 说明 |
|---|---|---|---|
| **Windows 桌面版** | [`windows`](https://github.com/makainuo/zailao-app/tree/windows) | [v0.4.4](https://github.com/makainuo/zailao-app/releases/tag/v0.4.4) | Node + WebView2 桌面窗口，阅读 / 刷题 / 批注 / 更新 |
| **Android 版** | [`android`](https://github.com/makainuo/zailao-app/tree/android) | [android-v0.4.1](https://github.com/makainuo/zailao-app/releases/tag/android-v0.4.1) | Kotlin / Jetpack Compose 原生刷题应用 |

## 分支约定

- `windows`：Windows 工程位于**分支根目录**，发布标签用 `v*`（如 `v0.4.4`）；
- `android`：Android 工程位于**分支根目录**，发布标签用 `android-v*`（如 `android-v0.4.1`）；
- `master`：整理前的合并布局，**仅用于兼容旧链接和历史**。旧版 Windows 的更新源、在线存档地址仍指向 `master/fuyan/`，请不要删除或移动这里的内容；
- 新功能请直接改对应分支，不要继续在 `master` 上混写两个版本。

## 跨版本批注策略

存档更新后旧批注如何处理（keep / detach / quote+context 恢复 / 失效标记 / 验收清单）：
[`docs/archive-update-annotation-policy.md`](docs/archive-update-annotation-policy.md)

Windows 和 Android 的实现都应对齐这份约定；它也是 Mac 本地版踩坑后的整理。

## 发布查找

- Windows：<https://github.com/makainuo/zailao-app/releases?q=v>
- Android：<https://github.com/makainuo/zailao-app/releases?q=android-v>

课程存档格式、用户数据目录和存档同步机制在两个版本间保持兼容；软件外壳与发布包互相独立。
