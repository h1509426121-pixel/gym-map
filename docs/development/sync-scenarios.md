# Easy Pro 云同步场景矩阵（17 类）

本文件把「17 类同步场景」落成可逐项核验的矩阵，并记录每项的源码依据、既有覆盖、本轮新增覆盖与结果。
仓库内此前没有该清单；本矩阵按需求条目（新增 / 修改 / 删除 / 恢复 / 重复 / 异常中断 / 离线 / 重登 / 多设备 / 冲突 / 去重 / 备份 / 恢复 / 账户隔离）归并而成，若所有者另有编号口径，以所有者为准再对齐。

状态取值沿用统一口径：`VERIFIED`（隔离环境已验证）/ `NOT_VERIFIED`（未验证）/ `PARTIAL` / `BLOCKED`。
**所有「隔离」结论均基于内置假云（按已部署 `easy_v2_*` 契约实现），不代表生产数据库、真实网络或真实多设备已验证。**

## 0. 验证方式

| 项 | 内容 |
|---|---|
| 新增套件 | `tests/isolated/sync-scenarios.browser.mjs`（真实构建产物 + 真实业务函数 + 两个独立浏览器上下文模拟两台设备） |
| 假云契约 | owner 取自会话；`expected_seq` 校验修订；完全相同的重放幂等；越权 owner / payload 内 owner 字段被拒；`p_since > max(seq)` 返回 `CURSOR_RESET_REQUIRED` |
| 本机结果 | 40 项检查全部通过（`node tests/isolated/sync-scenarios.browser.mjs`） |
| 生产验证 | 未进行；需要真实 Supabase、真实账户与真实两台设备 |

## 1. 场景矩阵

| # | 场景 | 当前实现依据 | 既有覆盖 | 本轮新增覆盖 | 结果 |
|---|---|---|---|---|---|
| 01 | 新增记录同步（正常网络） | `src/journal.js` `commitLocal` + `stageAccountOutbox` / `performAccountSync` | `tests/isolated/account-e2e.browser.mjs`：新组到达账户 RPC 并被确认 | — | VERIFIED（隔离） |
| 02 | 修改记录同步（同 ID、修订前进） | `src/journal.js:1968-1979` `writeSet(next,set,oldSet)` → `setOperation` | `tests/account-cache.test.mjs`：重试区分已确认版本与后续编辑 | `sync-scenarios` S02：编辑后同一 `item_id` 的服务端行更新且 `seq` 增大、只有一行、队列清空 | VERIFIED（隔离） |
| 03 | 删除记录同步（墓碑） | `src/journal.js:2026-2034` `deleteSet` → `setOperation(set,true)`；`applyItemsToData` 处理 `deleted` | `tests/account-cache.test.mjs`：取消未发送的创建不产生删除；陈旧手动日删除保留双方 | `sync-scenarios` S03：撤销上传同 ID 墓碑；另一设备同步后移除该记录 | VERIFIED（隔离） |
| 04 | 恢复记录同步（回收站恢复为新 ID） | `src/journal.js:2721` `restoreTrash`（`id: newId()` + 正常入队） | 无 | `sync-scenarios` S04：恢复生成新 ID 并同步，原 ID 保持墓碑，另一设备只看到恢复后的记录 | VERIFIED（隔离） |
| 05 | 重复操作 / 重复同步去重 | `src/account/account-cache.mjs:113-131`（`alreadyAcknowledged`）、`158-188`（确认后清 pending） | 既有 e2e：重连只上传一次；`tests/isolated/account-isolation.db.mjs`：相同重放幂等且不产生重复 | `sync-scenarios` S05：连续三次同步不产生重复行 | VERIFIED（隔离） |
| 06 | 异常中断（服务端已提交、响应丢失 / 重启） | `account-cache.mjs:169-172`（发送前落盘 `attempted`）、`113-121`（`SYNC_PENDING_RETRY`） | `tests/account-cache.test.mjs`：丢失确认不会取消或改写可能已提交的创建；未落盘不确定性不得发送 | `sync-scenarios` S06：服务端已提交但响应中断，重启后重试确认同一操作，最终只有一行 | VERIFIED（隔离） |
| 07 | 离线队列落盘 | `src/journal.js:2134-2141` `commitLocal`（`_syncOutbox` 与数据同一次写入） | 既有 e2e：离线记录留在持久队列且未上传 | `sync-scenarios` S06/S09/S10：离线记录在中断、失败、会话失效后均保留 | VERIFIED（隔离） |
| 08 | 断网恢复后自动补传 | `src/journal.js:2639-2641` `online` 事件触发 `syncNow` | 既有 e2e：重连只上传一次且不重复 | `sync-scenarios` S06/S09/S10 复用同一路径 | VERIFIED（隔离） |
| 09 | 同步失败重试与退避 | `src/journal.js:2592`（`syncFailures` / `nextSyncAt` 指数退避）、`2596-2617` `syncNow` | `tests/record-core.test.mjs`：`shouldSyncPassively` 不延迟 pending 与重连 | `sync-scenarios` S09：上传被拒后报错且保留记录，重试后只上传一次 | VERIFIED（隔离） |
| 10 | 重新登录后的同步恢复 | `src/account-entry.js:385-388`（失效即登出并重新打开登录页）；`src/account/boot.mjs` | 既有 e2e：失效会话关闭私密视图、本机数据保留、登录页返回 | `sync-scenarios` S10：未同步记录与队列在会话失效后保留，重新登录后上传且只上传一次 | VERIFIED（隔离） |
| 11 | 账户切换期间不串号 | `src/account-scope.js`（`epoch` / `stale`）、`src/account/storage-scope.mjs`（`freeze`）、`account-cache.mjs:42-70` | 既有 e2e：切换采用目标账户、B 只看到自己的历史、A 本机数据完好 | — | VERIFIED（隔离） |
| 12 | 多设备新增 / 修改一致性 | `account-cache.mjs:132-157` `pull` + `src/journal.js:2397-2418` `mergeAccountState` | 单设备拉取已有覆盖 | `sync-scenarios` S12：A 新增 → B 收到；B 修改 → A 收到；服务端仍只有一行 | VERIFIED（隔离） |
| 13 | 多设备同记录冲突（保留双方） | `src/journal.js:2422-2468` `conflictCopy` / `resolveAccountConflicts` | 既有 e2e：冲突保留服务端与本地两个版本 | `sync-scenarios` S15 复用同一路径（本地版本以新 ID 保留） | VERIFIED（隔离） |
| 14 | 删除与更新冲突（fail-closed） | `src/journal.js:2457-2459`（删除对旧修订直接返回失败） | `tests/account-cache.test.mjs`：陈旧手动日删除保留原修订与双方 | `sync-scenarios` S14：过期删除被拒绝，服务端保留较新修订，本地删除仍作为未同步操作可见 | VERIFIED（隔离），出口见 2.1 |
| 15 | 跨设备删除同步与防复活 | `applyItemsToData`（`skipKeys` 保护本地未同步键）+ 冲突复制为新 ID | 无 | `sync-scenarios` S15：A 删除、B 持有未同步修改 → 被删 ID 不复活，B 的修改以新 ID 保留且只有一份 | VERIFIED（隔离） |
| 16 | 游标重置与全量重拉 | `account-cache.mjs:132-157`（`CURSOR_RESET_REQUIRED` → 游标归零重拉） | 无 | `sync-scenarios` S16：服务端回退到更早点后客户端重置并全量重拉，本地无重复、无错误 | VERIFIED（隔离），**注意见 2.2** |
| 17 | 账户间数据隔离 | `storage-scope.mjs`、`account-cache.mjs`、`tests/isolated/sql/account-scoped-sync.sql` | `tests/isolated/account-isolation.db.mjs`（真实 PostgreSQL：越权读写、伪造 owner、暂停账户、撤销会话、直接表访问、管理接口）；既有 e2e 双账户 | — | VERIFIED（隔离 + 真实 PostgreSQL） |

## 2. 本轮确认的缺口

### 2.1 删除与更新冲突的出口（已实现，隔离已验证）
`S14` 证明过期删除不会静默覆盖较新修订（fail-closed）。冲突页（设置 → 数据与同步 → 同步冲突）列出两版原文并给出可完成的选项：
- 本机是删除、云端是修改：保留本机（按云端最新修订重新入队这次删除）、保留云端（放弃本机删除）、稍后处理；保留双方不可用（没有可另存的版本）。
- 云端是墓碑、本机是修改：保留双方（本机版本另存为新记录，原记录保持墓碑）、保留云端（放弃本机修改）、稍后处理；保留本机被禁用（缓存拒绝复活已删除记录，界面不再给出一个必然失败的按钮）。

处理后该键离开队列，其它记录继续同步。真实多设备与生产环境未验收。

### 2.2 服务端回退后已确认记录不会重新上传
`S16` 中服务端回退丢失的最新行，在客户端仍保留（拉取不会删除本地记录），但因为它已被确认、不在队列中，不会重新上传。这符合「不重放陈旧同步游标」的约束，但意味着**服务端备份回退后需要人工对账**，不能依赖客户端自动补齐。

### 2.3 跨设备回收站：本机副本已补齐，云端内容仍等生产部署
云端回收站已经接进设置（备份与恢复 → 云端已删除的记录）：`src/app-settings.js` 读取 `EasyAccountCache.tombstones()`，对每条墓碑提供「恢复为新记录」（`restoreTombstone`，写到新 ID，不覆盖任何现有记录）与「永久删除」（`purge` → `easy_v2_purge`）。`S03` / `S04` 证明墓碑与恢复后的新记录会同步。

本机副本（3.16.4 起）：设备收到其它设备的删除时，会把本机这份内容先留进回收站（`src/journal.js` 的 `_localTrash`，30 天、上限 200 条），所以**曾经同步过这条记录的设备都能恢复**；恢复仍然新建记录，原记录保持墓碑。

仍然做不到的是从未同步过这条记录的设备：能不能恢复取决于服务端是否保留删除前的内容。生产上的 `account_push` 仍把墓碑的 `payload` 清空，`scripts/sql/easy_v2_recycle_bin.sql`（保留删除前内容 + `easy_v2_purge`）是 **STAGED**，需要生产复核、独立备份与迁移演练后才能执行。部署之前，另一台设备只能看到「已删除」，界面会如实说明「云端未保留删除前的内容，无法直接恢复」；未部署 `easy_v2_purge` 时，「永久删除」只在本机隐藏并如实说明原记录仍在云端。

### 2.4 `body:` / `plan:` 自然键冲突不能另存（出口已实现）
自然键冲突不能安全改 ID，所以保留双方不可用；可完成的出口是保留本机（按云端当前修订重新入队）或保留云端（放弃本机版本），两版原文完整留在冲突记录里。隔离已验证（`tests/conflict-exit.test.mjs`）；真实环境未验收。

## 3. 仍然 NOT_VERIFIED 的部分

- 生产 Supabase 上的真实 `easy_v2_pull` / `easy_v2_push` 行为（含真实 RLS、真实修订号、真实网络超时与重试）。
- 真实两台设备、真实断网 / 恢复 / 手机重启 / APP 重启下的表现。
- 真实账户启用后的重登、切换与迁移（激活 Edge Function 仍未部署）。
- 大批量数据（10k/50k/100k）下的分页拉取与批量上传上限（本轮未做性能验证）。

## 4. 复现命令

```bash
node build.mjs
node --test tests/*.test.mjs
node tests/isolated/account-e2e.browser.mjs
node tests/isolated/sync-scenarios.browser.mjs
```
