# 账户/同步契约（供备份与灾备方对齐）

状态：本文为 CodeBuddy 侧契约，基于对现有 Supabase 项目 `imamiqvdqyhhxbzabnao`
已部署 v2 RPC 的只读核验（2026-12-10）。**未执行任何生产写入。**

## 1. 账户身份与归属（服务端强制）

- 账户身份唯一来源是经服务端验证的 `auth.uid()`。客户端提交的 `owner_id` /
  `user_id` 一律被拒绝（op 与 payload 均检查）。
- 记录归属键：`profile` 行用 `item_id`；`set` / `activity` / `backup` /
  `health` / `measurement` 用 `payload.profileId`。
- 服务端要求 `profileId` 等于账户 UUID **或**该账户的 `legacy_profile_id`，
  否则 `PROFILE_MISMATCH`。因此迁移**保留原始 profileId**，不改写。
- `movement` 无归属键，属全局器械/动作资料。

## 2. 删除与墓碑

- 单条删除通过 `account_push` 提交 `deleted=true` + `expected_seq`；
  删除不存在的记录返回 `UNKNOWN_DELETE`。
- 墓碑会随 `account_pull` 传播到其他设备；`push` **不推进** pull 游标。
- **档案级/批量删除目前没有专用语义**。`account_push` 允许对 `profile` 提交墓碑，
  但服务端不会级联处理其子记录。结论：在账户契约落地前，
  **不要**在备份/恢复或客户端实现任何"删除档案即删除其训练记录"的级联行为。
- 已有墓碑必须原样保留：迁移不删除、不改写、不合并墓碑。

## 3. 冲突

- 写入必须携带 `expected_seq`；不匹配返回 `SYNC_CONFLICT`（errcode 40001）。
- 冲突时**保留本地版本与云端版本**，不静默覆盖，不按设备时间判定胜负。
- 相同 payload + 相同 deleted 的重放是幂等的，返回原 seq，不产生重复行。

## 4. 账户迁移对备份范围的影响

- 迁移**只写** `easy_private.account_items` 与 `easy_private.legacy_profile_claims`。
- `public.gym_items` 全程**只读**，不参与迁移、不被修改或删除。
- 因此现有备份覆盖范围在迁移前后保持有效；灾备方无需为迁移调整源表范围。
- 回滚仅删除本次写入 `easy_private.account_items` 的行并恢复
  `legacy_profile_claims`；源表不参与回滚。

## 5. 排除归档（已确认决定）

- 按唯一 `legacy_profile_id` 排除，**严禁按姓名**。
- 被排除的行**不迁移**、**不写入**新账户，源表保持原样（可恢复）。
- 当前确认排除：`a8b47cb7-fb63-4200-9970-633759725a8e`（11 条）、
  `self`（19 条）。
- 当前确认保留：`05cf7b5b34c9325ede1f40c407e1e9da`（何，142 条）、
  `ccf6b60b4cd8569de4830ddf5f98c51b`（玉，142 条）。

## 6. 设备恢复的边界

- 设备恢复**不得**重放训练记录、不得重放待同步队列、不得导入云端序号。
- 恢复只补充缺失的本机项；训练与待同步操作仅作为核对证据。
- 账户切换必须重新验证目标账户密码；旧作用域在切换时被冻结。

## 7. 尚未落地、需双方注意

- 档案级/批量删除语义未定义（见第 2 节），需要时另行设计并单独评审。
- `easy-account-activate` Edge Function 尚未部署。
- 旧共享入口 `gym_pull` / `gym_push` 与匿名 `health_read` 仍开放；
  生产切换获批前**不得**提前关闭。
- 唯一约束 `accounts.legacy_profile_id` 与 `legacy_profile_claims.owner_id`
  限制"一人一档案"；当前两账户各一档案，无需增量迁移。
