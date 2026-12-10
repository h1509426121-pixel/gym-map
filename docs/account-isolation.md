# Easy Pro 账号与数据隔离：实库核验结论与切换方案

状态：**代码与测试已就绪，未接入正式构建，未执行任何生产变更。**
本文所有数据库结论均来自对现有项目 `imamiqvdqyhhxbzabnao` 的只读查询（2026-12-10）。

## 1. 实库核验结论

已应用迁移 8 条，与仓库 `supabase/staging/*.sql` 一一对应：
`create_gym_sync_schema`、`create_gym_sync_functions_and_policies`、`add_private_rooms_deny_policy`、
`easy_account_foundation_additive`、`easy_account_admin_health`、`easy_v2_account_scoped_sync`、
`easy_v2_explicit_legacy_claims`、`easy_v2_server_activation_gate`。

账户体系已部署但**尚无任何真实账户**：`auth.users`、`auth.identities`、`auth.sessions`、
`easy_private.accounts`、`account_items`、`legacy_profile_claims`、`activation_jobs`、`audit`、
`partner_grants`、`partner_invites` 全部为 0 行。

### 1.1 服务端隔离（已核实正确，非前端筛选）

`easy_private.account_push`（SECURITY DEFINER）：

- owner 仅由 `auth.uid()` 推导；op 与 payload 中出现 `owner_id` / `user_id` 一律拒绝。
- `profileId` 必须等于账户 UUID 或该账户的 `legacy_profile_id`，否则 `PROFILE_MISMATCH`。
- 强制 `expected_seq` 乐观并发（`SYNC_CONFLICT`）、幂等重放、`UNKNOWN_DELETE` 拦截。
- push 不推进 pull 游标。

`account_pull` 按 `auth.uid()` 限定行；游标越界返回 `CURSOR_RESET_REQUIRED`。

`easy_private.*` 全部启用 RLS 且**无任何策略**，并已 `revoke all`——直接表访问默认拒绝，
只能经 SECURITY DEFINER RPC。唯一带策略的表是 `public.gym_items`（旧共享口令模型）。

### 1.2 管理员与激活边界（已核实）

`easy_v2_admin_users` / `admin_health` / `admin_set_active` 均要求
`current_session()` + `is_owner()` + **AAL2**。`admin_users` 只返回 `***`+后 4 位手机号，
`admin_health` 只返回容量与计数聚合，**不含任何个人健康或训练内容**。
停用账户会清除其 `auth.sessions` 与伙伴授权并写入审计。

`easy_v2_activation_begin` / `finish` 仅授予 `service_role`，未授予 `authenticated`。
激活门禁为 fail-closed：要求 15 分钟内创建的会话、2 分钟内完成的作业；
任一步失败后 `activation_jobs` 保留，后续重试返回
`ACTIVATION_IN_PROGRESS_OR_RECOVERY_REQUIRED`，必须由操作者恢复。

## 2. 尚未关闭的风险

1. **旧共享入口仍对匿名开放**：`public.gym_pull` / `gym_push` 与 `private.header_room_id()`
   均授予 `anon`；`public.health_read` 亦授予 `anon`。
   `easy_v2_admin_health` 返回的 `legacy_access_still_granted` 字段即为此告警位。
2. **健康数据未账户化**：`health_read` 仍是 `health_private.health_access_control`
   单例 `owner_id` + 共享口令模型。体测 8 行、日摘要 28 行均属该唯一 owner_id。
   `account_items` 虽支持 `kind='health'`，但没有任何绑定。
3. **`easy-account-activate` Edge Function 未部署**，前端 `activate()` 依赖它。
4. **历史数据归属存在真实歧义**（见第 4 节）。

## 3. 本轮交付的代码

均在 `src/account/`，**未加入 `build.mjs` 的 `sources` 映射，因此不进入发布产物、不改变版本号**。

| 文件 | 来源 | 说明 |
|---|---|---|
| `account-service.mjs` | 移植自 PR #12 `staging/account-v2.mjs` | 登录、会话恢复、激活、伙伴、管理员 |
| `account-cache.mjs` | 移植自 PR #12 `staging/account-sync-v2.mjs` | 账户作用域缓存、待传队列、游标、Web Locks |
| `storage-scope.mjs` | 新增 | 账户作用域存储适配层与遗留快照 |
| `activate.mjs` | 新增 | 激活服务处理逻辑（依赖注入，可隔离测试） |

移植后已核对与实库契约一致：`expected_seq` 必填、游标规则、`SYNC_CONFLICT`、
响应 `owner_id` 校验、Web Locks 跨标签互斥、退出前未同步检查。

新增测试 30 项（`tests/account-*.test.mjs`），全量单元测试 104 项通过。

### 3.1 账户作用域存储分类

设备级（保持全局）：`easy-pro-theme`、`easy-pro-haptic`、`easy-pro-delight`。
账户级：`storageRegistry` 其余全部键，外加 `easypro_health_*` 与 `easy-recovery-model:` 前缀。

适配层保证：两个 owner 的同名键物理隔离；设备键与未知键写入被拒；
`freeze()` 后拒绝一切读写（切换账户前必须先冻结旧作用域）；
遗留数据**不会**被复制进任何账户作用域，只保留不可变快照。

## 4. 历史数据归属（阻塞项，需本人确认）

`public.gym_items` 共 380 行，单一 `default` 房间：

| kind | 行数 | 说明 |
|---|---|---|
| set | 323 | 其中 9 条为墓碑（payload 已清空） |
| activity | 50 | **全部为墓碑** |
| movement | 2 | 全局，无 profileId |
| profile | 4 | 其中 1 条已删除 |
| backup | 1 | 墓碑 |

训练组归属：`05cf7b5b…`（何）142、`ccf6b60b…`（玉）142、**`self` 19**、
`a8b47cb7…`（何）11、NULL 9（墓碑）。

必须人工确认的三点：

1. **19 条 `profileId='self'`** 是遗留伪档案"我（旧记录）"，无对应 profile 记录，必须保持待认领。
2. **两个同名"何"档案**（142 条 / 11 条）不得按姓名自动认领或合并。
3. `accounts.legacy_profile_id` 为 **UNIQUE**，一个账户只能认领一个遗留档案 ID；
   若需一人认领多个，必须先确认 `legacy_profile_claims` 是否足够，不足则另提增量迁移。

另：`legacy_snapshot_20261208` 仅 358 行，**比现表少 22 行**，迁移必须读现表而非快照。

## 5. 与 OpenCode 的健康数据归属契约（待对齐）

本专项**不重做**小米设备接入，保留 `health_read`、独立健康口令与现有健康表。
需共同确认：

1. `health_private.health_access_control.owner_id` 与 `easy_private.accounts.user_id` 的绑定方式。
2. 健康口令与账户授权的边界；解绑后必须立即停止该账户访问。
3. 账户切换后不得显示旧账户健康缓存。
4. 同一设备未经授权不得自动绑定其他账户。
5. 管理员默认不可查看私人健康详情（当前 `admin_*` 已满足）。
6. 旧健康口令接口的过渡与退役方案。

## 6. 切换门禁（任一失败不发布）

1. 两个受邀测试账户完成跨账户越权验证。
2. 历史数据数量、唯一 ID、摘要哈希、墓碑与同步序号核对一致。
3. 旧客户端待同步队列完成对账。
4. 未认领数据保持隔离且对无权账户不可见。
5. 新系统真实可用后，才在受控窗口限制旧共享写入并做最终增量迁移。
6. 最后撤销旧匿名入口并轮换已公开暴露的共享口令。

**禁止提前关闭旧入口**导致当前用户无法使用。

## 7. 生产迁移与回滚（提案，未执行）

执行前必须先完成：独立于生产库的加密备份、隔离环境恢复演练、账户/数据/权限/RPC/序列核对。

原则：不删除任何原始记录；不改变记录 ID、日期与训练内容；保留墓碑与原始修订；
未确认归属的数据隔离保存；迁移可重复执行且可回滚。

回滚方向（仅在迁移窗口内、且新系统尚未对外承诺时可用）：
将 `easy_private.account_items` 中本次迁移写入的行按迁移批次删除，
恢复 `easy_private.legacy_profile_claims` 至迁移前快照；**`public.gym_items` 全程只读，不参与回滚**。

具体 SQL 需在备份与演练完成后随授权请求一并提交。

## 8. 本轮未完成（诚实标注）

- 未接入正式构建（登录 UI、受保护页面、账户切换挂载）——需要真实账户才能验证。
- 未部署 `easy-account-activate` Edge Function（生产部署未授权）。
- 未执行任何生产迁移、权限修改或旧接口关闭。
- **真实数据库双账户隔离验证尚未通过**：本机无 Docker/Postgres；
  可用 `embedded-postgres` 建立真实 Postgres 隔离环境，但需新增依赖，待决策。

## 9. 迁移 dry-run（只读，2026-12-10）

`easy_private.legacy_profile_claims` 为空，因此**当前可归属行数为 0**，迁移必须等待认领确认。

| kind | 分类 | 行数 |
|---|---|---|
| set | 未认领（档案存在但未认领） | 295 |
| set | 未认领（`self` 遗留档案） | 19 |
| set | 未认领（墓碑，payload 已清空） | 9 |
| activity | 未认领（墓碑） | 50 |
| backup | 未认领（墓碑） | 1 |
| profile | 待认领 | 4 |
| movement | 全局（无 profileId） | 2 |

合计 380 行，与 `public.gym_items` 一致。`profile` 行的归属键是 `item_id`，
`set`/`activity` 等的归属键是 `payload.profileId`，迁移工具按此区分。

## 10. 多档案认领的约束现状

实库确认两处唯一约束都会阻止"一个账户认领多个遗留档案"：

- `accounts_legacy_profile_id_key`: `UNIQUE (legacy_profile_id)`
- `legacy_profile_claims_owner_id_key`: `UNIQUE (owner_id)`

按已确认的决定（两个同名"何"档案独立保留、禁止按姓名合并），
若最终确认两者属于同一自然人，则需要**独立增量迁移**解除
`legacy_profile_claims_owner_id_key`，并保留 `PRIMARY KEY (room_id, legacy_profile_id)`
以继续防止同一遗留档案被多个账户重复认领。

该增量迁移**未执行**，需随生产授权一并批准，并配套回滚脚本。

## 11. 本轮新增（第二个提交起）

- `src/account/boot.mjs`：账户会话接入——默认关闭的功能开关、epoch 防污染、
  作用域冻结与生命周期、受保护门禁、退出前未同步保护。
  修复了一个真实并发缺陷：`restore()`/`login()` 原先不递增 epoch，
  并发调用时旧结果可覆盖新结果；现已修正并有回归测试。
- `src/account/migrate.mjs`：迁移规划与核对——仅按显式认领归属、
  保留原始 ID/payload/日期/墓碑/修订、未确认记录隔离、确定性幂等、
  摘要与墓碑核对、仅增量回滚。
- `tests/isolated/`：真实 PostgreSQL 19 隔离验证（19/19 通过）与已部署 DDL 夹具。

## 12. 隔离验证证据

`node tests/isolated/account-isolation.db.mjs` → **19/19 通过**。
使用真实 PostgreSQL 19 与实际部署的 DDL，仅模拟 Supabase Auth 表面
（`auth.users` / `auth.sessions` / `auth.uid()` / `auth.jwt()`），
**不连接生产项目**。覆盖：匿名拒绝、A/B 互相不可见、伪造 `owner_id`/`profileId` 被拒、
`expected_seq` 冲突不静默覆盖、幂等重放不产生重复、停用/未激活/会话撤销后拒绝、
直接表访问被拒、管理员需 owner + AAL2 且只返回脱敏与聚合、激活门禁仅 service_role、
激活失败后阻断重试、停用会撤销会话并写审计。

**这不等同于生产验收**：生产尚无任何账户，真实双账户验证仍需在生产切换授权后执行。

## 13. 认证服务竞态缺陷（已修复）

`account-service.mjs` 的 epoch 守卫原先在**第一次 `await` 之后**才捕获，
因此并发登录时两个调用都能成功返回账户，被取代的旧身份仍可能被发布。
已改为在操作开始前捕获（`meAt(started)`），`login` 与 `restore` 各自传入起始 epoch。
新增 `tests/account-service-race.test.mjs` 覆盖：并发登录只有一个落地、
退出/登出事件使在途读取失效、跨身份账户被拒、无会话不查询私有接口、
网络失败不被当作登出。

## 14. 隔离测试门禁

- `expectError` 现同时校验**是否失败**与**失败原因**；并内置两条反向自检，
  证明"无异常"与"无关异常"都会被拒绝，不会再假通过。
- 数据库目录改为每轮 `mkdtemp` 独立私有目录，端口随机，避免并发互相污染。
- 新增 `.github/workflows/account-isolation-db.yml`：固定 Node 22 与
  `embedded-postgres@19.0.0-beta.20`，安装后校验版本，再运行真实数据库隔离测试
  与全部账户单元套件。

### 依赖说明

`embedded-postgres` **没有稳定版本**，全部为 `-beta`；已固定精确版本并校验。
Supabase CLI 需要 Docker，本机与 CI 均不可用，因此完整 Supabase Auth 隔离环境
尚未建立；当前隔离测试模拟 Auth 表面（`auth.users`/`auth.sessions`/`auth.uid()`/`auth.jwt()`），
**不等同完整 Supabase Auth 验证**。

## 15. 持久化任务清单

- [x] 账户模块移植到当前 main（服务、缓存）
- [x] 账户作用域存储适配层
- [x] 激活服务处理逻辑
- [x] 真实 PostgreSQL 隔离验证（21/21）
- [x] 认证服务与接入层并发竞态测试
- [x] 历史迁移规划器、核对与实库 dry-run
- [x] 隔离测试纳入独立 CI 门禁
- [ ] supabase-js 接入与完整 Supabase Auth 隔离环境（CLI 需 Docker）
- [ ] `easy-account-activate` Edge Function 入口与隔离部署验证
- [ ] 登录/受保护页面/账户切换接入正式软件（默认关闭开关）
- [ ] 健康数据账户授权契约（与 OpenCode）
- [ ] 备份与恢复门禁对齐（与 TRAE）
- [ ] Dexie/IndexedDB 统一存储适配层预留（本轮不迁移）
- [ ] 旧共享入口退役准备

## 16. 最终账户规则（V6.0）

- 切换账户必须重新验证目标账户密码；验证失败时旧作用域被冻结且会话降级为匿名（fail-closed）。
- 密码重置由现有 Supabase 管理员执行；重置后必须处理旧会话与设备登录状态。
- 不提供付费短信、备用邮箱或复杂找回流程。
- 两个账户完全独立，不开发跨账户共享。
- 健康数据：本人小米设备数据仅属于何账户；归属契约与设备接入方统一。
- 旧产品文档已更新：`PRODUCT.md` 末尾「独立账户最终规则」为当前权威，
  明确废止共享房间口令方案，防止后续重新引入共享账号体系。
