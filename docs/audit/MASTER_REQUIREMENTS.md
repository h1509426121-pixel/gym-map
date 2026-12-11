# Easy Pro 总需求追踪清单（统一版）

- 维护者：Qoder（独立审计）。本清单供 TRAE / Qoder / CodeBuddy **共同使用**，避免出现互相矛盾的"最终需求"。
- 基线：`origin/main` = `2fe2b52`（Easy Pro 3.9.7），审计日期 2026-12-11。
- 配套报告：`docs/audit/ACCEPTANCE_REPORT.md`（含缺陷明细与证据）。

## 0. 2026-12-12 整合执行记录（唯一权威进度）

基线重新核对：`origin/main` = `38a8c0d`（Easy Pro 3.9.9），`origin/gh-pages` = `bfd8ce5`，与所有者给出的基线一致。
整合分支：`work/integration`（最终以正式发布提交为准）。**本节状态优先于下方 2026-12-11 的审计快照。**

| 阶段 | 内容 | 实际结果 | 证据 |
| --- | --- | --- | --- |
| 一 | 核对 main / 开放 PR / 历史分支，整合已有成果 | 已合入 PR #112（17 类同步场景）、#113（核心域追踪）、#115（验收交付物与审计测试）、#116（同步冲突核心）、#114（小米健康来源完整性）、#108（恢复命名 / 一人一账户 / 首次启动登录页 / 数据首页顺序）、`trae/m4-nav-final`（导航契约测试）；冲突逐项手工解决并重建 `dist` | `git log --merges`；`node --test tests/*.test.mjs` = 197/197；`account-entry` / `account-e2e` / `sync-scenarios` / `health-provenance` / `nav-contract` 五个隔离浏览器套件全部通过 |
| 二 | 账户隔离、同步冲突（方案 A）、跨设备回收站（方案 A） | 已完成（代码级），见 K 节 | `node --test` 205 项；`account-entry` / `account-e2e` / `sync-scenarios`（含 S03b 跨设备回收站、S13b 无损自动合并）全绿 |
| 三 | 小米健康接入、来源完整性与账户关联 | 已完成（代码级），真机仍为 NOT_VERIFIED | `health-provenance`（含授权取消 / 重新授权）、`health-write.db.mjs` 15 项真实 PostgreSQL 校验 |
| 四 | UI、字体、设置与手势统一 | 已完成（代码级），见 K 节 | 字体门禁 + `nav-contract` + `scheme-c-ui` + `interaction-gestures`（含快速切换、地图归属、硬件返回） |
| 五 | 废弃历史代码清理 | 已完成（保留兼容清单），见 K 节 | 构建产物减少约 256 KB；`node --test` 213 项 |


## 使用规则

1. **最终需求列只能由用户修改。** 任何 AI 不得自行改写需求、页面归属或交互方案；发现冲突时先查最终确认记录，再上报。
2. 状态只能使用统一词汇：`NOT_STARTED` / `IN_PROGRESS` / `PARTIAL` / `BLOCKED` / `NOT_VERIFIED` / `VERIFIED` / `RELEASED`。
3. **代码存在 ≠ 功能完成；自动化测试通过 ≠ 真机通过；PR 合并 ≠ 线上发布。**
4. 负责人列为**建议**，最终分工需用户确认；同一核心文件原则上只能有一个开发负责人。
5. 任何状态从 `NOT_VERIFIED` 升级为 `VERIFIED` 必须附可复现证据（命令 + 输出 / 截图 / 真机记录）。

## A. 底部导航与页面归属（最终方案）

| 编号 | 最终需求 | 当前源码情况 | 负责人（建议） | 修改文件 | 分支 / PR | 测试结果 | 真机验证 | 剩余问题 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A1 | 底部导航为三个入口，顺序 **恢复 → 训练 → 数据** | 入口数量与顺序正确；文案为"身体"（`src/index.html:255`，dist 与线上相同） | CodeBuddy | `src/index.html` | #108 `dev/final-requirements-20261211`（CONFLICTING） | `tests/audit/final-requirements.test.mjs` 第 1 项失败；既有测试只断言 id 顺序 | NOT_VERIFIED | 需与 main 3.9.7 合并后发布；**不得用 #106 双入口方案替代** | PARTIAL |
| A2 | 恢复 = 独立恢复页 | 存在独立恢复页（`#easy-recovery-dialog`） | CodeBuddy | `src/recovery-ui.js`、`src/index.html` | main | 视觉回归通过 | NOT_VERIFIED | 缺性别 / 正背面控件（P2-2） | PARTIAL |
| A3 | 训练 = 今日训练、周计划、器械地图、动作入口、训练完成 | 均存在 | TRAE | `src/journal.js`、`src/app-navigation.js` | main | `mobile-smoke` 覆盖（本地受浏览器版本限制，见报告 §7） | NOT_VERIFIED | — | VERIFIED（代码级） |
| A4 | 数据 = 训练概览、近期进展、身体数据、训练历史 | 均存在 | TRAE | `src/journal.js`、`src/measurements.js` | main | 视觉 + 交互回归通过 | NOT_VERIFIED | 数据首页顺序在 #108 中有调整，未合并 | PARTIAL |
| A5 | 无旧双入口残留、无重复入口、返回逻辑一致 | `src/app-navigation.js:76-102` 的 `PAGE_ORDER` 为 4 个滑动站点、3 个底部入口 | CodeBuddy | `src/app-navigation.js` | main / #108 | 交互回归通过（返回层级） | NOT_VERIFIED | 4 站点 vs 3 入口是否符合最终交互方案，需用户确认 | NOT_VERIFIED |

## B. 小米健康

| 编号 | 最终需求 | 当前源码情况 | 负责人（建议） | 修改文件 | 分支 / PR | 测试结果 | 真机验证 | 剩余问题 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| B1 | 授权流程存在且可完成 | **应用内无授权流程**，仅有状态文案（`src/measurements.js:292-293`） | TRAE | `src/measurements.js` | 无 | 无覆盖 | NOT_VERIFIED | 需产品决策 + 真机 | NOT_STARTED |
| B2 | 绑定 / 解绑 | 无绑定表单（`tests/measurements-health.test.mjs` 断言无表单） | TRAE | `src/measurements.js` | 无 | 既有测试仅断言"无表单" | NOT_VERIFIED | 同上 | NOT_STARTED |
| B3 | 真实数据导入 | 依赖仓库外 `scripts/xiaomi_sync_bridge.py`（mifit） | TRAE | 仓库外脚本 | 无 | `tests/test_xiaomi_bridge_matching.py`（未接入 CI） | NOT_VERIFIED | 无设备、无小米账号授权 | NOT_VERIFIED |
| B4 | 体重 / 体脂 / 骨骼肌字段正确性 | 客户端与 SQL 提案一致（`skeletal_muscle_mass_kg`，`src/measurements.js:181`）；**隔离测试使用另一套键名**（`skeletal_muscle_kg`） | TRAE | `src/measurements.js`、`scripts/sql/easy_v2_health.sql`、`tests/isolated/health-write.db.mjs` | 无 | 隔离测试验证的是另一套契约（P1-4） | NOT_VERIFIED | 需统一契约后由测试覆盖 | PARTIAL |
| B5 | 手动记录不被设备覆盖 | 隔离测试覆盖（`manual records are untouched by device sync`） | TRAE | `tests/isolated/health-write.db.mjs` | main | 该测试**无法运行**（缺夹具） | NOT_VERIFIED | P1-4 | NOT_VERIFIED |
| B6 | 重复导入不产生重复 | 隔离测试覆盖（`re-running creates no duplicates`） | TRAE | 同上 | main | 同上，无法运行 | NOT_VERIFIED | P1-4 | NOT_VERIFIED |
| B7 | 离线补传 | 账户 E2E 覆盖离线队列与重连一次上传 | TRAE | `src/journal.js` | main | `account-e2e.browser.mjs` 通过 | NOT_VERIFIED | 健康设备数据的离线补传未覆盖 | PARTIAL |
| B8 | 取消授权后重新授权 | 无路径 | TRAE | — | 无 | 无覆盖 | NOT_VERIFIED | 需产品决策 | NOT_STARTED |
| B9 | 账户切换后的归属 | 健康数据仍为单例 owner + 共享口令，未账户化 | TRAE | `docs/account-isolation.md:43-50` | 无 | E2E 覆盖账户内健康读写，但生产健康数据未账户化 | NOT_VERIFIED | P0-1 | BLOCKED |

## C. 登录与账户

| 编号 | 最终需求 | 当前源码情况 | 负责人（建议） | 修改文件 | 分支 / PR | 测试结果 | 真机验证 | 剩余问题 | 状态 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C1 | 注册 | 源码无 `signUp`；当前为受邀开户 | 待定 | `src/account/account-service.mjs` | #12（草稿） | 无覆盖 | NOT_VERIFIED | 是否属于最终需求需用户确认 | NOT_STARTED |
| C2 | 登录 | 已实现 | TRAE | `src/account/*` | main（#77） | E2E 57/57、入口 17/17 | NOT_VERIFIED | — | VERIFIED（代码级） |
| C3 | 退出 | 已实现；未同步时阻止登出 | TRAE | `src/account/boot.mjs`、`src/account-entry.js` | main | E2E 覆盖（含阻止登出、清理界面） | NOT_VERIFIED | 登出未清理账户缓存（P1-2） | PARTIAL |
| C4 | 密码校验 | 登录校验 + 修改密码 + 激活流程 | TRAE | `src/account/account-service.mjs` | main | E2E 覆盖错误凭据 | NOT_VERIFIED | — | VERIFIED（代码级） |
| C5 | 密码找回 / 重置 | **无任何入口** | TRAE | — | 无 | 无覆盖 | NOT_VERIFIED | 用户忘记密码后无自助恢复 | NOT_STARTED |
| C6 | 会话保持 | `persistSession:true` + `restore()` | TRAE | `src/account-entry.js:65` | main | E2E"refresh restores the verified session" | NOT_VERIFIED | — | VERIFIED（代码级） |
| C7 | 会话过期 | 失效事件关闭私有视图并回到登录 | TRAE | `src/account-entry.js` | main | E2E"an invalidated session closes the private view" | NOT_VERIFIED | — | VERIFIED（代码级） |
| C8 | 账户切换 | 成功切换已验证；**失败分支保留旧会话** | TRAE | `src/account/boot.mjs:59-72` | main | 审计测试第 2 项失败（P0-2） | NOT_VERIFIED | P0-2 | PARTIAL |
| C9 | 本机模式 | 入口存在，但选择后应用锁定为空白 | TRAE | `src/account-entry.js:84-85`、`src/account-scope.js:11-20` | main | 审计浏览器测试 3 项失败（P1-1） | NOT_VERIFIED | P1-1；且无任何代码写 `easy-pro-account-opt-in` | PARTIAL |
| C10 | 本地 ↔ 账户模式切换 | 无显式开关；账户模式只能靠 URL 参数或手工写 localStorage | TRAE | `src/account-scope.js` | main | 无覆盖 | NOT_VERIFIED | 需产品决策 | NOT_STARTED |
| C11 | 跨账户数据隔离 | 已验证（真实数据库 + E2E） | TRAE | `src/account/*` | main（#77） | 隔离门 29/29；E2E"B cannot see A" | NOT_VERIFIED | 共享房间层仍匿名可读（P0-1） | PARTIAL |
| C12 | 异常分支 | 切换失败、缓存损坏、登出有未同步 | TRAE | `src/account/*` | main | 切换失败与缓存损坏**无覆盖**（本次新增测试失败） | NOT_VERIFIED | P0-2、P1-2 | PARTIAL |

## D. 云同步（按用户列出的场景逐条核验）

> 说明：仓库中**不存在**权威的"17 条同步场景"清单（已检索 `docs/`、`tests/`、`AGENTS.md`、`docs/development/contract.md`）。下表按用户列出的场景核验。

| 编号 | 场景 | 当前源码情况 | 测试结果 | 真机验证 | 剩余问题 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| D1 | 重复上传 / 下载 | 幂等：确认后清空 outbox，重连只上传一次 | E2E 通过（`reconnect uploads exactly once`、`offline set is not duplicated`） | NOT_VERIFIED | — | VERIFIED（代码级） |
| D2 | 离线操作 | 记录进入持久 outbox，不上传 | E2E 通过 | NOT_VERIFIED | — | VERIFIED（代码级） |
| D3 | 网络恢复 | 重连后上传且不重复 | E2E 通过 | NOT_VERIFIED | — | VERIFIED（代码级） |
| D4 | 删除同步 | tombstone + 游标 | E2E 部分覆盖 | NOT_VERIFIED | 跨设备删除未在真机验证 | PARTIAL |
| D5 | 恢复同步 | 恢复生成新 ID 副本，原记录保持删除 | `mobile-smoke` 覆盖单设备 | NOT_VERIFIED | P2-5（需产品决策） | PARTIAL |
| D6 | 多设备并发编辑 | 依赖 `expected_seq` 与冲突分支 | E2E 覆盖冲突 | NOT_VERIFIED | 无第二台设备 | NOT_VERIFIED |
| D7 | 冲突处理 | 自动保留服务器与本地两个版本 | E2E 通过 | NOT_VERIFIED | 无人工解决入口（P2-6） | PARTIAL |
| D8 | 账户切换 | 切换期间冻结旧作用域、epoch 守卫 | E2E 通过 | NOT_VERIFIED | 失败分支会话残留（P0-2） | PARTIAL |
| D9 | 数据迁移 | 旧档案认领（`src/account/migrate.mjs`，仅规划不写入）；旧身体记录回填只在共享路径 | 审计测试第 8 项失败 | NOT_VERIFIED | P1-3 | PARTIAL |
| D10 | 缓存恢复 | 缓存损坏即 `CACHE_UNREADABLE`，无恢复路径 | 审计测试第 7 项失败 | NOT_VERIFIED | P1-2 | NOT_STARTED |
| D11 | 异常中断 | 超时 / 失败保留本地记录并退避重试 | 单测 + E2E 覆盖部分 | NOT_VERIFIED | — | PARTIAL |

## E. 回收站与历史数据

| 编号 | 最终需求 | 当前源码情况 | 测试结果 | 真机验证 | 剩余问题 | 状态 |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | 跨设备删除 | tombstone 同步 | 未在真机 / 双设备验证 | NOT_VERIFIED | — | NOT_VERIFIED |
| E2 | 跨设备恢复 | 恢复生成新 ID，原记录保持删除 | `mobile-smoke` 单设备通过 | NOT_VERIFIED | P2-5 | PARTIAL |
| E3 | 永久删除 | 档案级永久删除存在（`src/journal.js:1518`，含云端删除提交）；**记录级回收站只有"恢复"，没有永久删除入口**（`src/app-settings.js` `renderTrash`） | 无覆盖 | NOT_VERIFIED | 需产品确认记录级永久删除是否为最终需求 | NOT_VERIFIED |
| E4 | 历史迁移 | 见 D9 | 审计测试失败 | NOT_VERIFIED | P1-3 | PARTIAL |
| E5 | 迁移失败回滚 | `migrate.mjs` 只规划不写入；`preserveLegacyMeasurements` 保留原始副本 | 单测覆盖规划逻辑 | NOT_VERIFIED | 账户路径未接入 | PARTIAL |
| E6 | 旧版本兼容 | schema 1 + 旧健康备份格式兼容分支 | `record-core` 单测覆盖 | NOT_VERIFIED | 旧版 Android 真机未验证 | PARTIAL |
| E7 | 备份完整性 | sha256 校验 + 结构校验 | 单测 + E2E 覆盖 | NOT_VERIFIED | 锁定态导出共享键（P2-4） | PARTIAL |
| E8 | 恢复后一致性 | 只补充缺失项，不覆盖已有值 | 单测覆盖 | NOT_VERIFIED | — | VERIFIED（代码级） |

## F. 安全与隐私（P0 专项）

| 编号 | 检查项 | 结论 | 状态 |
| --- | --- | --- | --- |
| F1 | 备份只含当前已验证账户数据 | 未登录 / 锁定态导出共享键 | PARTIAL |
| F2 | 备份不含密码 / 令牌 / 凭据 | 通过 | VERIFIED |
| F3 | IndexedDB 快照按账户隔离 | 通过（列表刷新缺 owner 复核，仅影响元数据） | VERIFIED |
| F4 | 恢复使用正确账户数据键 | 通过 | VERIFIED |
| F5 | 切换后旧请求不污染新账号 | 通过 | VERIFIED |
| F6 | 异步账户切换保护可靠 | 通过 | VERIFIED |
| F7 | 云同步使用当前账户身份 | 通过（账户模式禁止共享房间回退） | VERIFIED |
| F8 | 旧共享数据键不导致泄露 | **不通过**（P0-1） | BLOCKED |
| F9 | 无未授权跨账户读取 | 数据库层通过；共享房间层不通过 | PARTIAL |
| F10 | 退出 / 重新登录后不混淆 | **不通过**（P0-2、P1-1） | BLOCKED |

## G. 产品交互验收

| 编号 | 检查项 | 结论 | 状态 |
| --- | --- | --- | --- |
| G1 | 底部导航最终方案 | 文案不符（P2-1） | PARTIAL |
| G2 | 旧双入口残留 | 未发现双入口；#106 为历史方案，不得合并 | VERIFIED |
| G3 | 重复导航 / 错误跳转 | 交互回归通过 | VERIFIED（代码级） |
| G4 | 返回逻辑一致 | 交互回归通过（返回层级） | VERIFIED（代码级） |
| G5 | 左右滑动 | 交互回归通过（连续滑动、计划翻页） | VERIFIED（代码级） |
| G6 | 地图与全局手势冲突 | 手势归属测试通过 | VERIFIED（代码级） |
| G7 | 登录页移动端适配 | 未跟随视口变量（P2-3） | PARTIAL |
| G8 | 重复设置入口 | 设置内复用同一登录页（入口测试通过） | VERIFIED（代码级） |
| G9 | 恢复页展示 | 缺性别 / 正背面控件（P2-2） | PARTIAL |
| G10 | 完整历史 | 历史动作回归通过 | VERIFIED（代码级） |
| G11 | 明暗模式 | 320/360/390/430 × 明暗视觉回归通过 | VERIFIED（代码级） |

## H. 自动化测试建设

| 编号 | 项目 | 现状 | 状态 |
| --- | --- | --- | --- |
| H1 | 构建 | `node build.mjs` 通过（Windows 需先统一行尾，见 P3-1） | VERIFIED |
| H2 | 静态检查 | `node --check` + eslint 通过 | VERIFIED |
| H3 | 单元测试 | 177/177 通过 | VERIFIED |
| H4 | 账户隔离测试 | 真实 PostgreSQL 29/29 通过 | VERIFIED |
| H5 | 数据同步测试 | 账户 E2E 57/57 通过；健康写入隔离测试**无法运行** | PARTIAL |
| H6 | 备份 / 恢复测试 | 单测 + E2E 通过；锁定态导出问题未覆盖 | PARTIAL |
| H7 | 浏览器 E2E | 视觉 / 交互 / 账户套件通过；`mobile-smoke` 本地受浏览器版本限制 | PARTIAL |
| H8 | 多尺寸移动布局 | 320/360/390/430 覆盖 | VERIFIED |
| H9 | 明暗模式 | 覆盖 | VERIFIED |
| H10 | 历史回归 | `tests/regression.test.mjs` 等通过 | VERIFIED |
| H11 | 补充独立测试 | 本次新增 2 个文件（`tests/audit/`），未删除任何原有测试 | IN_PROGRESS |
| H12 | 健康相关测试接入 CI | `tests/test_xiaomi_bridge_matching.py`、`tests/isolated/health-write.db.mjs` 未被任何 workflow 引用 | NOT_STARTED |

## I. 真实设备验收

| 编号 | 项目 | 状态 | 阻塞条件 |
| --- | --- | --- | --- |
| I1 | 小米健康全流程（授权、连接、导入 / 更新、离线、网络恢复、重新授权、账户切换、重启、历史显示） | NOT_VERIFIED | 真实手机 + 小米账号授权 + 可登录账号 |
| I2 | 登录 / 账户真机流程 | NOT_VERIFIED | 真实手机 + 可登录账号 |
| I3 | 多设备并发与跨设备删除 / 恢复 | NOT_VERIFIED | 第二台设备 |
| I4 | 旧版 Android 客户端兼容与自动更新 | NOT_VERIFIED | 旧版真机 |
| I5 | 生产库授权只读核验 | NOT_VERIFIED | 管理员授权 |

## J. 发布条件

| 编号 | 条件 | 现状 | 状态 |
| --- | --- | --- | --- |
| J1 | 无 P0 | 存在 2 个 P0（P0-1、P0-2） | BLOCKED |
| J2 | 无 P1 | 存在 5 个 P1 | BLOCKED |
| J3 | 最终导航方案在线上生效 | 线上仍为"身体" | BLOCKED |
| J4 | 全部自动化测试通过 | 审计新增测试 11 项失败（对应未修复缺陷） | BLOCKED |
| J5 | 真机关键流程验证 | 全部 NOT_VERIFIED | BLOCKED |
| J6 | 线上产物与 main 一致 | 3.9.7 一致（sha256 匹配） | RELEASED |


## K. 分阶段执行记录（2026-12-12，唯一权威进度）

### K.1 账户与数据安全（P0）
| 项 | 结果 | 证据 |
| --- | --- | --- |
| 切换 / 登录失败后清除持久会话 | 已修复 | `src/account/boot.mjs`；`tests/account-boot.test.mjs` 三项新用例；审计用例第 2 项通过 |
| 「在本机使用」真正退出账户模式（不再锁定空态） | 已修复 | `src/account-entry.js` `setAccountMode` + `src/account-scope.js`；`account-entry.browser.mjs` 新增模式切换断言 |
| 账户模式无 UI 开关 | 已修复 | 设置 → Easy Pro 账户 → 启用账户模式 |
| 登出清理账户缓存、缓存损坏可恢复 | 已修复 | `clearForLogout` 接入登出；`cache.rebuild()` 保留损坏原件；审计用例第 7 项通过 |
| 账户恢复不得导入同步队列 / 云端序号 | 已修复 | `src/record-core.js`；`tests/record-core.test.mjs` 新增用例 |
| 账户模式锁定态写共享旧键 | 已修复 | `src/measurements.js` `accountLocked` 守卫；备份导出在锁定态拒绝 |
| 选中训练人跨账户泄漏 | 已修复 | `src/journal/profile-picker.js` 改为作用域键 |

### K.2 同步冲突（方案 A）与跨设备回收站（方案 A）
| 项 | 结果 | 证据 |
| --- | --- | --- |
| 可无损自动合并的自动处理 | 已实现 | `account-cache.mjs` 三路合并（易变写标记不参与冲突）；`sync-scenarios` S13b 通过 |
| 无法无损合并的保留双方 + 人工处理界面 | 已实现 | `EasySyncConflicts` + 设置「同步冲突」页（保留双方 / 本机 / 云端 / 稍后） |
| 幂等、可追溯、可恢复 | 已实现 | 冲突记录持久化在账户缓存；重复处理返回同一结果 |
| 删除 / 恢复状态跨设备同步 | 已实现 | 回收站副本作为账户条目同步；`sync-scenarios` S03b 通过 |
| 恢复撤销删除并保留原 ID | 已实现 | `restoreTrash` 不再新建 ID；S04 通过 |
| 旧设备不得复活已删除记录 | 已实现 | 云端墓碑保留；删除对更新冲突保留双方且不复活原 ID（S15） |
| 永久删除语义 | 已实现 | `purgeTrash` 仅移除可恢复副本，墓碑保留 |
| 单条毒丸操作不再卡死账户 | 已实现 | `stageAccountOutbox` 隔离到待核对列表 |

### K.3 小米健康
| 项 | 结果 | 证据 |
| --- | --- | --- |
| 来源 / 设备 / 时间 / 时区 / 单位保留，推导值不再冒充测量值 | 已完成 | PR #114 合入；`health-provenance` 通过 |
| 授权 / 拒绝 / 过期 / 取消 / 重新授权状态机 | 已实现 | 设备面板状态说明 + 取消本机授权 + 重新读取；`health-provenance` 新增 4 项 |
| 设备绑定 / 解绑 | 仅展示与说明（服务端决定） | 面板明示由账户管理员在服务端完成 |
| 采集端不再覆盖已核验体重 / BMI | 已修复 | `scripts/xiaomi_sync_bridge.py` + 新增单测 |
| 写入契约隔离验证 | 已重写为提案契约 + 仓库内夹具 | `tests/isolated/health-write.db.mjs` 15 项 |
| 真机 / 真实小米账号 | **NOT_VERIFIED** | 需要真实设备与授权 |

### K.4 UI、字体与手势
| 项 | 结果 | 证据 |
| --- | --- | --- |
| 底栏固定「恢复 → 训练 → 数据」 | 已完成 | `nav-contract` 全部通过；审计用例第 1 项通过 |
| 全站字体角色统一（方案 A） | 已完成 | 467 条字体声明收敛到角色表；门禁覆盖 CSS / 内联 / JS 动态写入 |
| 同一层级字重不一致、未登记角色、旧组件覆盖、系统深色冲突 | 已修复 | `scripts/check-typography.mjs` 注入违规即失败 |
| 设置首页与二级页同一设计体系 | 已完成 | 二级页统一到 `.ep-*` 组件 |
| 滑动双位移、点击零过渡、对话框无动画 | 已修复 | 单次位移 + 短淡入 + 对话框淡入（不改变视口矩形） |
| 横向滑动与纵向滚动 / 地图冲突 | 已修复 | 地图详情面板加入本地手势归属；`interaction-gestures` 覆盖快速切换、地图拖动、硬件返回 |

### K.5 历史代码治理
| 项 | 结果 |
| --- | --- |
| Framework7 JS 运行时与 EasyUI 适配器（无调用者） | 已删除，页面减少约 256 KB |
| 废弃的 person-select 监听 / 样式 / 角色登记 | 已删除 |
| 重复主题变量、两套圆角、五列底栏残留 | 已删除 |
| 保留的兼容代码 | schema 1、不可变 ID、备份白名单、旧同步队列、旧版启动兜底、共享房间（本机模式）全部保留 |

### K.6 仍然存在 / 需要真实设备或授权
| 项 | 状态 | 阻塞 |
| --- | --- | --- |
| 小米健康真机全流程 | NOT_VERIFIED | 真实手机 + 小米账号授权 |
| 登录 / 账户真机流程 | NOT_VERIFIED | 真实手机 + 可登录账号 |
| 多设备并发与跨设备删除 / 恢复真机 | NOT_VERIFIED | 第二台设备 |
| 旧版 Android 客户端自动更新 | NOT_VERIFIED | 旧版真机 |
| 生产库授权只读核验、旧共享入口停写与口令轮换 | NOT_VERIFIED | 管理员授权 |
| 正式账户启用、激活 Edge Function、历史认领迁移 | NOT_VERIFIED | 管理员授权 |
| 营养入口位置、周期化训练、设置宽屏形态 | 待用户确认 | 产品决策 |
