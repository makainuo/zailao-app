# 存档更新与批注锚定策略（跨版本约定）

> 适用：Windows、Android，以及未来其他读同一套存档格式的客户端。
> 目的：存档更新后，旧批注不要整批消失、不要错位到别的段落，也不要被静默删除。
> 本文是**策略与验收标准**，不是某个平台的实现代码；各端可以按自己的数据结构实现，但对用户的行为应一致。

---

## 0. 一句话原则

**批注属于用户，不属于某一次存档版本。**

存档更新时：

1. 不能删用户批注；
2. 能可靠找到原文的，恢复并写回新位置；
3. 找不到或不够确定的，标记为「原文已变，位置失效」，保留内容可读；
4. 不要为了“看起来没有丢失”而把批注强行贴到相似但错误的段落。

---

## 1. 批注的数据模型

一条批注至少需要：

```json
{
  "id": "a_xxx",
  "kind": "ai | note",
  "anchor": {
    "start": 12345,
    "end": 12350,
    "quote": "原文中被选中的文字",
    "prefix": "选中文字前面约 24 字",
    "suffix": "选中文字后面约 24 字"
  },
  "quote": "原文中被选中的文字",
  "note": "用户自己的批注",
  "section": "A2 · 心力衰竭",
  "detached": false
}
```

约定：

- `start/end` 是**当前内容全文纯文本中的偏移**，不是 HTML 字节偏移；
- JS / Kotlin 的字符串偏移是 UTF-16 code unit；Python 等按 Unicode code point 计算时必须显式换算；
- `quote` 是恢复时的主要证据，`prefix/suffix` 用来消歧；
- 已失效时增加：

```json
{
  "detached": true,
  "_orphan": true,
  "detachReason": "archive-rewritten | archive-update-unmatched",
  "detachedAt": "2026-12-10T20:13:11+08:00"
}
```

恢复后清除 `detached/_orphan/detachReason/detachedAt`，并记录：

```json
{
  "recoveredAt": "2026-12-10T21:37:37+08:00",
  "recoveredBy": "quote+context+section"
}
```

**不要删除批注行。** 失效批注仍然要在“批注 → 失效”里可读，也要允许用户手动删除。

---

## 2. 先判断这次更新属于哪一种

每个用户在本地维护一份内容基线：

```json
{
  "schema": "fuyan/content-state@1",
  "archiveId": "cardiovascular",
  "hash": "sha1",
  "text": "完整纯文本快照",
  "chars": 65020,
  "version": "4.1.1",
  "updatedAt": "2026-12-10T20:13:11+08:00"
}
```

每次打开存档或导入新版本后比较：

| 情况 | 判定 | 处理 |
|---|---|---|
| 纯文本 hash 相同（只有 CSS/样式变化） | 没变 | 什么都不做 |
| 新文本包含旧文本，或旧文本块保留 ≥ 95% | **keep** | 保留全部批注；运行时按 quote 重新定位 |
| 旧文本保留 < 95%，或新内容不足旧内容一半 | **detach** | 旧批注先标记失效，再按第 4 节尝试恢复 |
| 无法判断/基线缺失 | 保守 | 先建立基线，不要无提示地批量删除或批量改 anchor |

> 95% 是工程默认值，可按存档类型调整。检测应按**文本块**（例如按换行切、≥16 字）统计，而不是只比整篇字符数；插入新章节不应误判成大改。

---

## 3. keep / detach 之后的流程

### keep

- 不要改 `annotations.json` 里的旧 anchor；
- 正文渲染时用 `quote + context` 找新位置；
- 找到后把新 `start/end/prefix/suffix` 写回，供点击、高亮和下次打开使用；
- 找不到的单独按第 4 节处理，不要因为一条失败就把全部标记失效。

### detach

1. 先备份 `annotations.json`（或数据库表）；
2. 给旧批注加 `detached` 等字段；
3. 按第 4 节逐条尝试恢复；
4. 记录恢复/失败数量，供 UI 和日志展示；
5. 新加的批注不受影响，正常定位。

**注意**：不要反复执行 detach。恢复完成后当前内容基线已经是最新版本，下一次打开应保持稳定。

---

## 4. 恢复算法（推荐实现）

### 4.1 找候选位置

按优先级：

1. 在当前纯文本中精确查找 `anchor.quote`；
2. 精确找不到时，做**空白/标点容忍**查找（例如原文有 `PVR 尚可逆（…）`，新文有 `PVR 尚可逆 （…）`），但恢复后的 `quote` 要写成**实际匹配到的子串**；
3. 每个候选位置取前后约 24 字，与旧 `prefix/suffix` 做归一化相似度比较。

### 4.2 打分与消歧

```text
score = (prefix相似度 + suffix相似度) / 2
```

建议：

- `score < 0.70`：不恢复；
- 有多个候选且第一名与第二名差距 `margin < 0.10`：不恢复，避免贴错；
- 候选必须落在原 `section` 对应的正文区间（用主标题 `A1/A2/...` 的区间判断），否则降级；
- 同一 `quote` 多次出现时，上下文分数优先，必要时再看与原 offset 的距离；**不要只看 offset**。

### 4.3 写回

```text
anchor.start = 新起点
anchor.end = 新起点 + 实际 quote 长度
anchor.quote = 实际子串
anchor.prefix = 新起点前 24 字
anchor.suffix = 新终点后 24 字
清除 detached/_orphan/detachReason/detachedAt
记录 recoveredAt / recoveredBy
```

写回后用以下断言自检：

```text
currentText.slice(anchor.start, anchor.end) === anchor.quote
```

### 4.4 找不到时

- 保持 `detached: true`；
- 建议 `detachReason: "archive-update-unmatched"`；
- 不要把它挂到相似度低的候选上；
- UI 显示「原文已变，位置失效」，内容仍可读、可复制、可删除。

---

## 5. 这个项目的实际约定（重要）

这是经历过一次心血管存档大改后形成的项目约定，Windows / Android 应尽量保持一致：

- **A1–A4 主线**：旧批注优先按 `quote + 24 字上下文 + section 区间` 恢复；只要原文仍在，就应该恢复正文高亮。
- **名解 / 简答 / 病例等主观题区块**：不强行恢复。内容可能被重写或重组，宁可保留在「失效」里，也不要贴错位置；除非用户明确要求逐条核对。
- 处于「未 detached 但 offset 已经不对」的批注，也要按同一套算法重新校准；不要只处理 detached 的。
- 每次恢复前留备份，恢复后报告恢复数、失败数、按 section 的分布。

### 案例记录（2026-12-10，心血管 4.1.1）

- 更新判定：`rewritten`，旧文本块保留率约 **0.923**；
- 原有 **61** 条批注：**49** 条被 detach，12 条仍 active 但 offset 已错位；
- 按上述方法：
  - **A1–A4 共 29 条恢复**（A1 3 / A2 15 / A3 4 / A4 7）；
  - 12 条 active 错位批注一并校准（其中包括一处空白差异的 `PVR 尚可逆 （…）`）；
  - **20 条旧主观题批注保持失效**（病例 8 / 简答 6 / 名解 5 / 02 名解 1）；
- 校验：所有 active anchor 都满足 `text[start:end] === quote`，重新打开阅读器没有再触发 detach。

这个案例说明：**“内容没变”不等于“offset 没变”**；要按 quote/上下文恢复，而不是直接沿用旧 offset。

---

## 6. UI 建议

- 失效批注：显示「原文已变，位置失效」，提供“重新尝试定位”（可只对单条/批量）；
- 恢复成功：正文高亮、点击跳转、批注详情正常；
- 更新提示：告诉用户“本次更新恢复了 N 条批注，M 条仍失效”，不要静默处理；
- 不要自动删除，也不要自动打开大量弹窗；
- 如果用户手动编辑了批注内容，保留其新内容，只调整 anchor。

---

## 7. 各端实现提示

### Windows

- 数据在 `%APPDATA%\fuyan`；
- 已有 Node `store.js` 的 `content-state` / `annotations` 结构可以直接复用本文；
- 前端 `renderNotes()` / `focusNote()` 应使用恢复后的 anchor；
- 修改后至少验证：打开阅读器、点击高亮、关闭重开不再 detach。

### Android

- 如果数据在 Room / DataStore，保留等价的 `start/end/quote/prefix/suffix` 字段；
- Kotlin 字符串偏移是 UTF-16，和 JS 一致；若使用 Python 脚本处理导出数据，先换算；
- 实现同样的 `keep/detach` 与 `quote+context` 恢复；
- 更新导入后提供“失效批注”入口，不要清空表。

### Mac 本地版

- 本地 Mac 版是这套策略的参考实现，暂时不直接参与仓库软件发布；
- 它的 `content-state.json` / `annotations.json` / `recoveredAt` 字段可作为样本，但不要上传用户数据。

---

## 8. 验收测试清单

至少覆盖：

- [ ] 只有 CSS 变化：hash 不变，批注不动；
- [ ] 文末追加：keep，旧批注全部可定位；
- [ ] 中间插入章节：keep，insert 之后的批注重新定位；
- [ ] 同一 quote 多处出现：上下文分数最高的命中，不能贴到目录/习题；
- [ ] 空白/标点差异：容忍匹配，写回实际 quote；
- [ ] 原文删除：detach + unmatched，不删批注；
- [ ] 恢复后重新打开：不重复 detach；
- [ ] 所有 active anchor：`text[start:end] === quote`；
- [ ] 备份文件存在，恢复报告有数量。

---

## 9. 给后续 Agent 的操作提醒

1. **先备份**：`annotations.json` 或数据库表；不要直接覆盖。
2. **先判断内容变化**，再决定 keep/detach；不要只因为版本号变了就清批注。
3. **恢复要保守**：分数不够、候选不唯一、section 不符就标失效。
4. **不要删除用户数据**；不要为了让页面“干净”而清空失效批注。
5. **改完必须验证** `text[start:end] === quote`，并重新打开一次阅读器确认不再 detach。
6. 如果修改了策略或阈值，更新本文和对应客户端的实现说明。
