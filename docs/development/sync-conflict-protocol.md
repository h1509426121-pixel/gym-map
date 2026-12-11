# Easy Pro 同步冲突底层接口协议（TRAE 对接说明）

本文档是**底层同步冲突系统**对 UI 层的稳定契约。底层只负责检测、持久化、快照、状态与人工选择后的安全处理；**不设计页面、不改 CSS、不改导航**。TRAE 可直接按此协议接入界面，接口在 3.9.8 候选内保持稳定；若必须变更，会新增接口而不会静默改字段含义。

实现位置：`src/account/account-cache.mjs`（冲突状态与所有写操作，复用同一 owner 作用域、同一 Web Lock、同一存储事务）；对外门面：`window.EasySyncConflicts`（由 `src/account-entry.js` 在账户会话就绪后挂载）。

## 1. 数据结构

### 1.1 ConflictRecord（持久化记录）

存放于账户缓存的 `conflicts` 映射，键为 `JSON.stringify([kind, item_id])`，与主队列/行表同处一个 owner 作用域存储项。schema 仍为 1（`conflicts` 为 3.9.8 新增的可选字段；旧缓存缺省为空对象，不做迁移）。

```js
{
  id: '["set","<uuid>"]',        // 与 key 相同，UI 当作不透明字符串
  key: '["set","<uuid>"]',
  owner_id: '<account uuid>',
  kind: 'set',                   // account-cache.mjs kinds 集合之一
  item_id: '<uuid>',
  status: 'open' | 'resolved',
  reason: 'CONCURRENT_UPDATE' | 'DELETE_VS_UPDATE' | 'NATURAL_KEY' | 'UNSUPPORTED',
  created_at: 1760000000000,     // 毫秒 epoch
  updated_at: 1760000000000,
  base_seq: 0,                   // 本地操作发起时的服务器修订（pending.expected_seq）
  server_seq: 2,                 // 检测时服务器行修订（rows[key].seq）
  local: {                       // 本地版本快照（检测时深拷贝，之后不再改写）
    available: true,
    kind, item_id,
    deleted: false,
    payload: { ... },            // 删除操作为 {}
    expected_seq: 0,
    journal_version: 'ver',      // 可选
    lineage: 'lineage',          // 可选，仅 health
    attempted: true              // 发送不确定性标志，仅诊断用
  },
  server: {                      // 服务器版本快照（检测时深拷贝）
    available: true,
    kind, item_id,
    deleted: false,
    payload: { ... },
    seq: 2
  },
  resolution: null | {
    choice: 'keep_both' | 'keep_local' | 'keep_server' | 'retain',
    at: 1760000000000,
    result_item_id: '<uuid>',    // 仅 keep_both 且实际产生新记录时存在
    archived: true,              // 自然键/删除无法新建时，双方版本归档于本记录
    note: ''
  }
}
```

`stale` **不是持久化字段**，每次读取时按 `rows[key]?.seq !== conflict.server_seq` 计算；过期冲突禁止写操作。

### 1.2 ConflictSummary（列表项）

```js
{ id, key, kind, item_id, status, reason, stale, created_at, updated_at, base_seq, server_seq, hasResolution: Boolean }
```

### 1.3 本地 / 服务器版本快照

`getLocalSnapshot(id)` / `getServerSnapshot(id)` 直接返回 `ConflictRecord.local` / `.server` 的深拷贝；字段含义见 1.1。不可变：Resolved 后快照仍可读，供审计与"双方保留"展示。

## 2. 状态枚举

| 名称 | 含义 |
|---|---|
| `status: 'open'` | 等待用户确认；冲突操作已暂停，不参与自动重试 |
| `status: 'resolved'` | 用户已确认；`resolution.choice` 记录选择 |
| `reason: 'CONCURRENT_UPDATE'` | 双方对同一记录各自修改 |
| `reason: 'DELETE_VS_UPDATE'` | 删除与更新冲突 |
| `reason: 'NATURAL_KEY'` | `body:` / `plan:` 等自然键冲突（无法安全改 ID） |
| `reason: 'UNSUPPORTED'` | 底层无法为双方生成独立新记录时 fail-closed |

选择枚举：`keep_both`、`keep_local`、`keep_server`、`retain`。

## 3. 接口名称与参数

所有接口由 `window.EasySyncConflicts` 暴露，返回 Promise；底层全部经 owner 作用域 Web Lock 串行化，天然并发保护。

| 接口 | 参数 | 返回 |
|---|---|---|
| `list()` | 无 | `ConflictSummary[]`，按 `created_at` 升序 |
| `get(id)` | `id: string` | `ConflictRecord`（含计算得到的 `stale`），未找到抛 `CONFLICT_NOT_FOUND` |
| `getLocalSnapshot(id)` | `id: string` | 本地快照深拷贝 |
| `getServerSnapshot(id)` | `id: string` | 服务器快照深拷贝 |
| `refresh(id)` | `id: string` | 更新 `stale` 与可处理性检查；返回 `ConflictRecord`，不改写快照 |
| `resolve(id, choice)` | `id: string`, `choice: string` | `{ ok: true, conflict: ConflictRecord }`；失败抛带 `code` 的 Error |
| `subscribe(listener)` | `(event) => void` | 取消订阅函数；event = `{type, owner_id, id, openCount}` |
| `clearResolved()` | 无 | 删除已解决且快照已归档的记录；返回清除数量 |

底层缓存对象 `window.EasyAccountCache` 也暴露同名 `conflict*` 方法（`conflictList` / `conflictDetail` / `conflictSnapshots` / `conflictRaiseAll` / `conflictResolve` / `conflictRefresh`），供同步流程内部调用；UI 只应使用 `window.EasySyncConflicts`。

## 4. 冲突列表返回结构

`list()` 返回数组，`ConflictSummary` 字段见 1.2。示例：

```js
[{
  id: '["activity","body:p1:2026-12-11"]',
  kind: 'activity',
  item_id: 'body:p1:2026-12-11',
  status: 'open',
  reason: 'NATURAL_KEY',
  stale: false,
  created_at: 1760000000000,
  base_seq: 4,
  server_seq: 5,
  hasResolution: false
}]
```

## 5. 用户确认后的操作流程

1. 用户打开冲突详情 → `get(id)`、`getLocalSnapshot(id)`、`getServerSnapshot(id)` 展示双方版本。
2. 用户选择：
   - `keep_both`：服务器版本保留原 ID；本地版本尽量改 ID 另存为新记录（`set` / `backup` / 普通 `activity`）。自然键（`body:` / `plan:`）与删除操作无法安全改 ID，则把双方快照**归档在本冲突记录内**，服务器版本继续生效，本地版本不丢失、不复活已删 ID。
   - `keep_local`：用户明确以本地版本为准。仅在**未过期**且**不会复活服务器墓碑**时允许；底层把本地操作基于当前服务器修订重入队，之后按正常同步上传。
   - `keep_server`：丢弃本地待同步操作，服务器版本生效。
   - `retain`：保持 open，不做任何写入（用户稍后再决定）。
3. 底层调用 `resolve(id, choice)`：
   - 已是 `resolved` → **幂等**返回原 `resolution`，不重复写队列、不重复建记录。
   - `stale === true` → 抛 `CONFLICT_STALE`，UI 应提示刷新后重新确认。
   - 服务器为墓碑且本地为更新 → `keep_local` 抛 `CONFLICT_DELETION_REVIVAL`。
4. 成功后自动解除该操作的暂停，后续同步轮次继续处理其余队列；冲突记录仍可查询。

## 6. 错误处理与并发约束

错误对象为普通 `Error` 并带稳定 `code`：

| code | 含义 |
|---|---|
| `CONFLICT_NOT_FOUND` | id 不存在或账户不匹配 |
| `CONFLICT_STALE` | 检测后服务器版本已前进，禁止覆盖 |
| `CONFLICT_RESOLVED` | 记录已解决且请求了非幂等变更（resolve 本身幂等） |
| `CONFLICT_UNSUPPORTED_CHOICE` | 未知 choice |
| `CONFLICT_DELETION_REVIVAL` | 会复活服务器墓碑 |
| `CONFLICT_NO_PENDING` | 本地待同步操作已不存在，无法重入队 |
| `SESSION_CHANGED` | 账户切换 / 会话失效后调用 |

并发与隔离：
- 所有读写与同步共用账户缓存的 `Web Locks` 排他锁；同一账户多标签页串行。
- 存储键按 `owner_id` 作用域隔离；`get(id)` 只接受属于当前 owner 的记录。
- 冲突操作被暂停后不参与 `push()`；其他待同步操作继续上传，不被阻塞。
- 上传响应丢失（`attempted=true`）的操作仍保持原修订，不会因冲突被静默确认或取消。
- 冲突记录持久化，应用重启、断网、重新登录后仍可读取。

## 7. 页面需要监听的状态变化

```js
const off = window.EasySyncConflicts.subscribe(event => {
  // event.type: 'conflict-raised' | 'conflict-resolved' | 'conflict-refreshed' | 'conflicts-cleared'
  // event.owner_id, event.id, event.openCount
});
```

同时在 `window` 上派发同名 `CustomEvent('easy-sync-conflict', { detail: event })`，便于现有事件总线接入。同步完成后 `openCount` 变化会触发 `conflict-raised`；`resolve` 成功后触发 `conflict-resolved`。账号切换后门面失效，订阅自动取消。

## 8. 与 TRAE 的边界

- 本模块不提供任何 DOM、样式、导航或文案组件；所有展示由 TRAE 实现。
- 本模块不改动认证、云同步 RPC、设备授权与数据表结构；无数据库迁移。
- 冲突默认"双方保留、人工确认"，不提供静默覆盖、自动合并或自动删除接口。
