# Easy Pro 核心域核对与需求追踪（TRAE M4）

本文件是**核心业务 / 数据架构 / 账户 / 同步 / 小米健康 / 底层代码治理**域的统一核对与追踪记录。
产品界面与交互需求的逐项对照仍以 `docs/development/final-requirements-status.md`（PR #108 分支）为准，两者不得互相矛盾；本文件只补充底层域的源码证据、状态与阻塞。

状态取值：`NOT_STARTED` / `IN_PROGRESS` / `PARTIAL` / `BLOCKED` / `NOT_VERIFIED` / `VERIFIED` / `RELEASED`。
代码存在 ≠ 功能完成；自动化通过 ≠ 真机通过；PR 合并 ≠ 线上发布。

## 0. 基线与核对方法（2026-12-11）

| 项目 | 值 | 证据 |
|---|---|---|
| main HEAD | `2fe2b52`（Merge PR #109） | `git ls-remote` + `git log origin/main` |
| gh-pages HEAD | `f406143`（Publish 3.9.7 from `2fe2b52`） | `git log origin/gh-pages` |
| 线上版本 | `3.9.7`，`schema 1`，sha256 `710fd484…e418c` | `https://h1509426121-pixel.github.io/gym-map/version.json` |
| 线上 sw.js | 与 main `dist/sw.js` SHA 一致（`2610d390…fa18`） | 两次 `sha256sum` 比对 |
| 线上 index.html | SHA `710fd484…e418c`，与 main `dist/index.html` 及 `version.json` 完全一致（1,758,461 字节） | 重试下载后 `sha256sum` 比对 |
| 本地构建 | `node build.mjs` 输出 SHA 与 main `dist` 完全一致，工作区无差异 | 构建后 `git status` 为空 |
| 单元测试 | `node --test tests/*.test.mjs` → 177 通过 / 0 失败 | 本机执行 |
| main CI | run #387（Merge #109）SUCCESS | Actions 页面 |
| 开放 PR | 21 个；其中 #104、#105 的 head 已是 main 祖先（内容经 #107 合入，PR 仍开着） | `git merge-base --is-ancestor` |
| 开放 Issue | #79（账户迁移备份与对账契约）、#71（灾备验收证据） | Issues 页面 |

说明：本次会话开始时工作区位于 `account-privacy-v2`（`0cbe51f`），比 main 少 178 个文件、约 3.1 万行，**不可作为基线**；已切换到基于最新 `origin/main` 的独立分支。`account-privacy-v2` 未合并，内容已被 main 的 B01/B02 账户体系取代。

## 1. 现状清单

### 1.1 已实现且测试通过
- 底栏三入口（身体 / 训练 / 数据）及连续滑动顺序：`src/index.html:254-258`、`src/app-navigation.js:76`（恢复为独立一级 pane，非数据页子项）。
- 账户存储隔离与身份纪元防串号：`src/account/storage-scope.mjs:29-64`（`freeze`）、`src/account-scope.js:25-53`（`epoch` / `stale`）、`src/account/account-cache.mjs:42-70`（RPC 前校验 session 与 owner）。单测 + 隔离库 CI 覆盖。
- 账户模式云同步主链路：`src/journal.js:2469-2491`（暂存 → push → 冲突处理 → pull → 合并），队列唯一来源为 account-cache 的 pending（`expected_seq`），push 不推进 pull 游标（`account-cache.mjs:186`），不确定投递先落盘 `attempted`（`169-172`）。
- 迁移计划幂等与回滚：`src/account/migrate.mjs:20-122`，`tests/account-migrate.test.mjs` 证明重复迁移一致、源数据变化即拒绝、回滚只删仍匹配序号的记录。
- 构建可复现、发布门禁、177 项单测、发布校验（`ops/release_checks.py`）。

### 1.2 已实现但未完整验证
- 小米健康读取链路（Web）：`src/measurements.js:200-333`（`health_read` / 账户 `readHealth`、授权上下文、缓存、过期、owner 校验）。**无真机、无生产绑定验证**。
- 小米健康采集桥：`scripts/xiaomi_sync_bridge.py`（`mifit` SDK → `easy_v2_health_ingest`，受限数据库角色，事务内校验 owner，不符即回滚）。**未在本环境执行，生产 SQL 标注为 PROPOSAL 未应用**（`scripts/sql/easy_v2_health.sql:1-8`，且 `auth.users` 为空）。
- 账户登录 / 会话恢复 / 退出保护：`src/account/account-service.mjs:36-84`、`src/account-entry.js:166-190`（有未同步记录时禁止退出）。真实后端端到端未验证。
- 冲突处理“保留双方”：`src/journal.js:2422-2468`。`body:` / `plan:` 自然键冲突与“删除 vs 更新版本”均 fail-closed（报错保留本地），**未做产品化冲突展示**。
- 本机回收站：`src/journal.js:2014-2024`（30 天、上限 200、恢复生成新 ID）。
- 备份 / 恢复 / IndexedDB 快照：`src/record-core.js`、`src/app-settings.js:252`（`easy-pro-device-snapshots-v1`）。灾备演练仅有合成自测，Issue #71 跟踪真实证据。

### 1.3 已开发但未合并
- PR #108（`dev/final-requirements-20261211`）：底栏「身体→恢复」、恢复页估算、今日训练去重、数据首页顺序、一人一账户、首次启动登录页；CI 绿。**基于 3.9.6（`20b5297`），未 rebase 到 3.9.7**。
- PR #110（`test/legacy-sw-compat`）：真实 Service Worker 作用域的旧版更新兼容测试；**CI 失败**，日志需登录查看。
- PR #106（历史双入口方案）、#67 / #68（历史双导航）：按最终方案不得作为最终设计合并。
- PR #100 已被 #102 取代；#1 / #10 / #12 / #31 / #41 / #70 / #73 / #74 / #75 / #76 / #81 / #82 / #86 / #88 仍开着且 head 不在 main。

### 1.4 尚未开发
- 跨设备回收站（删除 / 恢复状态跨设备一致、冲突、离线补传、恢复后一致性）。
- 同步冲突的自动无损合并规则与冲突版本的人工处理界面。
- 17 类同步场景的逐项验证矩阵（仓库内无该清单）。
- 设备绑定 / 解绑 / 更换 / 多设备切换的用户可见入口与状态机（当前仅服务端 `health_device_access` 映射）。
- 注册、密码重置（客户端无 `signUp` / `resetPassword`；登录页写明“忘记密码请联系管理员重置”）。
- 正式账户 → 本机模式的数据归属转换（登出后账户作用域数据保留但本机模式不可见）。
- 设备数据的来源完整性（Web 层）与手动/设备冲突规则、去重键。

### 1.5 新旧方案冲突
- 底栏命名：main 为「身体」，最终方案为「恢复」（PR #108 已改，未合并）。
- 账户模式人数：main 允许账户内多训练人；PR #108 收敛为一人一账户。
- 根目录 `ACCOUNT-DELIVERY.md` 声称“账户同步未打通 / 需实现传输层”，与 main 现状（B02-C 已合入）矛盾，属过期交接文档。
- `scripts/xiaomi_sync_bridge.py:8-10` 文档字符串声称“未实现写入 Supabase”，但 `push()` 与 `--sync` 已实现。
- 设备面板指标文案不一致：概览「脂肪量」取 `fatMass`（`measurements.js:86,464`），历史行显示「肌肉量」取 `muscleMass`（`measurements.js:349`）。

### 1.6 重复 / 历史遗留
- 遗留样式文件：`src/styles/daily-legacy.css`、`src/styles/scheme-c-legacy.css`（需逐条确认引用后再删）。
- 58 个未合并远程分支、21 个开放 PR（见 1.3）。
- 过期文档：根目录 `ACCOUNT-DELIVERY.md`、桥脚本 docstring。
- 旧导航残留（第四入口 / 双入口 / 营养一级入口）需按最终方案逐项核查后再删，**不得仅凭搜索不到引用就判定无用**。

### 1.7 需要真实手机 / 真实账户 / 人工授权
- 小米健康真机读取、授权拒绝 / 过期 / 取消 / 重新授权、设备绑定与解绑、多设备切换、重连恢复同步。
- 断网 / 恢复 / 手机重启 / APP 重启 / 多次同步 / 重复数据 / 时间戳异常 / 账户切换后重同步的真机验证。
- 正式账户启用、`easy-account-activate` Edge Function 部署、生产数据库迁移与备份恢复演练、旧版 Android 客户端真机升级。
- 线上 `index.html` 全量字节核对已完成（SHA 与 main `dist` 一致）。

## 2. P0 需求追踪表

| 编号 | 最终需求 | 当前源码 | 负责人 | 分支 / PR | 测试 | 真机 | 剩余问题 | 状态 |
|---|---|---|---|---|---|---|---|---|
| H-01 | 官方 / Health Connect / 现有授权渠道可读小米健康，明确设备、系统版本与权限 | `scripts/xiaomi_sync_bridge.py`（`mifit` 非官方 SDK）、`src/measurements.js` | TRAE | 待建 | 无 | 无 | **采集方式为非官方 SDK，需用户确认是否继续**；无 Health Connect 路径 | BLOCKED |
| H-02 | 首次授权 / 拒绝 / 过期 / 取消 / 重新授权 / 绑定 / 解绑 / 更换 / 多设备 / 重连恢复 | 读取侧状态机 `measurements.js:230-333`；绑定仅服务端映射 | TRAE | 待建 | 单测级 | 无 | 无用户可见绑定入口；解绑 / 更换 / 多设备无实现 | PARTIAL |
| H-03 | 指标：体重 / 体脂率 / 脂肪量 / 骨骼肌 / 肌肉量 / BMI / 内脏脂肪等 | 桥支持 11 项体成分 + 睡眠 + 心率；Web 仅展示 4 项体成分 + 睡眠 3 项 | TRAE | 待建 | 无专项 | 无 | Web 展示指标不全；BMI / 内脏脂肪 / 骨量等未展示 | PARTIAL |
| H-04 | 保留来源、时间戳、时区、单位、设备标识 | DB 有 `source` / `time_precision` / `device`；**Web `normalizeHealthPayload`（`measurements.js:173-199`）丢弃 source / 时区 / 设备标识** | TRAE | 待建 | 无 | 无 | 需在 Web 层保留并展示来源与时区 | NOT_VERIFIED |
| H-05 | 不得把无来源数据伪装成设备数据 | `measurements.js:183` 在缺 `fat_mass_kg` 时用体重×体脂率**推导**脂肪量并作为设备指标展示 | TRAE | 待建 | 无 | 无 | 推导值必须标注或移除 | NOT_VERIFIED |
| H-06 | 手动与设备记录互不覆盖、可分别识别 | 手动存 `gym-map-measurements-v1`（按 profile+day），设备仅只读展示，两套存储不互通 | TRAE | — | 现有回归 | 无 | 手动记录无显式 `source` 字段；无同时间不同值的冲突规则 | PARTIAL |
| H-07 | 相同设备记录不重复导入 | DB `UNIQUE(owner_id, measured_at)` + 同源保护（`easy_v2_health.sql`）；Web 无去重键 | TRAE | 待建 | 隔离库 CI | 无 | Web 层无去重；生产 SQL 未应用 | NOT_VERIFIED |
| H-08 | 删除设备 / 取消授权不误删历史 | 取消授权仅清空设备缓存与授权，手动历史不受影响 | TRAE | — | 无专项 | 无 | 需补专项回归 | NOT_VERIFIED |
| A-01 | 注册 / 登录 / 退出 / 密码验证 / 密码重置 / 持久化 / 过期 / 切换 | 登录、退出、会话恢复、改密码、激活（`account-service.mjs`）；无注册、无重置 | TRAE | 待建 | 单测 + 隔离浏览器 | 无 | 激活依赖未部署的 `easy-account-activate` | PARTIAL |
| A-02 | 本机模式、本机↔正式账户互转、数据迁移与归属 | 本机模式标记 `easy-pro-account-local-mode`；升级 / 认领走 `migrate.mjs` | TRAE | 待建 | 迁移单测 | 无 | 账户→本机无转换；生产认领未授权 | PARTIAL |
| A-03 | 切换后旧账户异步请求不得写入新账户 | `epoch` / `stale` / `freeze` / RPC 前 session 校验 | TRAE | — | 单测 + 隔离 CI | 无 | 需逐入口复核（同步回调、草稿、健康刷新） | NOT_VERIFIED |
| A-04 | 凭据不得写入备份 | `collectDeviceBackup` 排除凭据类键（`ACCOUNT-DELIVERY.md` 记录） | TRAE | — | 行为测试 | 无 | 需在当前 main 复核 | NOT_VERIFIED |
| S-01 | 17 类同步场景逐项验证 | 主链路已实现；仓库无场景矩阵 | TRAE | 待建 | 部分 | 无 | 需建立矩阵并逐项验证 | NOT_VERIFIED |
| S-02 | 离线队列、断网补传、重登恢复、失败重试 | 持久化 outbox + 账户 pending；`shouldSyncPassively` 退避 | TRAE | 待建 | 部分 | 无 | 重登恢复、真实断网未验证 | NOT_VERIFIED |
| S-03 | 冲突处理、重复去重、删除同步 | 保留双方 + 自然键 fail-closed；墓碑删除可同步 | TRAE | 待建 | 部分 | 无 | 无自动无损合并；无冲突 UI | PARTIAL |
| T-01 | 跨设备回收站（删除 / 展示 / 撤销 / 永久删除 / 多设备同步 / 冲突 / 离线补传 / 恢复一致性） | 仅本机 `_localTrash`（30 天 / 200 条 / 恢复生成新 ID） | TRAE | 待建 | 无 | 无 | 回收站副本不同步；另一设备无法恢复；保留期限待用户确认 | NOT_STARTED |
| T-02 | A 删除后 B 不得自动复活 | 远端墓碑会跳过本地 pending 键（`applyItemsToData` `skipKeys`）；冲突时本地版本以**新 ID** 另存 | TRAE | 待建 | 无专项 | 无 | 需专项回归证明无同 ID 复活；`body:` / `plan:` 为 fail-closed | NOT_VERIFIED |
| M-01 | 旧结构兼容、迁移中断 / 重复 / 回滚、账户隔离迁移 | `migrate.mjs` + 备份校验 + 回滚 | TRAE | — | 单测 | 无 | 生产操作未授权 | NOT_VERIFIED |
| M-02 | 备份完整性、恢复一致性、不可变 ID | JSON 校验和、预览后应用、不重放待同步操作、不覆盖已有记录 | TRAE | — | 行为测试 + 合成演练 | 无 | 真实恢复演练证据见 Issue #71 | NOT_VERIFIED |
| C-01 | 旧导航 / 双入口 / 第四入口残留实际删除 | main 已是三入口；旧方案存在于历史分支与文档 | TRAE | 待建 | — | — | 需逐项确认引用后删除，含旧 CSS / 图标 / 测试 / 开关 | NOT_STARTED |
| C-02 | 无用代码、重复实现、过期文档清理 | 已知：根目录 `ACCOUNT-DELIVERY.md`、桥 docstring、遗留 CSS | TRAE | 待建 | — | — | 保护清单：迁移、备份兼容、离线队列、账户隔离、不可变 ID | NOT_STARTED |

## 3. 需用户决定（不得由 AI 决定）

1. 小米健康采集是否继续使用现有非官方 `mifit` SDK（现状），或改为官方 / Health Connect 路径。
2. 跨设备回收站保留期限、永久删除规则、冲突展示与人工处理方式。
3. 同步冲突：是否接受“保留双方 + 自然键 fail-closed”，或需要自动无损合并规则。
4. 正式账户启用、激活 Edge Function 部署、生产迁移与切换时间。
5. 设备绑定 / 解绑是否需要用户可见入口。
6. 是否授权推送分支并由授权身份创建 PR（当前环境 `gh` 未登录）。

## 4. 阻塞与未授权

- 无真实手机、无小米账号授权、无生产数据库写权限：H-01~H-08、A-01~A-04、S-01~S-03、T-01~T-02 的真机与生产部分一律 `NOT_VERIFIED`，不得伪造。
- 未经授权不合并 main、不改 gh-pages、不操作生产数据库、不启用正式账户。
- 线上六项资源中 `index.html`、`sw.js`、`version.json` 已完成字节核对；`manifest.webmanifest` 与两个图标本次未单独比对。

## 5. 执行顺序与分支计划（每模块独立分支 + PR）

1. `trae/m4-health-provenance`：Web 层保留设备来源 / 时区 / 单位 / 设备标识；停止把推导脂肪量当作设备数据；指标展示补齐。纯展示与数据映射，无 schema 变更。
2. `trae/m4-sync-scenarios`：建立 17 类场景矩阵 + 隔离测试（新增 / 修改 / 删除 / 恢复 / 重复 / 中断 / 离线 / 重登 / 多设备 / 冲突 / 去重 / 备份 / 恢复 / 账户隔离）。
3. `trae/m4-trash-cross-device`：跨设备回收站设计与实现（依赖第 2 项的冲突与墓碑结论）。
4. `trae/m4-account-local-mode`：本机↔账户互转与归属、注册 / 重置的接口契约（与 CodeBuddy 约定接口，不改其 UI 文件）。
5. `trae/m4-legacy-cleanup`：旧导航残留与无用代码清理（先证据清单，后删除；保护清单逐项复核）。
6. 真机与生产部分：等待用户授权与设备，按 `NOT_VERIFIED` 单独列出。
