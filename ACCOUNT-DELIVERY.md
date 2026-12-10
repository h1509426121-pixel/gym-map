# 账户交付断点记录

最新提交：见 PR #77 `dev/account-isolation` 分支 HEAD
本文件只记录**真实未通过**的验收项、相关文件与下一步操作。

## 核心链路（唯一目标）

登录 → 加载自己历史 → 记录训练 → 本地保存 → 云端同步 → 刷新 → 切换账户 → 数据完全独立

**当前状态：未打通。** 阻塞点是「云端同步」一环。

## 真实失败的验收项

| # | 验收项 | 状态 | 相关文件 | 下一步 |
|---|---|---|---|---|
| 1 | 正确密码登录并加载历史数据 | 部分 | `src/account-entry.js`, `src/journal.js` | 需隔离后端提供真实账户；`readData` 已在未认证时返回空 |
| 2 | 新增训练、本地保存、**云端同步** | **失败** | `src/journal.js` `performSync`/`flushSyncQueue`/`makeBatch`/`mergeRemoteResult` | 需实现账户传输层 |
| 3 | 刷新后自动恢复会话 | 部分 | `src/account/boot.mjs` `restore()` | 逻辑已实现，缺真实后端验证 |
| 4 | 断网记录、联网补传、不重复 | **失败** | 同 #2 | 依赖 #2 |
| 5 | 双账户切换及数据完全独立 | 部分 | `src/account-scope.js`, `src/account/boot.mjs` | 作用域隔离已实现并有测试；缺端到端验证 |
| 6 | 延迟/并发/切换期间不串号 | 部分 | `src/journal.js` `persist()` | 事务级 epoch 校验已加；同步回调、草稿保存、健康刷新未逐个接入 |
| 7 | 未同步记录受到保护 | 通过 | `src/account-entry.js` | 已修（真实队列检查，fail-safe） |
| 8 | 退出/会话失效后不能读取私人数据 | 通过 | `src/journal.js` `readData` | 已修（未认证返回空数据） |
| 9 | 账户备份与恢复完整往返 | 通过 | `src/record-core.js`, `src/app-settings.js` | 已有行为测试 |
| 10 | 功能关闭时原软件正常 | 通过 | `src/account-entry.js` | 浏览器已验证 |

## 关键下一步（按顺序）

**第一：实现账户传输层（阻塞 #2、#4）**

文件：`src/journal.js`

现状：`performSync` 在账户模式下**已 fail-closed**（`sharedRpcForbidden()` 直接返回错误，不调用 `gym_pull`/`gym_push`）。这是防止跨账户泄露的安全中间态，但意味着账户模式目前**无法同步**。

需要实现：
1. `flushSyncQueue` → 改为调用 `account_push`：
   - 端点 `/rest/v1/rpc/easy_v2_push`，`Authorization: Bearer <access_token>`
   - 每个 op 必须带 `expected_seq`（新建为 0，已有为当前 seq）
   - 响应 `{owner_id, applied:[{kind,item_id,seq}]}`，校验 `owner_id` 等于当前账户
   - 错误码 `40001` = `SYNC_CONFLICT`，`42501` = 权限/会话
2. `mergeRemoteResult` → 改为调用 `account_pull`：
   - 参数 `{p_since, p_limit}`（`p_limit` 必须在 1..200）
   - 响应 `{owner_id, server_seq, has_more, items:[{kind,item_id,payload,deleted,seq,updated_at}]}`
   - `p_since > max(seq)` 返回 `CURSOR_RESET_REQUIRED`
   - **push 不推进 pull 游标**
3. 队列来源必须统一：使用 `easy_private.account_items` 的 `expected_seq` 语义，
   与 `src/account/account-cache.mjs` 的 pending 模型对齐，
   **不得**让 journal、account-cache、app-settings 各自维护互不相通的状态。

**第二：启动顺序**
`src/index.html` 中 `measurements` 构建位置早于 `/* ACCOUNT SCOPE */`，需修正实际启动时序。

**第三：端到端验收命令**
`tests/isolated/account-entry.browser.mjs` 需扩展为双账户完整链路，
必须调用真实业务函数（`window.GymJournal`），不得只验证按钮可见性。

**第四：CI**
Playwright 目前是 `--no-save` 临时安装，需写入 `package.json` devDependencies 并加入工作流。

## 已确认安全修复（勿回退）

- `collectDeviceBackup`：账户模式不混入遗留共享数据；排除全部凭据类键
- `planDeviceRestore`：owner 必须由调用方提供（原先会回退到备份自称 owner）
- 恢复不覆盖已有记录
- IndexedDB 快照按 owner 过滤，异步操作捕获 owner+epoch
- 切换账户必须重验目标密码；失败即降级匿名
- 退出前真实检查未同步队列，不可读时阻止退出
- `persist()` 事务级 epoch 校验，切换后取消写入

## 未授权事项

生产数据库写入、真实账户创建、生产权限变更、生产迁移、旧接口退役 — 仍等待 TRAE 灾备验收与本人授权。
