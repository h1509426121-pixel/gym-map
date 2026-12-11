# Easy Pro 总需求追踪清单（统一版）

- 维护者：Qoder（独立审计）。本清单供 TRAE / Qoder / CodeBuddy **共同使用**，避免出现互相矛盾的"最终需求"。
- 基线：`origin/main` = `2fe2b52`（Easy Pro 3.9.7），审计日期 2026-12-11。
- 配套报告：`docs/audit/ACCEPTANCE_REPORT.md`（含缺陷明细与证据）。

## 当前验收（Easy Pro 3.14.6，2026-12-12）

基线：main `0db935a0`、gh-pages `873959f2`，线上 3.14.6 与 main `dist` 六个文件字节一致。
维度：**代码**＝实现并有自动化证据；**生产**＝线上已部署可用；**真机**＝实体设备验证；**长期**＝随回归与运行日志持续观察。
下列为逐项验收；下方 A–J 表格是 2026-12-11 基于 3.9.7 的历史审计，保留作对照。

| 编号 | 需求 | 代码 | 生产 | 真机 | 长期 | 证据 / 阻塞 |
| --- | --- | --- | --- | --- | --- | --- |
| A1 | 三入口 恢复→训练→数据 | ✓ | ✓ | 未验证 | 回归守卫 | `tests/regression.test.mjs` 断言数量与顺序；线上实测 |
| A2 | 恢复为独立页（含性别、正背面） | ✓ | ✓ | 未验证 | 回归 | `mobile-smoke` 覆盖模型切换与正背面 |
| A3 | 训练＝今日/周计划/地图/动作/完成 | ✓ | ✓ | 未验证 | 回归 | `mobile-smoke` |
| A4 | 数据＝概览/进展/身体/历史 | ✓ | ✓ | 未验证 | 回归 | 视觉与交互回归 |
| A5 | 无旧双入口、返回一致 | ✓ | ✓ | 未验证 | 死引用守卫 | 线上无 `view-health`；`tests/dead-references.test.mjs` |
| A5b | 4 个滑动站点 vs 3 个入口 | — | — | — | — | **产品决策待确认**（现状为 3 入口 + 4 滑动站点） |
| B1 | 授权流程 | 部分 | 部分 | 未验证 | 运行日志 | 应用有状态/刷新/取消；真实授权＝小米云端凭据（GitHub Secrets，定时任务成功） |
| B2 | 绑定 / 解绑 | 部分 | ✗ | 未验证 | — | 需部署 `easy_private.health_device_access`（管理员） |
| B3 | 真实数据导入 | ✓ | ✓（旧链路） | 未验证 | 运行日志 | GitHub Actions 采集最近一次 2026-12-11T07:14Z success；Supabase 原生 Edge Function 未部署 |
| B4 | 体重/体脂/骨骼肌字段契约 | ✓ | ✓ | 未验证 | 回归 | 客户端、SQL 与隔离测试统一为 `skeletal_muscle_mass_kg`；隔离测试 12/12 通过 |
| B5 | 手动记录不被设备覆盖 | ✓ | ✓ | 未验证 | 回归 | `health-write.db.mjs`（已接入 e2e） |
| B6 | 重复导入不产生重复 | ✓ | ✓ | 未验证 | 回归 | 同上 |
| B7 | 离线补传 | 部分 | ✓ | 未验证 | 回归 | 训练记录覆盖；健康设备数据离线补传未覆盖 |
| B8 | 取消授权后重新授权 | 部分 | 部分 | 未验证 | — | 应用可取消本机授权并刷新重授；云端凭据过期需人工更新 |
| B9 | 账户切换后的健康归属 | ✗ | ✗ | 未验证 | — | 生产健康数据仍为单例 owner + 独立口令，未账户化 |
| C1 | 注册（邀请制） | ✓ | 部分 | 未验证 | — | 应用无 `signUp`；生产 `disable_signup=false`，需管理员开启 |
| C2 | 登录（手机号+密码） | ✓ | ✗ | 未验证 | — | **Phone 提供方未启用**（真实登录返回 `phone_provider_disabled`） |
| C3 | 退出 | ✓ | ✓ | 未验证 | 回归 | 未同步时阻止登出；账户缓存按决策保留（owner 隔离） |
| C4 | 密码校验 | ✓ | ✓ | 未验证 | 回归 | 错误凭据、修改密码、激活流程 |
| C5 | 密码找回 | ✓ | ✓ | 未验证 | — | 登录页提示联系管理员重置（邀请制，无自助重置） |
| C6 | 会话保持 | ✓ | ✓ | 未验证 | 回归 | 刷新恢复会话 |
| C7 | 会话过期 | ✓ | ✓ | 未验证 | 回归 | 失效即关闭私有视图 |
| C8 | 账户切换 | ✓ | ✓ | 未验证 | 回归 | 失败分支登出并清空作用域 |
| C9 | 本机模式 | ✓ | ✓ | 未验证 | 回归 | `tests/audit/local-mode-usable.browser.mjs` 通过 |
| C10 | 本地↔账户模式切换 | ✓ | ✓ | 未验证 | 回归 | 设置内开关写 `easy-pro-account-opt-in` |
| C11 | 跨账户隔离 | ✓ | ✓ | 未验证 | 回归 | 真实 PostgreSQL 32/32 + E2E |
| C12 | 异常分支 | ✓ | ✓ | 未验证 | 回归 | 切换失败、缓存损坏重建、登出未同步 |
| D1–D3 | 重复上传/离线/恢复 | ✓ | ✓ | 未验证 | 回归 | 账户 E2E |
| D4/D5/E1/E2 | 跨设备删除与恢复 | ✓ | ✓ | 未验证 | 回归 | 需第二台设备真机验证 |
| D6 | 多设备并发编辑 | ✓ | ✓ | 未验证 | 回归 | 冲突 E2E；无双设备真机 |
| D7 | 冲突处理（保留双方） | ✓ | ✓ | 未验证 | 回归 | 设置内冲突处理界面 |
| D8 | 账户切换期间冻结 | ✓ | ✓ | 未验证 | 回归 | epoch 守卫 |
| D9/E4/E5 | 历史数据迁移 | ✓ | ✗ | 未验证 | — | **`easy_v2_legacy_upgrade` 未部署** |
| D10 | 缓存恢复 | ✓ | ✓ | 未验证 | 回归 | 损坏即重建 |
| D11 | 异常中断 | ✓ | ✓ | 未验证 | 回归 | 退避重试、保留本地记录 |
| E3 | 永久删除 | ✓ | ✗ | 未验证 | — | **`easy_v2_purge` 未部署** |
| E6 | 旧版本兼容 | ✓ | ✓ | 未验证 | 回归 | schema 1、旧备份格式、3.9.x→3.14.6 升级回归 |
| E7 | 备份完整性 | ✓ | ✓ | 未验证 | 回归 | sha256 + 结构校验 |
| E8 | 恢复后一致性 | ✓ | ✓ | 未验证 | 回归 | 只补缺失不覆盖 |
| F1 | 备份只含当前账户数据 | 部分 | ✓ | 未验证 | — | 锁定态导出共享键为已知取舍 |
| F2–F7 | 凭据/隔离/身份 | ✓ | ✓ | 未验证 | 回归 | — |
| F8 | 旧共享数据键不泄露 | ✗ | ✗ | 未验证 | — | 共享房间层仍匿名可读；收紧会破坏旧客户端与本机模式，需生产决策 |
| F9/F10 | 无未授权读取 / 退出不混淆 | ✓ | ✓ | 未验证 | 回归 | 数据库层与 E2E |
| G1–G6 | 导航文案/滑动/手势/返回 | ✓ | ✓ | 未验证 | 回归 | 文案已为「恢复」 |
| G7 | 登录页移动端适配 | 部分 | ✓ | 未验证 | 回归 | 需专项复核 |
| G8–G11 | 入口/恢复页/历史/明暗 | ✓ | ✓ | 未验证 | 回归 | 320/360/390/430 × 明暗 |
| H1–H4 | 构建/静态/单测/隔离 | ✓ | — | — | 回归 | 单测 229 项；真实 PostgreSQL 32/32（隔离）+ 12/12（健康写入） |
| H5/H12 | 健康写入隔离测试接入 CI | ✓ | — | — | 回归 | **本次修复：补夹具、对齐契约、接入 e2e，12/12 通过** |
| H6–H11 | 备份/浏览器/多尺寸/历史/审计测试 | ✓ | — | — | 回归 | 审计套件已接入并通过 |
| I1–I5 | 真机验收 | — | — | ✗ | — | 阻塞：真机、小米账号、第二台设备、旧版真机、管理员授权 |
| J1 | 无 P0 | 部分 | — | — | — | P0-2 已修复；P0-1（共享房间匿名）为生产决策项 |
| J2 | 无 P1 | 部分 | — | — | — | P1-1 已修复；P1-2 为取舍；P1-3 依赖未部署接口 |
| J3 | 导航方案线上生效 | ✓ | ✓ | — | — | 3.14.6 |
| J4 | 自动化测试全通过 | ✓ | — | — | 回归 | preflight + 完整 e2e + PR CI |
| J5 | 真机关键流程 | — | — | ✗ | — | 全部未验证 |
| J6 | 线上与 main 一致 | ✓ | ✓ | — | — | 六个文件字节一致 |

**未完成且需要外部条件**：C2（Phone 提供方）、B2/B9/D9/E3（健康与回收站接口部署）、F8/P0-1（共享房间匿名）、I1–I5（真机）。
**长期稳定性**：已发布的自动化回归与运行日志（GitHub Actions 采集心跳）持续观察；未验证项不得记为完成。


## 使用规则

1. **最终需求列只能由用户修改。** 任何 AI 不得自行改写需求、页面归属或交互方案；发现冲突时先查最终确认记录，再上报。
2. 状态只能使用统一词汇：`NOT_STARTED` / `IN_PROGRESS` / `PARTIAL` / `BLOCKED` / `NOT_VERIFIED` / `VERIFIED` / `RELEASED`。
3. **代码存在 ≠ 功能完成；自动化测试通过 ≠ 真机通过；PR 合并 ≠ 线上发布。**
4. 负责人列为**建议**，最终分工需用户确认；同一核心文件原则上只能有一个开发负责人。
5. 任何状态从 `NOT_VERIFIED` 升级为 `VERIFIED` 必须附可复现证据（命令 + 输出 / 截图 / 真机记录）。

## A. 底部导航与页面归属（历史审计，3.9.7 基线）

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
