# A02 健康数据存储与云同步覆盖清单

范围：手动身体数据与手动健康数据（饮水、睡眠、步数、饮食、热量与营养素、食物收藏、常用餐食、个人营养目标、相关草稿与偏好）。
依据：`src/journal.js`、`src/measurements.js`、`src/journal/nutrition.js`、`src/record-core.js` 当前 main（7ee4ead）。未审计其他模块，未修改账户与数据库底层。

## 1. 覆盖清单

| 数据 | 实际保存位置 | 按训练人隔离 | 按正式账户隔离 | 云端上传/拉取 | 设备外备份/恢复 | 丢失风险 |
| --- | --- | --- | --- | --- | --- | --- |
| 手动身体数据（体重、体脂率、骨骼肌量、胸围、腰围、臀围） | `gym-map-training-v1` 的 `bodyStats[]`，并镜像到 `gym-map-measurements-v1` | 是（`profileId`） | 是（`scoped()` 账户命名空间） | 是，作为 `activity` 类型进入既有同步队列（`snapshotItems` + `GymRecordCore.bodyOperation`） | 是（`storageRegistry.backupKeys`） | 低 |
| 手动健康记录（饮水、睡眠、步数、饮食、热量与营养素） | `gym-map-health-local-v1` 及 `gym-map-health-local-v1:` 前缀的按日键 | 是（`state[active]`） | **否**（`nutrition.js` 直接读写该键，未经过 `scoped()`） | **否**（不在 `snapshotItems`，无 RPC） | 是（含 `healthPrefix` 键） | **重装、清除站点数据、更换设备即丢失** |
| 食物收藏、常用餐食、食物库 | 同上（`state[active].library` 等） | 是 | **否** | **否** | 是 | 同上 |
| 个人营养目标 | 同上（当日 `target` 与当前目标） | 是 | **否** | **否** | 是 | 同上 |
| 健康草稿 | `easy-pro-health-drafts-v1` | 是 | **否** | **否** | 是 | 同上 |
| 身体数据草稿 | `easy-pro-measure-drafts-v1` | 是 | 是（`scoped()`） | 否 | 是 | 重装丢失，但正式记录已同步 |

## 2. 已确认的问题

1. **健康数据未按正式账户命名空间隔离**：`src/journal/nutrition.js` 使用原始键读写 `gym-map-health-local-v1` 与 `easy-pro-health-drafts-v1`，而训练数据通过 `scoped()`（`EasyAccountScope.key`）隔离。账户切换后可能读到或写入另一账户的健康数据。
2. **健康数据完全没有云同步**：手动健康记录不进入同步队列，换设备或重装后只能依赖设备外备份。
3. **备份恢复的账户校验不对称**：`collectDeviceBackup(storage, appVersion, owner)` 按 owner 校验训练数据，但健康键本身不带账户命名空间，恢复时存在跨账户恢复的可能。

## 3. 本轮已修复（前端读取与展示，不触碰账户底层）

- `GymRecordCore.latestBodyMetrics()`：每项指标独立取最近一次有效记录，保留各自的日期与来源；未记录指标保持缺失，不产生虚假零值；手动与设备数据分别标注，不合并、不覆盖设备原始数据。
- 数据首页「身体数据」概览改为按指标渲染：新增体重不会让旧体脂率或骨骼肌量消失；每项显示自己的日期与来源；未记录显示「未记录」。
- 回归覆盖：`tests/body-metrics.test.mjs`（纯逻辑）、`tests/body-quick-entry.mjs`（真实浏览器：仅填体重、同日补录、主动清除、历史日期补录、草稿恢复、离线保存与同步队列、重新打开、训练人隔离）。

## 4. 建议交由 OpenCode 实现的最小方案

1. 健康键与健康草稿键改为账户命名空间：`scoped(storageRegistry.health)`、`scoped(storageRegistry.healthDrafts)`，并提供一次性迁移（旧键只读回退，迁移失败不删除旧数据）。
2. 备份与恢复按 owner 校验健康键，禁止跨账户恢复。
3. 如需云同步：新增云端数据类型、RPC 与 RLS，并纳入既有同步队列；本轮不设计、不修改协议。
4. 建议测试用例：账户切换后健康数据与草稿不串号；重装后从备份恢复；迁移失败时旧数据保留；健康记录上传与拉取的一致性。

## 5. 与在途专项的差异核对

- **B02-A（PR #100）** 已实现数据首页快捷录入（复用现有录入表单、账户 epoch 校验、按账户作用域草稿）。本轮**未重复实现**该弹窗，PR 中只保留每项指标独立展示与对应测试。
- **B01（PR #99）** 重写 `src/measurements.js` 的设备授权路径；本轮只改 `syncOverview()` 的指标选择与 `src/record-core.js` 的新增纯函数，冲突面集中在 `syncOverview()`。
