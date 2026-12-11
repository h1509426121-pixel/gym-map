# 底层同步冲突系统交付报告

## 1. 改造前问题

- 同步冲突由 `src/journal.js` 的 `resolveAccountConflicts()` 自动处理：把本地版本改名另存后立刻重试，用户从未被询问，双方版本也没有持久化记录。
- `body:` / `plan:` 自然键与删除对旧修订的冲突直接 fail-closed：整轮同步报错，操作永久留在本地队列，退出登录被阻塞，界面没有处理入口（PR #112 §2.1 / §2.4）。
- 没有冲突列表 / 详情 / 快照 / 人工确认接口，TRAE 无法接入界面。
- 冲突重试与其他同步操作共用一个队列，失败会拖累无关记录。

## 2. 改造后效果

- 冲突检测后在账户缓存中持久化 `ConflictRecord`，深拷贝本地与服务器两个版本；冲突操作被标记 `conflicted` 并暂停重试，其他操作继续同步。
- 提供稳定的 `window.EasySyncConflicts` 接口：列表、详情、双方快照、刷新、人工确认、订阅、清理已解决记录。协议见 `docs/development/sync-conflict-protocol.md`。
- 人工确认支持 `keep_both` / `keep_local` / `keep_server` / `retain`；冲突解决幂等，重复调用不会重复建记录或改队列。
- 过期冲突（服务器版本在检测后前进）禁止写操作；服务器墓碑不会被 `keep_local` 复活。
- 自然键与删除无法安全改 ID 时，双方快照归档于冲突记录，不自动覆盖、合并或删除。
- 断网、应用重启、重新登录后冲突记录仍可读取（与账户缓存同存储、同作用域）。

## 3. 修改文件

- `src/account/account-cache.mjs`：冲突状态、快照、检测、解决、事件、暂停语义；`push()` 跳过暂停项；`stage()` 不重武装暂停项。
- `src/journal.js`：同步冲突路径改为持久化并暂停；移除自动改名解析；提供结算钩子避免重复上传。
- `src/account-entry.js`：挂载 `window.EasySyncConflicts` 门面与订阅。
- `tests/sync-conflict.test.mjs`：11 项底层回归。
- `tests/isolated/account-e2e.browser.mjs`：冲突断言更新为新协议。
- `tests/isolated/sync-scenarios.browser.mjs`：复用 PR #112 的 17 场景矩阵，更新 S14/S15 的冲突出口断言。
- `ops/test-e2e.sh`、`.github/workflows/easy-pro-check.yml`：接入同步场景套件（PR #112 的 CI 改动同源）。
- `dist/`：候选构建产物；候选版本 3.9.8。
- 文档：`sync-conflict-protocol.md`、`sync-scenarios.md`（复用 PR #112）、本文件。

## 4. 删除的旧组件与样式

- 删除 `conflictCopy()`、`renameLocalItem()`、`resolveAccountConflicts()` 三个自动解析函数（位于 `src/journal.js`）。
- 未删除任何样式、图标或页面组件；本分支不负责 UI。
- 未触碰 `tests/isolated/account-isolation.db.mjs` 等隔离数据库测试。

## 5. 新增组件

- 无 UI 组件。新增的是底层 API、冲突记录结构与事件协议，供 TRAE 接入界面。

## 6. 测试结果

- `npm run test:fast`：188 项通过（含新增 11 项冲突单测）。
- `npm run test:e2e`：mobile / visual / interaction、account-entry、account-e2e、sync-scenarios 全部通过。
- 17 类同步场景矩阵全部通过，覆盖双方修改、删除与更新、`body:`/`plan:` 自然键、断网 / 响应丢失 / 重启 / 重登 / 多设备 / 账户隔离、防复活与游标重置。
- 隔离 PostgreSQL 门禁：本机无 postgres 系统用户，由 CI 执行；未标记本地通过。
- 真实手机、真实账户、生产数据库：未验证，不标记为 VERIFIED。

## 7. 未完成事项

1. 冲突处理界面、文案、布局与可访问性由 TRAE 实现；本分支只提供接口。
2. 跨设备回收站仍为未实现项（PR #112 §2.3），不属于本次授权范围。
3. 服务端回退后的已确认记录不自动重传（PR #112 §2.2），仍需人工对账。
4. 大批量数据（10k/50k/100k）性能未验证。
5. 生产 Supabase RPC、真实 RLS 与真实多设备未验证。
6. 冲突记录保留期未设上限；当前提供 `clearResolved()` 由上层决定何时清理。
7. 未解决冲突会继续阻塞退出登录，与既有"未同步队列不得静默丢弃"策略一致；如产品要求允许带冲突退出，需要单独规则。

## 8. 数据兼容性报告

- 账户缓存 schema 仍为 1；`conflicts` 为新增可选字段，旧缓存读取时缺省为空对象，不做迁移、不改写历史行、不改 `rows` / `pending` / `cursor` / `acknowledged` 的既有语义。
- 不新增 localStorage 顶层键，不改 IndexedDB、离线队列、回收站、训练 / 健康 / 账户归属、不可变 ID 或 RPC 契约。
- 无数据库迁移，无生产库操作，无密钥或明文记录写入仓库。
- 冲突记录中的 payload 是检测时深拷贝，后续服务端行更新不会改写快照，保证审计可追溯。
- `keep_both` 生成的副本使用 `conflict:` 前缀 ID，不会与既有 UUID ID 冲突；自然键不生成伪造 ID。
- 若本地版本已因响应丢失而实际提交，`keep_both` 会检测相同的云端 payload 并归档，避免重复记录。

## 9. 发布状态

未合并 main、未修改 gh-pages、未操作生产数据库、未启用正式账户。候选版本 3.9.8 仅用于 PR 回归，待独立验收。
