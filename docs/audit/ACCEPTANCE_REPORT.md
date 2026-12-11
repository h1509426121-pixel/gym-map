# Easy Pro 独立验收报告（Qoder 独立质量 / 测试 / 安全审计）

- 审计人：Qoder（独立审计角色，不参与 TRAE / CodeBuddy 的开发分工）
- 审计日期：2026-12-11
- 审计工作树：`qoder/easypro-work`（基线 `origin/main` = `2fe2b52`，Easy Pro 3.9.7）；交付分支：`audit/final-acceptance-20261211`（基准 `2fe2b52`）
- 本次**未修改任何生产源码、未合并、未发布、未连接生产数据库**；四份审计交付物提交于独立审计分支 `audit/final-acceptance-20261211`，仅含审计材料
- 本次新增（已提交于独立审计分支，未进入 `main`）：`docs/audit/ACCEPTANCE_REPORT.md`、`docs/audit/MASTER_REQUIREMENTS.md`、`tests/audit/final-requirements.test.mjs`、`tests/audit/local-mode-usable.browser.mjs`

## 0. 基线与核验方法

| 项 | 值 | 核验方式 |
| --- | --- | --- |
| `origin/main` | `2fe2b52`（Merge PR #109，Easy Pro 3.9.7） | `git log -1 origin/main` |
| `origin/gh-pages` | `f406143` | `git rev-parse origin/gh-pages` |
| 线上版本 | 3.9.7，`version.json` sha256 `710fd484…e44e418c`，与本地 dist 一致 | 2026-12-11 重新抓取比对 |
| 线上底部导航 | 3 个入口，顺序 `view-recovery` / `view-journal` / `view-data`，文案 **身体 / 训练 / 数据** | 2026-12-11 重新抓取 |
| 打开的 PR | 21 个（其中 8 个草稿），13 个 CONFLICTING | `gh pr list` |
| 生产数据库 | **未连接、未核验**（无授权） | — |
| 真实手机 / 小米账户 | **无**（全部相关项标记 NOT_VERIFIED） | — |

方法：先读源码与契约，再逐条用可执行证据核验（node 单测、真实 PostgreSQL 隔离门、真实浏览器、线上产物比对）。所有子代理结论均由我本人复核到具体代码行或运行输出，未直接转述。

---

## 1. 已通过项目（有可执行证据）

| # | 项目 | 证据 |
| --- | --- | --- |
| 1 | 构建、静态检查、177 项单测、发布产物校验、测试 lint | `npm run test:fast` 全绿（177/177） |
| 2 | 账户隔离的真实数据库门（角色 + RLS + 管理员 AAL2 + 激活门 + 停用撤销会话） | `node tests/isolated/account-isolation.db.mjs` 29/29 |
| 3 | 账户端到端（真实浏览器 + 真实构建页面）：登录、刷新恢复、离线队列不重复上传、冲突保留双版本、跨账户不可见、备份不可跨账户恢复、登出清理界面、会话失效关闭私有视图、新设备恢复 | `node tests/isolated/account-e2e.browser.mjs` 57/57 |
| 4 | 账户入口页（开关关闭不挂载、开关开启先登录、密码显隐、错误凭据提示、本机入口、设置内复用同一登录页） | `node tests/isolated/account-entry.browser.mjs` 17/17 |
| 5 | 视觉回归（320 / 360 / 390 / 430 × 明暗） | `tests/scheme-c-ui.mjs` 通过 |
| 6 | 交互回归（连续滑动、计划翻页、手势归属、取消、返回层级、人员菜单） | `tests/interaction-gestures.mjs` 通过 |
| 7 | 账户模式**禁止**回退到共享房间同步 | `src/journal.js:2537` `sharedRpcForbidden()`；无 owner 时只报"请先登录账户，本机私人记录已锁定" |
| 8 | 异步账户切换保护（epoch + `stale()` + 冻结旧作用域） | `src/account/boot.mjs:22-24,59-72`；E2E"starting a switch locks the previous device context" |
| 9 | 备份不含密码 / 令牌 / 凭据类键 | `src/record-core.js:278` `CREDENTIAL_KEY`；锁定态导出实测无凭据键 |
| 10 | 备份恢复拒绝跨账户与无 owner 的账户数据 | `src/record-core.js:315-330`；E2E"an account backup cannot be restored without the verified owner" |
| 11 | IndexedDB 快照按 owner 过滤，读取内容前复核 owner/epoch | `src/app-settings.js` `snapshots()` / `selectedSnapshot()` |
| 12 | 冲突保留同一记录的两个版本（不推断归属） | E2E"conflict keeps both server and local versions / conflict copies are both present locally" |
| 13 | 回收站恢复在界面上明确告知"恢复为一条新记录" | `src/app-settings.js` `renderTrash()` 确认文案 |
| 14 | 线上产物与 main 一致、3.9.7 已发布可访问 | 线上 `version.json` sha256 与本地 dist 一致 |

## 2. 未通过项目（缺陷，详见附录 A）

| ID | 等级 | 摘要 |
| --- | --- | --- |
| P0-1 | P0 | 旧共享房间仍可被匿名读写；客户端硬编码口令与 publishable key 随包发布；健康数据仍是"单例 owner + 共享口令"，未账户化 |
| P0-2 | P0 | 账户切换失败后旧账户会话残留，刷新即静默回到旧账户（账户串号） |
| P1-1 | P1 | 账户模式选择"在本机使用"后应用锁定为空白：既有本机记录不可见、无法新增记录 |
| P1-2 | P1 | 账户缓存损坏后无恢复路径；登出不清理该账户缓存 |
| P1-3 | P1 | 账户同步不迁移旧身体记录，历史数据迁移不完整 |
| P1-4 | P1 | 健康写入契约漂移（隔离测试验证的是另一套函数/冲突键），且该隔离测试因缺少外部夹具无法运行 |
| P1-5 | P1 | 应用内没有小米健康的授权 / 绑定 / 解绑 / 重新授权流程 |
| P2-1 | P2 | 底部导航文案为"身体"，不是最终需求的"恢复"（源码、dist、线上均如此） |
| P2-2 | P2 | 恢复页缺少性别与正/背面切换控件（代码仍绑定并维护该状态） |
| P2-3 | P2 | 登录页使用固定 `100dvh`，未跟随视口变量，键盘弹起时不收缩 |
| P2-4 | P2 | 账户模式未登录 / 锁定态导出的备份 `owner=null` 且内容为共享房间旧数据，与界面"空"状态不一致 |
| P2-5 | P2 | 回收站恢复生成新 ID 副本，原记录在云端保持删除，跨设备一致性需人工核对 |
| P2-6 | P2 | 同步冲突只保留双版本，没有人工解决入口 |
| P2-7 | P2 | 账户模式锁定态仍有模块写入旧共享键 |
| P3-1 | P3 | 无 `.gitattributes`，Windows 检出（CRLF）导致构建失败 |
| P3-2 | P3 | `ops/dev.py` 在 Windows 返回反斜杠路径，`tests/test_release_dev.py` 失败 |
| P3-3 | P3 | `scripts/backup-cycle.py` 依赖 `fcntl`，Windows 无法运行 |
| P3-4 | P3 | 两个健康相关测试未接入任何 CI workflow |
| P3-5 | P3 | 本地 E2E 无法使用锁定的 Chromium 版本（下载三次未完成），只能用替代版本运行 |

## 3. 尚未实现项目

| 项目 | 说明 |
| --- | --- |
| 自助注册 | 源码中无 `signUp`；当前是"受邀开户"模型（PR #12 标题亦为 invited accounts）。**是否属于最终需求需产品确认** |
| 密码找回 / 重置 | 源码中无 `resetPassword` 或任何找回入口；用户忘记密码后无自助恢复路径 |
| 应用内小米健康授权 / 绑定 / 解绑 / 重新授权 | 仅有状态文案（`src/measurements.js:292-293`），无表单；真实导入依赖仓库外 `scripts/xiaomi_sync_bridge.py`（mifit） |
| 账户模式下的旧身体记录迁移 | 见 P1-3 |
| 冲突的人工解决入口 | 见 P2-6 |
| 恢复页性别 / 正背面切换 | 见 P2-2 |
| 最终导航文案"恢复" | 已由 PR #108 实现，但该 PR 与 main 冲突，尚未合并发布 |
| 账户模式启用开关 | 应用内**没有任何代码写入** `easy-pro-account-opt-in`；只能通过 `?epaccount=1` 或手工写 localStorage 启用 |

## 4. 真实设备未验证项目（NOT_VERIFIED）

以下全部标记 **NOT_VERIFIED**：本次没有真实手机、没有小米账户授权、没有生产账号、没有连接生产库。**未使用任何模拟数据冒充真机结果。**

| 类别 | 未验证项 |
| --- | --- |
| 小米健康 | 授权流程、设备连接、数据导入与更新、离线补传、网络恢复、取消后重新授权、账户切换后的归属、应用重启后的历史数据显示 |
| 登录与账户 | 注册、登录、退出、密码校验、密码找回、会话保持、会话过期、账户切换、本机模式、本地↔账户模式切换、跨账户隔离（真机） |
| 云同步 | 多设备并发编辑、跨设备删除与恢复、真实弱网 / 断网、异常中断 |
| 兼容性 | 旧版 Android 客户端的数据兼容与自动更新（PR #109 / #111 均为代码级修复，未在真机验证） |
| 生产库 | `anon` 是否仍可执行 `gym_pull` / `gym_push` / `health_read` / `header_room_id()`（需管理员只读核验） |

阻塞条件：需要一台真实手机、一个小米账号的授权、一个可登录的生产/预发账号，以及管理员对生产库的只读核验授权。

## 5. 数据安全风险（P0 专项 10 项逐条结论）

| # | 检查项 | 结论 | 证据 |
| --- | --- | --- | --- |
| 1 | 备份只包含当前已验证账户的数据 | **不通过** | 账户已登录时通过；未登录 / 锁定 / 本机模式时导出 `owner=null` 且内容为共享房间旧键（实测：`gym-map-training-v1` 含 1 组记录）。`src/app-settings.js:216-217` + `src/record-core.js:289-309` |
| 2 | 备份不含密码 / 令牌 / 凭据 | 通过 | `CREDENTIAL_KEY` 正则 + 锁定态导出实测无凭据键 |
| 3 | IndexedDB 快照按账户隔离 | 通过（含一处轻微缺陷） | 按 `owner` 过滤；`selectedSnapshot()` 读取前复核 owner/epoch。`refreshSnapshots()` 缺复核，但只影响列表元数据（时间 / 大小），内容读取仍会抛"账户已切换" |
| 4 | 恢复使用正确的账户数据键 | 通过 | `planDeviceRestore` 校验 `callerOwner`；E2E 断言 |
| 5 | 账号切换后旧请求污染新账号 | 通过 | epoch + `stale()` + 冻结旧作用域；E2E 断言 |
| 6 | 异步账户切换保护可靠 | 通过 | `src/account/boot.mjs:22-24` |
| 7 | 云同步使用当前账户身份 | 通过 | `performAccountSync` + 共享房间禁止（`src/journal.js:2537`） |
| 8 | 旧共享数据键导致泄露 | **不通过** | P0-1；且账户模式锁定态仍读 / 写旧共享键（P2-7） |
| 9 | 未授权的跨账户读取 | 数据库层通过，共享房间层**不通过** | 隔离门 29/29；但旧共享入口对 `anon` 开放（P0-1） |
| 10 | 退出登录 / 重新登录后的数据混淆 | **不通过** | P0-2（切换失败会话残留）+ P1-1（本机模式锁定空态） |

### 5.1 特别回查历史 PR #77

PR #77（`dev/account-isolation`，2026-12-10 合并，merge commit `25bcda0`）引入了 `src/account-entry.js`、`src/account-scope.js`、`src/account/*`、`docs/account-isolation.md` 与 `account-isolation-db.yml`。

回查结论：

1. **它引入的隔离机制在"已登录账户"路径上确实有效**——真实数据库门 29/29、账户 E2E 57/57 都通过。
2. **但它的"未登录 / 本机模式 / 切换失败"分支没有被任何测试覆盖**，本次在其中发现 4 个缺陷：P0-2（`boot.mjs` 切换失败不清会话）、P1-1（`account-scope.js` 与 `account-entry.js` 使用不同标志键）、P1-2（`account-cache.mjs` 的 `clearForLogout` 从未接入生产代码、`CACHE_UNREADABLE` 无恢复路径）。
3. **PR #77 自带的 `docs/account-isolation.md` 已声明两项风险未关闭**（第 43-50 行）：旧共享入口仍对 `anon` 开放；健康数据未账户化（`health_read` 仍是单例 `owner_id` + 共享口令，体测 8 行、日摘要 28 行均属该唯一 owner）。
4. 现有测试 `tests/account-boot.test.mjs` 只断言"切换失败后状态为 anonymous、作用域冻结"，**没有断言持久会话是否被清除**，因此过去的全绿并不能说明问题已解决。

## 6. 旧代码冲突与分支现状

| 分支 / PR | 状态 | 冲突点 |
| --- | --- | --- |
| #108 `dev/final-requirements-20261211` | 打开，CONFLICTING | 基于 3.9.6，main 已是 3.9.7；改动 28 个文件（15 个 src），含 `account-entry.js` / `journal.js` / `measurements.js` / `record-core.js` —— **与 TRAE 的核心文件高度重叠**。它实现了"恢复"文案等最终需求 |
| #106 `product/simplify` | 草稿，CONFLICTING | 双入口历史方案。**按共同开发规则不得作为最终设计合并** |
| #111 `fix/legacy-boot-compat` | 打开，MERGEABLE | 修改 `src/index.html` 与 `tests/mobile-smoke.mjs`，与 #108 同文件，合并顺序需协调 |
| #104 / #105 | 草稿，MERGEABLE | 与 `origin/main` **无差异**（内容已在 main），属可关闭的过期 PR（不得由我关闭） |
| #74 `codebuddy/qa-data-reliability` | 打开，CONFLICTING | add/add 冲突 |
| #12 `account-privacy-v2` | 草稿，MERGEABLE | 账户隐私基础（staging） |
| `origin/trae/agent-ZID01w` | 完全分叉 | ahead 17 / behind 426，根目录单文件遗留应用，无 `src/` 与 `dist/`，**不能作为当前架构的参考基线** |
| 行尾 | — | 仓库无 `.gitattributes`，系统 `core.autocrlf=true` → Windows 检出为 CRLF，`scripts/source-bundle.mjs:5-44` 的 LF 精确标记匹配失败 → **Windows 无法构建**（P3-1） |

## 7. 自动化测试结果（2026-12-11，基线 `2fe2b52`）

| 命令 | 结果 |
| --- | --- |
| `npm run test:fast` | **通过**：177/177 单测 + 构建 + 发布产物校验 + 测试 lint |
| `python3 -m unittest discover -s tests -p 'test_release*.py'` | 66 项：**1 失败**（P3-2，真实缺陷）、**2 错误**（Windows 环境：符号链接权限、`fcntl` 缺失）、1 跳过 |
| `node tests/isolated/account-isolation.db.mjs` | **通过 29/29**（真实 PostgreSQL） |
| `node tests/isolated/account-entry.browser.mjs` | **通过 17/17** |
| `node tests/isolated/account-e2e.browser.mjs` | **通过 57/57** |
| `node tests/isolated/health-write.db.mjs` | **无法运行**：依赖仓库外 `HEALTH_JSON` 夹具（`tests/isolated/health-write.db.mjs:104`） |
| `npm run test:e2e` | `scheme-c-ui` 通过；`interaction-gestures` 通过；`mobile-smoke` 在第 520 行离线断言失败 —— **已证明为浏览器替换导致的环境差异**（见下）；脚本因此提前退出，未执行其内置的两个账户套件（已单独运行并通过） |
| `node --test tests/audit/final-requirements.test.mjs`（本次新增） | **8/8 失败**：按最终需求编写，失败即缺陷证据 |
| `node tests/audit/local-mode-usable.browser.mjs`（本次新增） | **5 通过 / 3 失败**：旧版本机模式 4 项通过；账户模式本机路径 3 项失败、1 项通过（无页面错误）。运行所用浏览器为替代版本（见 P3-5） |
| CI：PR #109 run `48793720198`（同一 commit 树） | 浏览器三套件全部成功 |

关于本地 E2E 的说明（必须如实记录）：Playwright 1.51.1 锁定 Chromium build 1161，本机只有 build 1223；三次 `npx playwright install --only-shell chromium` 均未完成（网络侧未返回完整包）。我改用本机已安装的 Chromium 148 作为替代运行。最小复现证明：**该组合下 `context.setOffline(true)` 在导航后失效**（同一文档内 `navigator.onLine=false`，`reload()` 后恢复为 `true`），因此 `tests/mobile-smoke.mjs:520` 期望"网络离线"失败属于环境差异，不是产品缺陷；同一 commit 的 CI 浏览器套件全部成功可作为反证。

## 8. 需要 TRAE 修复的问题（业务 / 账户 / 同步 / 健康）

| ID | 问题 | 建议 |
| --- | --- | --- |
| P0-1 | 旧共享房间匿名可读写 + 健康数据未账户化 | 撤销 `anon` 对 `gym_pull` / `gym_push` / `health_read` / `header_room_id()` 的授权并下线旧路径；账户模式上线前不得再向共享房间写入。**属受保护的生产库变更，需管理员审批 + 独立备份 + 演练 + 回滚** |
| P0-2 | 切换失败后旧会话残留 | `switchTo` 失败分支调用 `service.logout()`（或清除持久会话），并补"切换失败后刷新不得回到旧账户"回归 |
| P1-1 | 本机模式锁定空态 | 统一本机模式标志与作用域开关（同一键，或选择本机模式时关闭账户作用域） |
| P1-2 | 缓存损坏不可恢复、登出不清理缓存 | 登出调用 `clearForLogout`（有未同步变更时先提示）；为 `CACHE_UNREADABLE` 提供重建入口（保留 pending 为待核对材料，不静默丢弃） |
| P1-3 | 账户同步不迁移旧身体记录 | 需产品决策；如迁移，在账户同步路径调用并保持幂等与可回滚 |
| P1-4 | 健康写入契约漂移、隔离测试不可运行 | 以生产事实统一契约，提供仓库内固定夹具，接入 CI |
| P1-5 | 无应用内授权 / 绑定 / 解绑 / 重新授权 | 需产品决策；与"健康数据账户化"一并设计 |
| P2-4 | 锁定态备份导出共享键 | 账户模式未登录时应拒绝导出或明确标注"共享房间旧数据" |
| P2-5 | 回收站恢复生成新 ID | 需产品决策：是否需要"撤销删除"（恢复原 ID）语义 |
| P2-6 | 冲突无人工解决入口 | 保留双版本（已符合要求），建议补冲突列表与人工处理入口 |
| P2-7 | 锁定态写旧共享键 | 账户模式锁定态应拒绝写入，而不是回退旧键 |

## 9. 需要 CodeBuddy 修复的问题（产品交互 / 界面）

| ID | 问题 | 建议 |
| --- | --- | --- |
| P2-1 | 底部导航文案"身体"不是最终需求"恢复" | #108 已实现，需与 main 3.9.7 合并后发布；**不得用 #106 的双入口方案替代** |
| P2-2 | 恢复页缺少性别与正 / 背面控件 | 产品决策：补回控件，或删除 `state.gender` / `state.side` / `aria-pressed` 死代码。当前正背两图同时渲染 |
| P2-3 | 登录页未跟随视口变量 | 改用 `--ep-viewport-height`，并做真机键盘验证 |
| — | 页面归属与旧入口残留 | 最终方案为 恢复 → 训练 → 数据 三个入口；`src/app-navigation.js:76-102` 的 `PAGE_ORDER` 有 4 个滑动站点（3 个底部入口），需确认是否符合最终交互方案（我不自行决定） |

## 10. 最终是否具备发布条件

**结论：不具备"最终产品方案"的发布条件。**

理由（按阻塞程度）：

1. 存在 2 个 P0：旧共享房间匿名可读写 / 健康数据未账户化（P0-1），以及账户切换失败后的会话残留导致的账户串号（P0-2）。
2. 最终导航需求（恢复 → 训练 → 数据）在线上仍是"身体 / 训练 / 数据"；实现该需求的 PR #108 与 main 冲突，尚未合并。
3. 5 个 P1 全部未解决，其中"本机模式锁定空态"会让选择本机模式的用户看到空白且无法记录。
4. 真实设备与生产库相关项全部 NOT_VERIFIED，无法证明小米健康与登录流程在真机可用。

补充说明：

- 线上 3.9.7 与 main 一致、产物校验通过，作为**遗留版本继续运行**没有新增风险；但它不能被当作"最终方案"发布。
- 本次审计**没有**修改生产代码、**没有**合并、**没有**发布、**没有**触碰生产数据库；所有新增文件提交于独立审计分支 `audit/final-acceptance-20261211`，未进入 `main`。
- 仓库中不存在权威的"17 条云同步场景"清单（已检索 `docs/`、`tests/`、`AGENTS.md`、`docs/development/contract.md`）。本报告按用户列出的场景逐条核验，结果见 `docs/audit/MASTER_REQUIREMENTS.md`。

---

## 附录 A：缺陷明细

### P0-1 旧共享房间匿名可读写，健康数据未账户化

- **复现步骤**：从线上页面源码读取 `publishableKey` 与 `defaultPasscode` → 直接调用 `/rest/v1/rpc/gym_pull`（本次**未执行**，避免触碰生产数据）。
- **预期结果**：旧共享入口已撤销 `anon` 授权或已下线；健康数据按账户隔离。
- **实际结果**：`src/journal.js:14-16` 硬编码 `url` / `publishableKey` / `defaultPasscode: [硬编码共享口令，具体值不予披露]`（dist 与线上页面同样包含）；`src/journal.js:233-259` 的 `gymRpc` 携带 `apikey` + `x-gym-passcode`；`docs/account-isolation.md:43-50` 记载 `gym_pull` / `gym_push` / `header_room_id()` / `health_read` 仍授予 `anon`，且 `health_read` 仍是单例 `owner_id` + 共享口令模型。
- **影响范围**：所有未开启账户模式的用户（当前默认）；全部健康数据（体测 8 行、日摘要 28 行）。
- **代码位置**：`src/journal.js:14-16,233-259`；`docs/account-isolation.md:43-50`。
- **测试证据**：源码与线上产物比对；生产库实际授权**未核验**（需管理员只读）。
- **修复建议**：撤销 `anon` 授权并下线旧路径；口令与 publishable key 不得作为访问控制；健康数据账户化后再开放设备同步。

### P0-2 账户切换失败后旧账户会话残留（账户串号）

- **复现步骤**：登录账户 A → `switchTo({phone: B, password: 错误})` → 观察状态 → 调用 `restore()`（等价于刷新）。
- **预期结果**：切换失败后设备不得保留旧账户的可恢复会话，或刷新后仍为未登录。
- **实际结果**：状态变为 `anonymous`（私有视图关闭），但 `service.logout` 调用次数为 **0**，持久会话仍为 A；`restore()` 直接返回 A 并进入 `authenticated`。
- **影响范围**：共用设备场景——用户以为已退出或切换失败，刷新后看到他人账户数据。
- **代码位置**：`src/account/boot.mjs:59-72`（catch 分支只 `lock(ANONYMOUS)`）；`src/account/account-service.mjs:36-42`（`restore` 依赖 `client.auth.getSession()`）；`src/account-entry.js:65`（`persistSession:true, autoRefreshToken:true`）。
- **测试证据**：模块级复现（5 步输出）；`tests/audit/final-requirements.test.mjs` 第 2 项失败。
- **修复建议**：失败分支调用 `service.logout()` 或清除持久会话；补回归测试"切换失败后刷新不得回到旧账户"。

### P1-1 账户模式"在本机使用"进入锁定空态

- **复现步骤**：打开 `?epaccount=1` → 点击"在本机使用" → 观察界面并尝试记录。
- **预期结果**：本机既有记录可见，可继续新增记录。
- **实际结果**：作用域 `enabled=true`、`owner=null`；界面显示"请先添加训练人。"；动作选择按钮 `disabled`；无法新增记录；同一操作在旧版本机模式下全部正常。
- **影响范围**：账户模式下的本机模式与退出登录路径；用户既有本机数据"消失"（数据仍在 localStorage，但不可见）。
- **代码位置**：`src/account-entry.js:84-85`（写 `easy-pro-account-local-mode`）；`src/account-scope.js:11-20`（只读 `easy-pro-account-opt-in` / `?epaccount`）；`src/journal.js:149,163`（`accountLocked()` → `readData()` 返回 `emptyData()`）；`src/journal.js:1016`（写入抛错）；全仓无任何代码写入 `easy-pro-account-opt-in`。
- **测试证据**：`tests/audit/local-mode-usable.browser.mjs`（旧版 4 项通过 / 账户模式 3 项失败）；`tests/audit/final-requirements.test.mjs` 第 3 项失败。
- **修复建议**：统一本机模式标志与作用域开关，或在选择本机模式时关闭账户作用域。

### P1-2 账户缓存损坏不可恢复，登出不清理缓存

- **复现步骤**：使 `easy-pro-account-v2:<owner>` 结构异常 → 触发账户同步；或登录后退出 → 检查本机是否仍保留该账户缓存。
- **预期结果**：缓存异常有重建入口；登出后清理该账户缓存。
- **实际结果**：`CACHE_UNREADABLE` 抛出后无任何清理 / 重建路径；`clearForLogout` 仅在 `tests/account-cache.test.mjs` 中被调用，生产代码 0 处引用。
- **影响范围**：该账户在本机永久无法同步；登出后本机仍保留其缓存与待同步操作（键按 owner 隔离，**不构成跨账户泄露**）。
- **代码位置**：`src/account/account-cache.mjs:20-37,190`。
- **测试证据**：全仓 grep；`tests/audit/final-requirements.test.mjs` 第 7 项失败。
- **修复建议**：登出调用 `clearForLogout`（有未同步变更时先提示）；为 `CACHE_UNREADABLE` 提供重建入口，保留 pending 为待核对材料。

### P1-3 账户同步不迁移旧身体记录

- **复现步骤**：在有旧身体记录的设备上登录账户并同步。
- **预期结果**：旧身体记录按已确认的归属迁移进账户。
- **实际结果**：`backfillLegacyMeasurements` 定义于 `src/journal.js:2499`，仅在 `src/journal.js:2574`（旧共享同步路径）被调用；`performAccountSync`（`src/journal.js:2469-2491`）不调用。
- **影响范围**：账户模式下的历史身体数据迁移不完整。
- **测试证据**：`tests/audit/final-requirements.test.mjs` 第 8 项失败。
- **修复建议**：需产品决策；若迁移，在账户同步路径调用并保持幂等与可回滚。

### P1-4 健康写入契约漂移，隔离测试无法运行

- **复现步骤**：运行 `node tests/isolated/health-write.db.mjs`。
- **预期结果**：验证与生产提案一致的写入契约。
- **实际结果**：第 104 行依赖 `process.env.HEALTH_JSON`，仓库中不存在该文件 → `TypeError [ERR_INVALID_ARG_TYPE]`；其定义的 `public.health_upsert_body/daily`、冲突键 `(owner_id, source, measured_at)`、owner 解析 `public.health_owner_map` 与 `scripts/sql/easy_v2_health.sql`（PROPOSAL：`public.easy_v2_health_ingest`、冲突键 `(owner_id, measured_at)`、owner 来自 `easy_private.health_ingest_map`）不一致；该测试与 `tests/test_xiaomi_bridge_matching.py` 均未被任何 workflow 引用。
- **影响范围**：健康写入的"真实数据库验证"实际为空；SQL 提案从未被自动测试覆盖。
- **测试证据**：`tests/audit/final-requirements.test.mjs` 第 6 项失败；workflow 检索无引用。
- **修复建议**：先统一契约，再让隔离测试覆盖提案函数与冲突键，提供仓库内固定夹具并接入 CI。

### P1-5 应用内没有小米健康授权 / 绑定 / 解绑 / 重新授权

- **复现步骤**：在应用内查找授权或绑定入口。
- **预期结果**：可完成授权、绑定、解绑、重新授权。
- **实际结果**：仅有状态文案（`src/measurements.js:292-293`：无授权 / 未绑定 / 授权过期）；无绑定表单（`tests/measurements-health.test.mjs` 明确断言无绑定表单）；真实导入依赖仓库外 `scripts/xiaomi_sync_bridge.py`（mifit）。
- **影响范围**：设备数据导入无法在应用内完成；取消授权后的重新授权无路径。
- **测试证据**：源码 + 既有测试断言。
- **修复建议**：需产品决策；与健康数据账户化一并设计。

### P2-1 底部导航文案不是最终需求

- **复现步骤**：查看源码、dist 与线上页面的底部导航。
- **预期结果**：恢复 → 训练 → 数据。
- **实际结果**：身体 → 训练 → 数据（`src/index.html:255`；dist 与线上 3.9.7 相同）。入口数量与顺序正确（`tests/mobile-smoke.mjs:100` 只断言 id 顺序，**文案无任何测试**）。
- **测试证据**：`tests/audit/final-requirements.test.mjs` 第 1 项失败；线上抓取。
- **修复建议**：合并 #108 的文案改动后发布。

### P2-2 恢复页缺少性别与正 / 背面控件

- **复现步骤**：打开恢复页，尝试切换性别或正 / 背面。
- **预期结果**：可切换。
- **实际结果**：`src/recovery-ui.js:32-33,154-158` 绑定并维护 `data-recovery-gender` / `data-recovery-side`，但 `src/index.html` 中不存在这两个属性（18 个被引用的 id 全部存在，仅这两个 data 属性缺失）；`#easy-recovery-back-wrap` 无状态隐藏，正背两图同时渲染。
- **测试证据**：`tests/audit/final-requirements.test.mjs` 第 4 项失败；选择器比对。
- **修复建议**：产品决策——补回控件，或删除死代码。

### P2-3 登录页未跟随视口变量

- **复现步骤**：在手机上打开登录页并弹出键盘。
- **预期结果**：登录页随视口收缩，输入框不被遮挡。
- **实际结果**：`src/styles/account.css:2` 使用 `height:100dvh`，而 `src/styles/viewport.css:3,45` 使用 `var(--ep-viewport-height,100dvh)`。
- **测试证据**：`tests/audit/final-requirements.test.mjs` 第 5 项失败。
- **修复建议**：改用 `--ep-viewport-height`；需真机键盘验证（NOT_VERIFIED）。

### P2-4 账户模式锁定态备份导出共享键

- **复现步骤**：账户模式未登录 / 本机模式 / 退出登录 → 设置 → 备份 → 下载。
- **预期结果**：账户模式下备份只含当前已验证账户的数据。
- **实际结果**：备份 `owner=null`，内容为共享房间旧键（实测含 `gym-map-training-v1` 与 1 组记录），而此时界面显示为空白锁定态。
- **影响范围**：用户可能误以为已备份账户数据，或误以为本机没有数据。
- **代码位置**：`src/app-settings.js:216-217`（`currentOwner()` 为 null 时回退）；`src/record-core.js:289-309`（owner 为 null 走旧分支）。
- **测试证据**：真实浏览器导出实测（备份内容已核对）。
- **修复建议**：账户模式未登录时拒绝导出，或明确标注"共享房间旧数据"。

### P2-5 回收站恢复生成新 ID 副本

- **复现步骤**：删除一条记录 → 在回收站恢复 → 在另一台设备同步。
- **预期结果**：需产品明确：恢复应撤销删除（恢复原 ID）还是生成新记录。
- **实际结果**：`restoreTrash` 生成 `id:newId()`，原记录在云端保持删除（tombstone 保留）；界面已提示"恢复此训练组为一条新记录？"。
- **影响范围**：跨设备一致性需人工核对；不丢数据，但记录身份改变。
- **代码位置**：`src/journal.js`（`restoreTrash`）；`src/app-settings.js`（`renderTrash`）。
- **测试证据**：源码 + `tests/mobile-smoke.mjs` 覆盖单设备恢复。
- **修复建议**：产品决策。

### P2-6 同步冲突无人工解决入口

- **复现步骤**：制造 `SYNC_CONFLICT`（40001）。
- **预期结果**：保留两个版本（已满足），并提供人工处理入口。
- **实际结果**：自动保留服务器与本地两个版本，无冲突列表或处理界面。
- **代码位置**：`src/journal.js:2482,2526`；`resolveAccountConflicts`。
- **测试证据**：E2E"conflict keeps both server and local versions"。
- **修复建议**：补冲突列表与人工处理入口。

### P2-7 账户模式锁定态仍写旧共享键

- **复现步骤**：账户模式锁定态下触发身体指标保存等写入。
- **预期结果**：拒绝写入或写入当前账户作用域。
- **实际结果**：`src/measurements.js:127,608-620` 的 `scoped()` 在 owner 为 null 时返回旧共享键。
- **测试证据**：源码核验（未运行验证）。
- **修复建议**：账户模式锁定态应拒绝写入。

### P3-1 Windows 检出无法构建

- **复现步骤**：在 Windows 以默认 `core.autocrlf=true` 检出后运行 `node build.mjs`。
- **预期结果**：构建成功。
- **实际结果**：`Expected one source include: src/styles/shell-map-base.css`（`scripts/source-bundle.mjs:5-44` 使用 LF 精确标记）；仓库无 `.gitattributes`。
- **测试证据**：本工作树首次检出即失败；将 187 个文件恢复为与索引 blob 字节一致（消除 `core.autocrlf=true` 检出时额外插入的 CR）后构建通过且 `git diff` 为空。此后这 187 个文件在 `git status` 中仍显示 ` M`：索引条目的 `size` 字段陈旧（`src/index.html` 记录 51707、实际 51124），git 在 size 不匹配且非零时直接判定为已修改而不再比对内容；逐文件哈希比对确认 187/187 与索引 blob 字节一致，内容差异为 0。
- **修复建议**：新增 `.gitattributes`（`* text=auto eol=lf`）或让打包脚本容忍 CRLF。**属仓库级变更，需授权。**

### P3-2 `ops/dev.py` 路径分隔符

- **复现步骤**：在 Windows 运行 `python3 -m unittest tests.test_release_dev`。
- **实际结果**：`dev.locate()`（`ops/dev.py:134`）返回 `src\index.html:7`，断言 `startswith("src/index.html:")` 失败。
- **测试证据**：`tests/test_release_dev.py::test_current_locations_no_source_payload` 失败（已复现）。
- **修复建议**：统一使用 `as_posix()`。

### P3-3 `scripts/backup-cycle.py` 依赖 `fcntl`

- **实际结果**：Windows 导入失败（`tests/test_release_backup_cycle.py` 报错）；`tests/test_release_backup.py` 的符号链接用例因权限失败。
- **修复建议**：平台分支或条件跳过。

### P3-4 两个健康测试未接入 CI

- **实际结果**：`tests/test_xiaomi_bridge_matching.py` 与 `tests/isolated/health-write.db.mjs` 未被任何 workflow 引用。
- **修复建议**：接入 `easy-pro-check.yml`（需授权修改 workflow）。

### P3-5 本地 E2E 浏览器版本不匹配

- **实际结果**：Playwright 1.51.1 需要 `chromium_headless_shell-1161`，本机只有 1223；三次下载均未完成；替代版本（Chromium 148）下离线模拟在导航后失效，导致 `tests/mobile-smoke.mjs:520` 失败。
- **修复建议**：在受控网络环境补齐锁定版本后再做本地 E2E 结论；CI 证据可作为替代。

---

## 附录 B：本次新增的独立测试（未删除任何原有测试）

| 文件 | 覆盖 | 当前结果 |
| --- | --- | --- |
| `tests/audit/final-requirements.test.mjs` | 导航最终方案、切换失败会话、本机模式作用域、恢复页控件、登录页视口、健康契约一致性、缓存恢复、账户同步迁移 | 8 项全部失败（按最终需求编写，失败即缺陷证据） |
| `tests/audit/local-mode-usable.browser.mjs` | 账户模式"在本机使用"后本机数据可见且可记录 | 旧版本机模式 4 项通过；账户模式 3 项失败、1 项通过（无页面错误） |

两个文件位于 `tests/audit/`，**不在** `ops/preflight.sh` 的 `tests/*.test.mjs` 范围内，也不会被 CI 收集，因此不会影响其他 AI 的迭代门禁。缺陷修复后应把它们接入 `easy-pro-check.yml`。

## 附录 C：本次未核验 / 无法核验事项

| 事项 | 原因 |
| --- | --- |
| 生产库实际授权（`anon` 是否仍可执行旧 RPC） | 无管理员只读授权 |
| 小米健康全流程 | 无真实设备、无小米账户授权 |
| 登录 / 账户真机流程 | 无真实设备、无可用生产账号（`scripts/sql/easy_v2_health.sql` 记载 `auth.users` / `easy_private.accounts` 为空） |
| 多设备并发、跨设备删除 / 恢复 | 无第二台设备；仅有模拟 |
| 旧版 Android 客户端兼容 | 无真机 |
| 锁定的 Chromium 1161 本地 E2E | 下载未完成 |
