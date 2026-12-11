# Easy Pro 全项目需求与源码一致性全面审计报告

- 审计日期：2026-12-11（Asia/Shanghai）
- 仓库：`h1509426121-pixel/gym-map`（公开仓库，2026-12-03 创建）
- 审计性质：**只读**。未修改任何业务源码、未删除文件、未修改数据库或生产数据、未修改 `main` / `gh-pages`、未合并 PR、未发布版本、未覆盖其他 AI 的工作、未改动用户已确认的产品方向。
- 证据基线：`origin/main` = `468c8369ff494953a1636ff549c6a3309e5f4df0`（2026-12-11 22:18 +0800，Merge PR #110）。所有行号均以该提交为准。

---

## 0. 审计方法、范围与红线遵守

### 0.1 实际读取的内容（真实基线，非旧报告）

| 项目 | 实际值 | 取证方式 |
|---|---|---|
| `origin/main` SHA | `468c8369ff494953a1636ff549c6a3309e5f4df0` | `git ls-remote` + 独立完整克隆 `/tmp/gym-audit` 检出 |
| `origin/gh-pages` SHA | `f406143e7834631325e7a89407e452e597c55b00` | 同上 |
| 当前发布版本 | `3.9.7`（`dist/version.json`：schema 1，sha256 `710fd48481fc4c05dac673aef1243dd6dd999e7cfb8c28f732dd8135e44e418c`） | 读取 main 与 gh-pages 的 `version.json` |
| main 与 gh-pages 产物 | `dist/index.html`、`dist/sw.js` 的 sha256 在 main 与 gh-pages **完全一致** | 逐文件哈希比对 |
| 公开站点 | `https://h1509426121-pixel.github.io/gym-map/`（Pages：legacy 构建，源 `gh-pages` 根目录，status built） | GitHub API `/pages` + 公开下载 |
| 公开字节核验 | `version.json` / `sw.js` / `manifest.webmanifest` 与 gh-pages **一致**；`index.html`（1.75 MB）下载多次超时/SSL 中断，**未完成公开字节核验**（NOT_VERIFIED） | `curl` 公开地址 |
| `release-source.json`（gh-pages） | `source=2fe2b527…`、`run_id=48795621337`、`version=3.9.7` | `git show origin/gh-pages:release-source.json` |
| 开放 PR | **25 个**（其中 6 个 draft） | GitHub API `/pulls?state=open` |
| 历史 PR | 共 112 个：85 已合并、2 关闭未合并、25 开放 | GitHub API `/pulls?state=all` |
| Issue | 3 个（2 个开放：#79 账户迁移对账契约、#71 灾备验收证据） | GitHub API `/issues` |
| 远端分支 | `origin/*` **140 个**：**75 个已合入 main**、**65 个未合入**；另有 **112 个 PR 引用**（其中 **57 个 head 不在 main 历史**） | `git for-each-ref refs/remotes/origin --merged/--no-merged origin/main`、`refs/remotes/pr` |
| CI 状态 | main 最新两次运行（`48800911905` 回归、`48800911972` 账户隔离数据库门禁）均 **success**；gh-pages 的 Pages 构建与公开校验（`48795761734` / `48795763787`）均 **success** | GitHub API `/actions/runs` |
| 工作区状态 | `/workspace` 为 `trae/agent-d5am7K` 分支的**浅克隆**（depth=1，HEAD `0cbe51f` = `account-privacy-v2` 分支头），**不是 main**；工作区无未提交改动 | `git status` / `.git/shallow` |
| 源码规模（main） | `src/` 共 14,208 行（JS 11,101 行、CSS 2,524 行、HTML 583 行）；`tests/` 55 个文件；main 共 430 次提交 | `git ls-tree` + 行数统计 |

> **重要说明**：本地工作区是 `account-privacy-v2` 分支的浅克隆，与 `main` 不同。为避免误判，本次审计**全部以独立完整克隆 `/tmp/gym-audit` 中的 `origin/main` 为准**；工作区未做任何改动（仅新增本报告文件）。

### 0.2 实际读取的文档与源码

- 权威文档：`AGENTS.md`、`DESIGN.md`、`PRODUCT.md`、`PROJECT_MAP.md`、`README.md`、`ACCOUNT-DELIVERY.md`、`XIAOMI-DELIVERY.md`、`docs/MASTER_ROADMAP.md`、`docs/development/contract.md`、`docs/reliability.md`、`docs/release-automation.md`、`docs/web-release-incidents.md`、`docs/account-isolation.md`、`docs/account-sync-contract.md`、`docs/development/*`、`docs/design/*`（TYPOGRAPHY_SPEC、INTERACTION_SPEC、PRESENTATION_SPEC、MUSCLE_RECOVERY_SPEC、typography-roles.json）、`docs/ICONOGRAPHY.md`、`docs/disaster-recovery-runbook.md`、`docs/backup-production-scope.md` 等。
- 源码：`src/index.html`、`src/journal.js`（2885 行）及其 8 个片段（`src/journal/*.js`）、`src/app-navigation.js`、`src/app-settings.js`、`src/record-core.js`、`src/plans.js`、`src/measurements.js`、`src/map.js`、`src/map-catalog.js`、`src/recovery-engine.js`、`src/recovery-ui.js`、`src/recovery-map-data.js`、`src/account-entry.js`、`src/account-scope.js`、`src/account/*.mjs`、`src/icons.js`、`src/typography.css`、`src/typography.js`、`src/ui-adapter.js`、`src/styles.css` 与 `src/styles/*.css`（14 个文件）、`build.mjs`、`scripts/*`、`ops/*`、`.github/workflows/*`、`dist/sw.js`。
- 未合入工作：`refs/remotes/pr/*`（含 #108 的 `docs/development/final-requirements-status.md`、#106、#111、#112、#114、#115 等）。

### 0.3 红线遵守

未执行任何写操作：未 `git push`、未建分支、未合并、未发布、未连接生产 Supabase、未读取或打印任何真实记录/凭据、未运行会覆盖工作区的命令。测试与构建仅在 `/tmp` 的独立副本中运行（见第二部分与附录）。无法验证的一律标注 `NOT_VERIFIED`。

---

## 1. 第一部分：整体审计结论

### 1.1 软件目前实际完成了多少

**结论：核心训练记录链路（记录 → 计划 → 历史 → 地图 → 体测 → 恢复估算）已经是一个可用、已发布、CI 绿色的产品；但"最终产品需求"中约 1/4 存在历史方案冲突，约 1/6 存在重复实现或遗留代码，账户/同步/健康设备三条数据链路仍停留在"代码完成、生产未验证"阶段，营养功能在当前发布版中事实上不可达。**

用可核验的事实描述完成度（不使用主观百分比）：

- **已发布且可核验**：3.9.7 已发布到 gh-pages，main 与 gh-pages 的 6 个发布文件字节一致；main 的回归与账户隔离数据库门禁 CI 通过；Pages 构建与公开校验工作流通过。**本次在隔离副本中实测：单测 177/177 通过、Python 84 OK（2 skip）、真实 PostgreSQL 隔离门禁 29/29 通过、`node build.mjs` 重建产物与提交值逐字节一致。**
- **核心记录链路**：训练组/其它运动/身体数据的增删改查、复合草稿键、冻结上下文校验、撤销、回收站（本机）、补记、CSV 导出、计划状态计算、地图选器械、恢复估算、趋势与进步判定——**代码实现完整且有对应单测/浏览器回归**。
- **账户体系**：模块已合入 main（`src/account/*`、`account-entry.js`、`account-scope.js`），但**默认关闭**（`easy-pro-account-opt-in` 或 `?epaccount=1`），**发布版用户实际运行在"共享房间口令"模式**；服务端 RLS/RPC 仅有隔离环境验证，生产未验证。
- **营养**：代码完整（餐食/饮水/睡眠/目标/趋势/备份），但**在 main 上没有任何可见入口**（唯一入口 `#view-health` 位于 `<div hidden>` 内），且数据面板的"健康数据"区块在运行时被移入该不可达页面。
- **同步冲突与跨设备回收站**：冲突策略为"保留双版本 + 失败关闭"，**没有人工解决入口**；跨设备回收站**未实现**（仅本机 30 天）。
- **周期化训练**：代码中**不存在**任何周期/阶段/减载概念，只有 4 套固定模板 + 按日覆盖 + 按日期的版本记录。

### 1.2 27 类需求状态统计

| 状态 | 数量 | 需求编号 |
|---|---|---|
| VERIFIED（已实现且证据充分） | **3** | 1、8、10 |
| PARTIAL（部分实现） | **16** | 3、4、5、7、11、12、13、14、15、19、20、21、23、24、25、26 |
| NOT_VERIFIED（代码存在但缺乏验证） | **2** | 16、18 |
| CONFLICT（历史需求与现有实现不一致） | **4** | 2、6、9、22 |
| NOT_STARTED（未实现） | **1** | 17 |
| IN_PROGRESS | 0 | — |
| BLOCKED | 0 | — |
| SUPERSEDED | 0 | — |
| DUPLICATED | 0（作为主状态） | 重复实现以"涉及项"统计，见下 |

补充统计（同一需求可同时存在）：

- **存在历史方案冲突**：4 项（2 导航命名、6 数据首页顺序、9 营养归属、22 视觉/字体）；另有 5 项存在**文档与实现冲突**（5 周期化、11 首次登录、12 一人一账户、16 方案 A、24 旧版 APK）。
- **存在重复实现**：3 项需求涉及（22 视觉/字体系统、25 遗留治理、19 设置二级页混用两套组件），共 **18 组重复实现**（D1–D18）。
- **存在明确代码遗留问题**：**55 条**（确认废弃 L1–L15 共 15 条、重复实现 D1–D18 共 18 条、需进一步验证 V1–V14 共 14 条、已被替代但仍生效 S1–S8 共 8 条）。
- **需要真实手机/旧 APK 才能验证**：6 项（10 地图手势、14 小米健康、20 隐私与安全、23 手势与动画、24 自动更新、27 发布交付）。
- **需要用户/管理员授权才能推进**：8 项（12、13、14、15、16、17、18、21）。

### 1.3 最重要的发现（按影响排序）

1. **P0｜营养功能在发布版中不可达**：`src/index.html:544` 的唯一入口在 `<div hidden>` 内；`src/journal/nutrition.js:78` 又把数据面板的"健康数据"区块移入该页面。代码完好但用户无法进入（需求 9）。
2. **P0｜发布版仍使用硬编码共享口令同步**：`src/journal.js:13-24`（`defaultPasscode:'gym-frj3sy'`）已随 `dist/index.html` 公开分发；`docs/account-isolation.md:45-50` 记录 `gym_pull`/`gym_push`/`health_read` 仍授予 `anon`。账户模式默认关闭（`src/account-scope.js:11-20`），且全仓无写入 `easy-pro-account-opt-in` 的代码（无 UI 开关）。
3. **P0｜账户模式"在本机使用"/退出后进入锁定空态**：`src/journal.js:148-149,162-167,1016`（`accountLocked()` → 空数据 + 拒绝写入），而 UI 提示"本机记录仍然保留"（`src/account-entry.js:375`）→ 用户可能误判数据丢失并清理/卸载。
4. **P0｜切换账户失败后旧会话残留**：`src/account/boot.mjs:59-73` 失败分支只 `lock(ANONYMOUS)`，未 `service.logout()`；`persistSession:true`（`account-entry.js:65`）使刷新后 `restore()` 回到原账户。
5. **P1｜底部导航文案与最终决定不一致**：最终确认（`docs/design/INTERACTION_SPEC.md:47-50`，2026-12-10）为「恢复 / 训练 / 数据」，main 为「身体 / 训练 / 数据」（`src/index.html:255`、`src/record-core.js:88`）。PR #108 已实现改名但未合并。
6. **P1｜数据首页顺序与最终决定不一致**：最终为「训练概览 → 近期进步 → 身体数据 → 训练历史」，main 为「概览(+近期进步) → 训练统计 → 身体数据 → 训练历史」，且"健康数据"被移走。
7. **P1｜小米健康把推导值当测量值展示**：`src/measurements.js:183` 在 `fat_mass_kg` 缺失时用 `体重×体脂率` 推导脂肪量，而库中**不存在** `fat_mass_kg` 列 → 该分支恒生效，并在总览中标注为"小米体脂秤 · 时间"（`:923`），无任何"估算"标记。已随 3.9.7 发布。
8. **P1｜同步冲突无人工解决出口，可锁死账户**：`src/journal.js:2428,2459`（`body:`/`plan:` 自然键冲突、删除对旧修订冲突 → `return false` → 抛 `SYNC_CONFLICT`），而未同步时又禁止切换/退出（`account-entry.js:170-194,363-376`）。
9. **P2｜UI 存在多套设计系统同时生效 + 字体角色被局部覆盖**：语义主题变量定义在 `src/styles/scheme-c-legacy.css:2-6`（文件名为 legacy），旧别名在 `shell-map-base.css:3-16` 与 `daily-legacy.css:244-246` 被重复定义三次；动效/阴影/圆角存在两套并行 token；`.journal-quiet` 默认字重 600（`journal-base.css:89`）而角色绑定处为 500（`typography-roles.css:7`）；设置页与主页面的行标题字重（400 vs 500）、分组标题字号（13px vs 18px）不一致。
10. **P2｜页面切换"顿挫"有明确的代码成因**：点击切换**没有任何过渡动画**（`showPane` 仅切换 `hidden` 并整页重渲染）；滑动切换先让整个 `#journal` 跟随手指位移，松手时**瞬时归零**，再由 WAAPI 从 ±28px 滑入（`src/map-catalog.js:146-151,203-218` + `src/app-navigation.js:95-104`）→ 两次位移叠加；对话框（设置/选择/确认）**完全没有开合动画**。
11. **P0｜开放 PR #111 把已签名 APK 提交进了公开仓库**：`refs/remotes/pr/111` 的 head `b34e7b8` 包含 `.uploads/eff497d2-ca06-4fef-9b91-c5ec75fb1b84_Easy-Pro-v3.1.1-release.apk`（3,091,624 字节，sha256 与 `android-app/release-3.1.1.json` 记录一致）。这形成绕过 `android-release` 人工批准门禁的第二分发路径，且与"3.1.1 未上传 GitHub Release"的记录矛盾。**合并前必须移除该文件。**
12. **P1｜旧版 WebView 启动新壳仍会失败**：main 3.9.7 的 `dist/index.html` 使用 `Object.hasOwn`×22、`Array.prototype.at`×32、`findLast`×4、`replaceAll`×2、`crypto.randomUUID`×2（Chrome 85–97 以下缺失）；#111 的 polyfill 不覆盖语法级 `?.`（975 处）与 `??`（349 处，需 Chrome ≥80），且未新增任何测试。失败路径为：启动抛错 → 看门狗 `?eprecover` → SW 置 `blocked` → 不再重试 → 永久停在旧壳。
13. **P1｜跨版本升级回归不在 CI**：`tests/update-cross-version.mjs` 未被 `.github/workflows/easy-pro-check.yml`、`ops/test-e2e.sh`、`package.json` 引用，唯一引用是 `tests/test-isolation.test.mjs:38` 的静态读取。
14. **P2｜Framework7 的 JS 运行时零功能贡献**：`src/ui-adapter.js` 暴露的 `window.EasyUI`（toast/busy/close/boot）全仓无调用者；F7 仅剩 CSS 变量层在起作用，但 `build.mjs:41-44` 仍把整个 F7 JS 打包进 `dist/index.html`。
15. **P2｜图标注册表 37 项中有 7 项未被引用**（`utensils`、`trash-2`、`undo-2`、`calendar`、`grip-vertical`、`circle-alert`、`cloud-off`），且 `tests/icons.test.mjs:10-13` 把数量锁定为 37；`utensils` 仍被 `icons.js:73-74` 用于生成展示**旧三入口**的 `docs/icon-reference.html`。

---

## 2. 第二部分：27 类需求逐项对照表

> 状态取值仅使用：VERIFIED / PARTIAL / NOT_STARTED / IN_PROGRESS / NOT_VERIFIED / BLOCKED / SUPERSEDED / DUPLICATED / CONFLICT。
> "测试证据"列区分：单测（`node --test`）、浏览器回归（Playwright）、数据库隔离门禁、**静态字符串断言**（只检查源码文本，不验证行为）、真机（未验证）。

### A. 产品和页面

| # | 最终需求 | 当前实现（main 3.9.7） | 关键源码位置 | 测试证据 | 状态 | 发现的问题 | 建议 |
|---|---|---|---|---|---|---|---|
| 1 | 产品定位与设计原则（记录优先、无强制教程、无经期追踪、已知不问/重复不留等 15 条） | 原则在 `AGENTS.md`、`docs/design/INTERACTION_SPEC.md`、`docs/development/contract.md` 中被反复引用；代码中无教程、无经期/周期追踪、无强制完成、无随机奖励（`src/index.html:105-134` 的 delight 仅里程碑、每日去重、可关闭） | `AGENTS.md:24-25`、`docs/design/INTERACTION_SPEC.md:6-14`、`src/index.html:98-153` | `tests/interaction-foundation.test.mjs`、`tests/delight.test.mjs`（存在）；原则本身无自动化验证 | VERIFIED | 文档之间存在过期条目（`DESIGN.md:86-95` 与 `INTERACTION_SPEC.md:47-50` 冲突；`docs/easy-pro-2.md` 仍描述 5 入口） | 以 `INTERACTION_SPEC.md` 为准，清理过期文档段落 |
| 2 | 底部导航固定三入口「恢复 → 训练 → 数据」，设置独立、不新增第四入口 | 三入口存在、顺序正确、设置为独立 dialog（不在底栏）；但**第一个入口文案为「身体」**，页面标题也是「身体」 | `src/index.html:254-258`（`#view-recovery` 文案「身体」，图标 `heart-pulse`）、`src/app-navigation.js:76`（`PAGE_ORDER`）、`src/record-core.js:88`（recovery 标题「身体」） | 浏览器回归覆盖三入口与滑动；无"文案必须为恢复"的断言 | CONFLICT | 与 2026-12-10 最终确认（`docs/design/INTERACTION_SPEC.md:47-48`）不一致；`docs/ICONOGRAPHY.md` 仍规定不可变图标族为 utensils/training/chart，与现用 heart-pulse 冲突；横向滑动跨模块（周计划 ↔ 数据）与 `DESIGN.md:22`（3.8.19：训练内滑动仅限今日/周计划）冲突 | 合并/复用 #108 的改名；同步更新 ICONOGRAPHY.md；由用户确认跨模块滑动是否保留 |
| 3 | 独立恢复页面（人体图、状态、预计恢复时间、刺激来源、肌群详情；减少图例与重复状态） | 恢复页为完整页面（非弹窗），含人体图（正/背）、状态、刺激来源列表、肌群详情、体感校准；**"预计恢复时间"未展示**（引擎计算 `hoursTo85` 但 UI 未渲染）；图例 + "重点肌群"列表头 + 计数仍在 | `src/index.html:260-289`、`src/recovery-ui.js:95-126`、`src/recovery-engine.js:150-174`（`hoursTo85` 仅此处出现） | `tests/recovery-engine.test.mjs`（引擎）；UI 断言在 `tests/scheme-c-ui.mjs` | PARTIAL | ①`hoursTo85` 未渲染（需求要求展示预计恢复时间）；②`data-recovery-gender`/`data-recovery-side` 切换按钮在 HTML 中**不存在**（`recovery-ui.js:32-33,154-159` 空转），正/背两图只能上下堆叠显示，性别只能去设置里改；③图例与列表头与"减少重复状态"的要求相反 | 展示 `hoursTo85` 并标注"估算"；删除失效的切换逻辑或补回按钮；按最终决定精简图例/列表头 |
| 4 | 今日训练（执行与记录；删除热身建议、重复进度/统计/说明、重复入口） | 今日训练页含计划横幅（标题+总组数+进度条）、动作行（名称/目标/组数/地图定位/完成标记）、额外训练、添加动作、记录表单、上次参考、已完成列表 | `src/journal/daily-execution.js:35-104`、`src/journal.js:439-572` | `tests/mobile-smoke.mjs`、`tests/scheme-c-ui.mjs` | PARTIAL | 热身建议区已不存在（符合）；但同一屏仍存在**多处进度/统计文案**（横幅 `plan-today-progress` 的"计划已完成 · N/M 组"、`journal-log-date` 的"X 个动作 · Y 组"、`active-count` 徽标 `actual/target 组`），#108 声称已删除重复项（未合并） | 由用户对照设计稿确认"重复"的判定标准后再合并 #108 |
| 5 | 每周计划与**周期化训练** | 周计划为训练页顶部标签 + 左右滑动；4 套模板（he/yu/balanced/blank）、按日覆盖（`planDay`）、按日期版本（`planVersion`）、"用于今天"的当日执行偏好 | `src/plans.js:53-211`（模板）、`297-413`（解析/状态）、`414-747`（周视图与编辑器）、`src/journal.js:796-909` | `tests/state-plan.test.mjs`、`tests/scheme-c-ui.mjs` | PARTIAL | **周期化训练完全未实现**：全仓无 mesocycle/阶段/减载/周期 概念（仅 `plans.js:41` 文案"每两周…调整训练量"）；`profileTemplateKey`（`plans.js:16-23`）按**姓名**推断旧档案模板（`name.includes('玉')`），与"不按姓名推断"的规则相悖 | 由用户明确周期化是否仍属需求；若属，需先定义模型再实现；模板推断改为显式迁移 |
| 6 | 数据首页信息排列：训练概览 → 近期进步 → 身体数据 → 训练历史 | 实际顺序：训练概览（含"本周/累计"两张统计卡 + "近期进步·近30天"）→ **训练统计**（`#journal-week-report` 折叠）→ 身体数据 → 训练历史；"健康数据"区块在运行时被移入不可达的营养页 | `src/journal.js:573-583`、`src/journal/history-report.js:27-43`、`src/journal/nutrition.js:78` | 浏览器回归覆盖数据页；无顺序断言 | CONFLICT | 与最终顺序不一致（多出"训练统计"、缺少独立"近期进步"位置、健康数据消失）；#108 已调整顺序但未合并 | 合并/复用 #108 的顺序调整；确认"训练统计"归属 |
| 7 | 身体数据记录（体重/体脂/骨骼肌/胸围/腰围/臀围；逐项日期、来源、草稿） | 手动录入（6 项 + 草稿 + 冲突校验）、趋势（单指标 select + 滑动切换）、历史列表、CSV 导出、数据页快捷录入弹窗、设备数据模式 | `src/measurements.js:24-110,568-862`、`src/journal.js:819-851` | `tests/body-metrics.test.mjs`、`tests/measurements-health.test.mjs`（多为**静态字符串断言**） | PARTIAL | ①`measure-back-data`（"返回数据"）实际跳到**训练历史**（`measurements.js:113` → `openPane('history')`），与 `returnFromMeasurements()`（回数据页）不一致；②`window.addEventListener('storage')` 用未加作用域的键（`:863`），账户模式下跨标签页不刷新；③设备脂肪量为推导值却标注为设备测量（见 #14） | 修正返回目标；统一作用域键；按 #114 修来源与推导值 |
| 8 | 训练历史及趋势 | 月历（标记力量/其他运动/今天/选中）、按日翻页、动作筛选、趋势弹窗（同器械/同计重/同次数可比序列）、更正、补记、复制、CSV 导出 | `src/journal/history-calendar.js`、`src/journal/history-report.js:47-165`、`src/journal/trend.js` | 浏览器回归 + `tests/data-reliability.test.mjs` | VERIFIED | 趋势"可比"判定严格（同人/同动作/同器械/同计重/同次数），不可比时只显示原始点——符合规范；无 P0/P1 问题 | — |
| 9 | 营养记录（保留简单入口与历史，不设底栏） | 代码完整：个人目标、饮水（含常用杯量与撤销）、饮食（餐食/常吃/收藏组合/撤销）、睡眠、补记营养、健康趋势、旧版备份兼容；**但没有任何可见入口** | `src/journal/nutrition.js:13-80`（页面）、`src/index.html:544`（唯一入口被 `hidden`）、`src/app-navigation.js:107-110`（唯一点击处理）、`src/journal/nutrition.js:78`（数据面板"健康数据"被移走） | 浏览器回归曾覆盖 health 页（`docs/web-release-incidents.md:7` 记录过 `#health-settings` 断言），当前入口隐藏后相关断言可能已失效 | CONFLICT | **功能在发布版中事实不可达**；#108 的需求表把"营养入口位置与字段"标为"待用户确认"；历史最终决定（`PRODUCT.md:29,43`）曾把营养作为一级标签 | 由用户决定入口位置（数据页/设置/恢复页）后恢复一个可见入口；在此之前不应删除任何营养代码 |
| 10 | 器械地图（训练页入口；ID/搜索/缩放/拖动/动作关联） | 地图作为训练器械选择器：搜索、按部位筛选、缩放/拖动、详情、切换器械、今日待练建议、无地图场馆模式；地图数据来自 `equipment.json` + `floorplan.svg` | `src/map.js`（827 行）、`src/map-catalog.js`、`src/app-navigation.js:51-59,111-114` | `tests/map-picker.test.mjs` + 浏览器地图套件 | VERIFIED | 手势与真机光学未验证（NOT_VERIFIED）；`docs/PROJECT_MAP.md:29-39` 记录 3.8.33–3.8.39 多轮地图策略叠加 | 真机验收后再做地图策略收敛 |

### B. 账户和数据体系

| # | 最终需求 | 当前实现（main 3.9.7） | 关键源码位置 | 测试证据 | 状态 | 发现的问题 | 建议 |
|---|---|---|---|---|---|---|---|
| 11 | 首次使用与登录流程（独立登录页：账户登录 + 继续本机使用；不强制登录；记住选择） | 登录 dialog 完整（手机号+密码、显示密码、首次设置密码、升级认领、本机使用、状态提示）；但 `account-entry.js:57` 在账户开关关闭时**直接 return**，发布版首次启动**不显示登录页** | `src/index.html:290-315`、`src/account-entry.js:39-53,57,219-233,248-256,390-405`、`src/account/boot.mjs:10-15` | `tests/isolated/account-entry.browser.mjs`、`tests/isolated/account-e2e.browser.mjs`（隔离环境） | PARTIAL | 与"首次启动显示独立登录页"的最终需求不符（#108 已实现"开关关闭时也展示登录页"，未合并）；账户模式无 UI 开关（全仓无人写 `easy-pro-account-opt-in`） | 合并/复用 #108；补一个显式的"账户模式"开关（需用户授权） |
| 12 | 独立账户体系（何/玉两个账户、手机号+密码、仅邀请开户、切换需重验密码、服务端隔离、**一人一账户**） | 账户模块已合入：登录/会话保持/切换需目标密码/退出前未同步保护/作用域键隔离/epoch 防串号；服务端 RPC+RLS 仅有隔离环境验证 | `src/account/*.mjs`、`src/account-entry.js`、`src/account-scope.js`、`tests/isolated/sql/*.sql`、`docs/account-isolation.md` | 隔离 PostgreSQL 门禁（CI `account-isolation-db.yml`）+ 隔离浏览器 E2E；**生产 NOT_VERIFIED** | PARTIAL | ①账户模式**仍保留多训练人切换**（头像、记录页人员 dock、设置"训练人管理"均无账户模式门禁），与"一人一账户"冲突（#108 隐藏这些入口，未合并）；②切换失败残留旧会话（P0）；③生产 RLS/RPC/Edge Function 是否部署未验证；④`account-service.mjs:89-201` 的伙伴/管理员面板从未挂载，但服务端 `easy_v2_partner_*` 已授权 → 与"不开发跨账户共享"冲突 | 先修 P0（切换失败、会话残留）；由用户确认"一人一账户"是否立即执行；生产切换需管理员授权 |
| 13 | 本机模式及账户转换 | 本机模式存在（"在本机使用"写 `easy-pro-account-local-mode`）；账户模式与本机模式通过 `?epaccount=1` / localStorage 开关切换 | `src/account-entry.js:84-85,353-359`、`src/account-scope.js:11-20,30-34` | 隔离浏览器测试 | PARTIAL | ①账户模式下"在本机使用"/退出 → **锁定空态且不可记录**（P0-3），UI 却提示"本机记录仍然保留"；②锁定态下草稿/偏好仍写入**未加作用域的共享旧键**（`journal.js:305,309,342,1883`）；③无 UI 开关；④旧数据迁移仅规划（`migrate.mjs` 未被任何 src 引用） | 先修锁定空态与文案；补显式开关；迁移需用户授权后执行 |
| 14 | 小米健康设备数据接入（采集→授权→导入→Web→存储→同步→展示；来源/设备/时区/单位/测量值 vs 推导值） | 全链路代码存在：本机 bridge（mifit 读取 → 受限角色写入 RPC）→ 账户授权读 RPC → Web 展示；手动记录与设备记录存储隔离 | `scripts/xiaomi_sync_bridge.py`、`scripts/sql/easy_v2_health.sql`（自述 **PROPOSAL — not applied to production**）、`src/measurements.js:173-199,200-226,475-525`、`src/record-core.js:243-276` | `tests/measurements-health.test.mjs`（**几乎全是源码正则断言**）、`tests/body-metrics.test.mjs`（行为）、`tests/test_xiaomi_bridge_matching.py`（**不在 CI**）、隔离 DB 门禁 | PARTIAL | ①**推导值当测量值**（`measurements.js:183`，库无 `fat_mass_kg` 列 → 恒生效，总览标注为设备测量）；②Web 层丢弃 `source/source_record_id/device/time_precision/updated_at` 与 7 项设备指标；③无 `timezone`/`unit` 列，归属日按浏览者时区重算，与 RPC 的 `Asia/Shanghai` 过滤不一致；④采集端用 raw 覆盖已核验的 `record.weight_kg`；⑤旧共享口令读（`health_read` 授予 anon）仍在 main；⑥应用内无授权/绑定入口；⑦`install-health-sync.sh` 文案与实际安装的 `--sync` plist 不一致 | 优先修 ①（已发布）；评估 #114 时必须先确认数据库会话时区；采集端停止用 raw 覆盖已核验值；生产切换需授权 |
| 15 | 云端同步（新增/修改/删除/恢复/离线队列/自动补传/重试/幂等/多设备一致/冲突/账户切换/服务端回退/丢失恢复） | 账户同步主链路已实现：stage→push→pull→merge、`expected_seq` 乐观并发、幂等、离线队列、自动补传、指数退避、游标重置、冲突保留双版本；非账户模式仍走旧共享 RPC | `src/journal.js:2112-2631`、`src/account/account-cache.mjs`、`docs/account-sync-contract.md` | 隔离账户 E2E + 隔离 DB；#112 提供 17 类场景矩阵（未合并） | PARTIAL | ①删除-更新冲突与 `body:`/`plan:` 自然键冲突 **fail-closed 且无人工入口**，可锁死账户；②服务端回退后已确认行不会自动补传；③单条"毒丸"操作可卡死整批；④`clearAcknowledgedOutbox`（`journal.js:2387`）可能 TypeError；⑤账户作用域内只要旧队列键非空即永久阻塞同步（`:2358`）；⑥账户模式不迁移本机旧身体记录（`:2493-2522` 仅共享路径） | 先补冲突人工解决入口与毒丸隔离；其余按 #112 场景逐项验证 |
| 16 | 同步冲突处理（历史决策为"方案 A"） | 当前策略：服务端 `expected_seq` 冲突 → 本地版本复制为新 ID、云端行保留原 ID（保留双版本）；删除对旧修订与自然键冲突直接失败 | `src/journal.js:2419-2468`、`docs/account-sync-contract.md:26-30`、`docs/MASTER_ROADMAP.md:24`、`docs/development/contract.md:18` | 无冲突场景的行为测试（#112 未合并） | NOT_VERIFIED | **未找到"方案 A"的完整定义原文**（已检索全部 docs、112 条 PR 正文、3 条 issue、全部 commit message）；只有"保留双方版本、禁止设备时钟 LWW"的反复表述 | 请用户补一条带编号的书面决策（含冲突展示与人工处理方式），否则实现只能按线索推断 |
| 17 | 跨设备回收站 | **未实现**。仅本机回收站：`_localTrash` 存于训练数据内、30 天、上限 200 条、覆盖训练组/其它运动/身体记录；恢复为新 ID（body 为同自然键） | `src/journal.js:2014-2024,2720-2721`、`src/app-settings.js:291-293`、`src/index.html:459` | 无 | NOT_STARTED | 与最终需求"删除与恢复状态跨设备一致"不符；#108 标为"未实现（阶段 5）"；记录级回收站**只有恢复、没有永久删除入口** | 需先设计（服务端墓碑 + 跨设备可见 + 永久删除规则），再实现 |
| 18 | 历史数据迁移（按唯一 ID 认领、先备份后迁移、严禁按姓名合并） | `src/account/migrate.mjs` 为**纯规划器**（归属只来自显式认领、带 `name` 的排除项直接拒绝、被排除行归档保留）；SQL 为提案；客户端认领仅在 `?epupgrade=1` 下可用 | `src/account/migrate.mjs`、`scripts/sql/easy_v2_legacy_upgrade.sql`（自述 Staging proposal）、`docs/development/b02-account-cutover.md` | 隔离测试在 CI；**生产未应用** | NOT_VERIFIED | `migrate.mjs` 未被任何 src 代码引用；`docs/account-isolation.md:8-11` 的已应用迁移清单不含 legacy_upgrade；重复档案 `a8b47cb7…` 与 `self` 的处置仍待用户决定 | 需用户授权 + 真实备份 + 演练后执行 |

### C. 设置和体验

| # | 最终需求 | 当前实现（main 3.9.7） | 关键源码位置 | 测试证据 | 状态 | 发现的问题 | 建议 |
|---|---|---|---|---|---|---|---|
| 19 | 设置页面及二级菜单（独立页面、不新增底部入口、一级/二级统一返回） | 设置为独立 `<dialog>`，一级为分组列表（账户/训练/数据与设备/使用体验/其他），13 个二级页；返回先回一级再关闭；手机端全屏 | `src/index.html:316-543`、`src/app-settings.js:17-65`、`src/styles/settings.css`、`src/styles/viewport.css:42-49` | 浏览器回归 + `tests/scheme-c-ui.mjs` | PARTIAL | ①二级页**混用两套组件系统**：账户页用 `journal-card ep-account-card`（`account-entry.js:19`）、同步页用 `journal-sync`、备份页用 `ep-detail` + 旧 `#easy-restore-panel` 样式 → 字体/间距/字重与一级 `.ep-row` 不一致（详见第三部分）；②宽屏仍为居中面板（`viewport.css:42` 的 `max-width:40rem` 限制），是否全屏待确认；③设置页存在**三个训练人相关入口**（见 #25） | 统一二级页到 `.ep-*` 组件；由用户确认宽屏形态 |
| 20 | 隐私和安全 | 隐私二级页描述存储位置、账户隔离、健康数据；诊断报告不含训练明细/姓名/口令 | `src/index.html:498-511`、`src/app-settings.js:295-310` | 无专项测试 | PARTIAL | ①发布版实际使用**硬编码共享口令**（`journal.js:16`）并已公开分发；②旧共享 RPC 仍授予 anon；③账户模式默认关闭；④安全模式面板（`index.html:27`）导出的备份**包含所有账户**的作用域键（无 owner 过滤）；⑤诊断/快照读取未加作用域的键（`app-settings.js:271,298`） | 旧入口停写与口令轮换需用户授权（`PRODUCT.md:91-92` 明确不得提前关闭）；先修作用域读取与安全模式导出范围 |
| 21 | 备份与恢复（本机备份、快照、恢复、完整性、不覆盖、不跨账户） | 导出（白名单 + sha256 + 排除凭据）、自动快照（IndexedDB，7 份/28MB，按 owner 过滤，损坏保留）、缺失-only 恢复（写入前复核、写入后回读、失败回滚）、待同步对账材料 | `src/record-core.js:289-426`、`src/app-settings.js:216-289`、`scripts/backup-*.py`、`scripts/restore-drill.py` | `tests/test_release_backup*.py`、`tests/data-reliability.test.mjs`；真实备份/演练 **NOT_VERIFIED** | PARTIAL | ①**账户模式恢复是整键原样复制**（`record-core.js:333-349`），会连带写入 `_syncOutbox`、旧队列、seq、connected → 恢复后可能重放旧操作（违反"不得导入同步队列/陈旧云端序号"）；②账户模式 `pending` 恒为 0 → 对账按钮永远隐藏；③账户模式恢复只能补"整键缺失"，无法做记录级合并；④数据库级备份/异地/真实恢复演练未完成（`docs/disaster-recovery-runbook.md:2,67-72`） | 先修账户模式恢复（禁止导入队列/序号）；灾备需用户授权与真实演练 |
| 22 | 全局视觉和字体统一 | 存在单一字体族（`--ep-font-family`）与角色绑定表（`typography-roles.css` + `typography-roles.json` + 构建期校验）；F7 8.3.4 本地打包；`design-system.css` 声明为跨页唯一 owner | `src/typography.css`、`src/styles/typography-roles.css`、`src/styles/design-system.css`、`scripts/check-typography.mjs`、`src/styles.css`（14 个 include） | `tests/design-foundation.test.mjs`、`tests/presentation-foundation.test.mjs`、构建期字体校验（仅静态） | CONFLICT | **多套设计系统同时生效**（详见第三部分）：语义主题变量定义在 `scheme-c-legacy.css`；旧别名被定义三次；动效/阴影/圆角两套 token；`.view-switch` 四处定义（含 `scheme-c-legacy.css:138` 的**五列**残留）；`.journal-picker`/`.journal-card`/`.journal-quiet` 多处覆盖；设置页与主页面字号/字重不一致；`design-system.css:2` 引用的 `docs/design/DESIGN_SYSTEM.md`、`MOTION.md`、`NAVIGATION.md` **三个文件不存在** | 以 `design-system.css` + `typography-roles.css` 为唯一权威，逐项删除被覆盖的旧规则（需回归验证） |
| 23 | 页面手势、导航和动画体验（自然连续、无顿挫/闪烁/跳动） | 全局横向滑动（4 页）+ 8 个局部滑动面；点击切换无动画；对话框无动画；进度条由 JS 单点驱动 | `src/app-navigation.js:76-104`、`src/map-catalog.js:146-237`、`src/journal.js:1244-1264` | `tests/interaction-gestures.mjs`、`tests/ui-focus.mjs` | PARTIAL | ①滑动松手瞬时归零后再滑入（双位移）；②拖动时对整个 `#journal`（滚动容器）做 transform，无 `will-change`，低端机可能掉帧；③点击切换零过渡且整页重渲染（`showPane` 切 `hidden` + `render()`）；④对话框无开合动画；⑤全局滑动跨模块（周计划 ↔ 数据）与 3.8.19 冲突；⑥`prefers-reduced-motion` 有 5 处重复且写法不一致（`transition:none` vs `.01ms`） | 统一为"一次位移 + 一次淡入"；为对话框加开合过渡；确认跨模块滑动；合并 reduced-motion 规则 |

### D. 工程和交付

| # | 最终需求 | 当前实现（main 3.9.7） | 关键源码位置 | 测试证据 | 状态 | 发现的问题 | 建议 |
|---|---|---|---|---|---|---|---|
| 24 | Android 自动更新及旧版兼容（APK/Cordova/WebView/SW/缓存/回滚/数据保护） | Web 侧：SW 校验 sha256、state 机回滚、安全模式、一次性 `eprecover`；#109/#110 已合入旧 WebView 兼容与真实 SW 作用域测试；Android 侧：native 分支 + main 的签名发布工作流（受保护环境 + 人工批准） | `dist/sw.js`、`src/index.html:16-35`、`src/app-settings.js:74-198`、`.github/workflows/android-release.yml`、`origin/easy-pro-android` | `tests/update-cross-version.mjs`（是否在 CI 见附录）；真机/旧 APK **NOT_VERIFIED** | PARTIAL | ①开放 PR #111 指出"旧版 WebView 无法启动当前 shell 导致自动更新被阻断"仍未合入；②APK 3.1.1 已签名分发但 `deviceValidation: pending OPPO physical device`；③`config.xml` 为 3.1.3/30103，与网页 3.9.7 无版本映射；④native 分支**自带一份旧 src/ 副本**（`src/index.html` 135 行、`journal.js` 3400 行、`styles.css` 1026 行），与 main 严重分叉；⑤网页更新成功 ≠ 旧 APK 已解决 | 先合入 #111；建立 APK 版本与网页版本的映射；明确 native 分支 src 副本的用途或删除；真机验收后再说"旧版已解决" |
| 25 | 历史 PR、分支和遗留实现治理 | 112 个 PR（85 已合并）、139 个分支（122 未合并）、25 个开放 PR；`docs/development/workflow.md` 与 `AGENTS.md` 规定了分支与发布纪律 | `AGENTS.md`、`docs/development/workflow.md`、`ops/dev.py` | 无自动化治理 | PARTIAL | ①122 个未合并分支中大量为历史候选（含 #106 双入口、#67 双导航、#81/#82 大型重构）；②`#106`（draft）与最终三入口方案冲突，若误合并会删除恢复入口；③21 处遗留代码（第四部分）；④`docs/apple-foundation-batch1.md` 等文档仍引用旧 PR 状态 | 建立"分支归档清单"；明确 #106 永不合并；按第四部分清单逐项清理 |
| 26 | 自动化测试、真实设备验收和开发规范 | 55 个测试文件（Node 单测 23 个共 177 用例、Playwright 浏览器、Python 发布脚本 12 个共 84 用例、隔离数据库门禁）；CI 拆分快速检查与完整回归 | `tests/*`、`.github/workflows/easy-pro-check.yml`、`account-isolation-db.yml`、`ops/test-e2e.sh`、`package.json` | **本次实测**：单测 177/177 通过；Python 84 OK（2 skip）；mobile-smoke / scheme-c-ui(125/0) / interaction-gestures / account-entry 全通过；真实 PostgreSQL 门禁 29/29 通过；构建逐字节可复现 | PARTIAL | ①`account-e2e.browser.mjs`（CI 门禁）3 次运行 2 次失败、`update-cross-version.mjs` 6 次 3 次失败——均为**等待策略竞争**（见附录 C.1）；②`update-cross-version`、`test_xiaomi_bridge_matching.py`、`health-write.db.mjs` **不在 CI**；③**main push 命中合并树证明时，回归 job 跳过全部测试**（只剩构建校验+回执）；④账户隔离数据库门禁对普通业务 PR 不触发；⑤部分关键测试是**静态字符串断言**（`test-isolation`、`measurements-health` 3/4、`design-foundation`）；⑥视觉"回归"无像素 diff；⑦真机验收（OPPO）全部未完成 | 为关键行为补行为级测试；把跨版本与桥脚本测试纳入 CI；修复两处时序竞争；真机验收需用户参与 |
| 27 | 最终产品完整性及发布交付 | 3.9.7 已发布；main/gh-pages 字节一致；CI 绿色 | `dist/version.json`、`ops/pages_release.py`、`docs/release-automation.md` | 公开校验工作流 success；`index.html` 公开字节本次未完成核验 | PARTIAL | ①营养不可达、账户默认关闭、共享口令公开等 P0/P1 未解决；②公开 `index.html` 字节核验未完成（本次网络限制）；③`release-source.json` 的 source 为 `2fe2b527`（早于当前 main `468c836`，但 6 个文件字节一致） | 先清 P0/P1，再谈"最终交付" |

---

## 3. 第三部分：UI 与字体一致性专项报告

### 3.1 字体系统：从底层查明的结论

**字体来源与加载**：无外部字体、无 CDN、无 `@font-face`。唯一字体族定义在 `src/typography.css:3`：

```
--ep-font-family: -apple-system, BlinkMacSystemFont, system-ui, "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif;
```

引用点仅 5 处（`shell-map-base.css:5`、`map.css:17`、`design-system.css:29,35,42`），JS 侧只读取计算样式（`src/map.js:171`、`src/journal/chart-observer.js:5`、`src/measurements.js:426`），**没有内联 `style="font-*"`，没有第二套字体族**。

**Framework7 的影响**（`dist/index.html` 内联，146 KB CSS）：F7 定义 `.ios{--f7-font-family:-apple-system,SF Pro Text,…;--f7-line-height:1.4}` 与 `body{font-family:var(--f7-font-family);font-size:var(--f7-font-size)}`（`--f7-font-size:14px`），并有 `button{-webkit-appearance:none;appearance:none;width:100%}`。`design-system.css:28-42` 通过 `:root{--f7-font-family:var(--ep-font-family)}` 与 `body{font-size:var(--ep-body-size)}` 覆盖了前两者，并显式恢复 `button{width:auto}`。**结论：字体族本身是统一的；不一致来自字号/字重/行高的角色绑定与局部覆盖，而不是字体族。**

**字号体系**：`src/typography.css:4-12` 定义 12/13/14/16/18/20/24/28/32 px（rem），角色绑定在 `src/styles/typography-roles.css`（唯一权威，构建期由 `scripts/check-typography.mjs` 校验"所有 `font-*` 必须用语义 token"）。**但校验只覆盖 `src/styles.css` 汇编后的 CSS，不覆盖 F7 CSS、内联样式与 JS 动态样式**。

### 3.2 为什么同一软件不同页面字体不一致（根因 + 源码位置）

**根因一：同一"角色"在不同文件被重新定义，且角色绑定表只覆盖了部分选择器。**

| 视觉角色 | 角色绑定（权威） | 实际生效的冲突定义 | 结果 |
|---|---|---|---|
| 次要按钮（`.journal-quiet`） | `typography-roles.css:7-8` → 14px / **500** | `journal-base.css:89-99` → 14px / **600**（早于角色表，但角色表只列了 `.journal-log-actions .journal-quiet`、`.plan-move-item button` 等子选择器） | 普通 `.journal-quiet` 为 **600**，日志区/计划区按钮为 **500** → 同一按钮类两种字重 |
| 区块标题 | `typography-roles.css:3` → `.journal h2` 18px/600 | `daily-legacy.css:15` → `.health-card h2{font-size:var(--ep-metric-small-size)}` **20px** | 健康卡标题 20px，其它区块 18px |
| 录入卡标题 | `typography-roles.css:4` → `.journal h3` 16px/600 | `journal-base.css:148` → `.journal-entry h3{font-size:var(--ep-metric-small-size)}` **20px** | 记录卡标题 20px |
| 今日动作名 | `typography-roles.css:6` → `.plan-move-label strong` 16px/**500** | `daily-legacy.css:115` → `.plan-move-tile strong{font-size:var(--ep-action-size)}` **14px** | 今日训练动作名 14px，周计划动作名 16px |
| 同步状态文字 | `typography-roles.css:9` → `.journal-history-meta` 13px | `daily-legacy.css:76,258` → `.journal-sync:not([data-state=error]) .journal-sync-status` **12px** | 设置"数据与同步"页状态文字 12px |
| 设置行标签 | `settings.css:25` → `.ep-row-label` 16px/**400** | 训练列表同类行 `.plan-move-label strong` 16px/**500** | 主页面行标题 500、设置行标题 400 |
| 设置分组标题 | `settings.css:8` → `.ep-group-label` **13px**/600 | 主页面区块标题 `.journal h2` **18px**/600 | 设置页没有 18px 级标题，视觉层级明显更小 |

**根因二：设置一级页与二级页使用两套组件系统。**

- 一级页（`#easy-settings-home`）：`.ep-group` / `.ep-list` / `.ep-row`（`settings.css:7-27`）。
- 二级页混用：
  - 账户页由 `src/account-entry.js:19` 生成 `class="journal-card ep-account-card"` → 命中 `journal-base.css:21-27`、`daily-legacy.css:233`、`scheme-c-legacy.css:226,237`、`shared-components.css:23` 等 **5 个文件的 `.journal-card` 规则**；
  - 同步页复用 `journal-sync`（`journal.js:427-438`，被 `app-settings` 搬到 `#easy-settings-sync-host`），命中 `journal-base.css:199-214`、`daily-legacy.css:75-76,256-259`、`scheme-c-legacy.css:16`、`feature-layout.css:161`；
  - 备份/回收站页的折叠行标题被 `daily-legacy.css:301,305` 强制 `font-weight:700`，而一级行是 400；
  - 外观/人体模型页的 `<select>` 因 `.easy-pref-row select{font-size:14px}`（`scheme-c-legacy.css:95`）为 14px，而训练场馆页的 `<select>`（`.ep-field-row`，无字号规则）为 16px → **同一设置应用内两个下拉字号不同**。

**根因三：语义主题变量定义在名为 "legacy" 的文件里，且旧别名被三次重复定义。**

| 变量 | 定义 1 | 定义 2 | 定义 3（最终生效） |
|---|---|---|---|
| `--ink/--app-bg/--surface/--soft/--muted/--line/--accent/--tint/--danger` | `shell-map-base.css:3-16`（`--surface:#f3f5f9`、`--radius:16px`） | `daily-legacy.css:244-246`（`--radius:14px`） | `scheme-c-legacy.css:2-6`（语义 token + 别名映射，`--surface:var(--bg-surface-1)=#fff`） |
| `--radius` | 16px（shell-map-base:16） | **14px**（daily-legacy:244，最终） | 未被 scheme-c 覆盖 → 与 `--ep-card-radius:16px`（`shared-components.css:5`）并存 → **两套圆角体系** |
| 动效 | `--ep-fast/--ep-normal/--ep-disclosure/--ep-navigation/--ep-milestone/--ep-ease`（`shared-components.css:7`） | `--ep-duration-tap/tab/state/expand/page/sheet` + `--ep-ease-standard/enter/exit`（`design-system.css:9-17`） | 两套并存且数值不同：导航 240ms vs 页面 260ms；折叠 180ms vs 展开 220ms |
| 阴影 | `--ep-shadow-card/nav/modal`（`shared-components.css:6`） | `--ep-shadow-raised/overlay`（`design-system.css:20-21`） | 两套并存 |

**根因四：设计系统自身的契约文档不存在。** `src/styles/design-system.css:2` 声明"Contract: docs/design/DESIGN_SYSTEM.md · MOTION.md · NAVIGATION.md"，这三个文件在 main 中**都不存在**；`DESIGN.md:86-95`（3.9.3）描述的字号（32/22/20/16-17/14-15/12-13）与 `typography.css` 实际（28/18/16/13/12）不一致。

### 3.3 逐页字体/视觉对比（基于源码，非截图）

| 页面 | 标题 | 区块/分组 | 行/正文 | 按钮 | 备注 |
|---|---|---|---|---|---|
| 恢复页 | `h1` 28/700（`typography-roles.css:2`）+ 副标题 13px | 摘要 `.easy-recovery-summary` 16/600（`design-system.css:232`） | 肌群行 16/400（`design-system.css:224`）、状态 13px（`:226`） | 校准按钮 `.journal-quiet` 14/600 | 页面标题为「身体」；图例 4 项 + 列表头 + 计数与"减少重复状态"冲突 |
| 训练/今日训练 | `h1` 28/700 | `.journal h2` 18/600、`plan-banner-title` 18/600 | 动作名 **14px**（`daily-legacy.css:115`）vs 周计划 16px | 14/500（角色）vs 14/600（默认） | 同一动作名在两个子页字号不同 |
| 周计划 | 同上 | `plan-group-label` 13/600 | 动作名 16/500、目标右对齐 | 14/500 | 周几字 `.plan-week-char` 14/600、`.plan-week-sub` 12/400 |
| 数据页 | `h1` 28/700 | 统计卡标题 13px、`ep-data-heading` 16/500 | 概览数值 `easy-week-stat strong` 20/600（`typography-roles.css:15`） | 14/600 | "训练统计"折叠标题 16/500 |
| 身体数据 | `h1` 28/700 | `h2` 20px（`daily-legacy.css:15`） | 指标值 `health-number` 32/600（`typography-roles.css:14`） | 14/600 | 设备卡 `measure-device-metric strong` 24/600 |
| 设置一级 | `h2` 28/700（`feature-layout.css:156`） | `.ep-group-label` **13/600** | `.ep-row-label` 16/**400**、`.ep-row-value` 13/400 | 行本身即按钮（`font:inherit` 16/400） | 无 18px 级标题 |
| 设置二级 | 同上（同一 `h2`） | 账户卡 `h3` 16/600；同步/备份用旧 `journal-*` | 混用 13/14/16px | `journal-quiet` 14/600、`journal-primary` 16/600 | 折叠行标题被强制 700 |
| 弹窗/抽屉 | `.ep-dialog-head h2` 18/600；`.journal-picker-head h2` 18/600（设置页被覆盖为 28/700） | 选项 16px | `.ep-choice-option` 16/400 | 14/600 | `.journal-picker` 圆角被定义 4 次（19 → 24 → 16） |
| 底部导航 | — | — | `.view-switch button` 12px/500（角色）但 `design-system.css:95` 设为 400、选中 600（`:104`） | — | 底栏样式被 4 个文件定义，含 `scheme-c-legacy.css:138` 的**五列**残留 |

### 3.4 页面切换与动画：真正的性能问题 vs 动画设计问题

**动画设计问题（可确定）**

1. **点击切换零过渡**：`src/journal.js:1244-1264` 的 `showPane()` 只对 7 个面板切换 `hidden` 属性，随后 `render()` 重建目标面板内容。没有任何 CSS transition / WAAPI。底栏按钮只有 `transition: color 180ms`（`design-system.css:96`），内容瞬切。
2. **滑动切换"双位移"**：`src/map-catalog.js:203-218` 在拖动中对 `surface`（即整个 `#journal`）设置 `transform: translateX(dx*0.45)` 且 `transition:none`；松手时 `finishSwipe` 立即清空 `transform`（瞬时归零），随后 `onHorizontal` 触发 `byId(PAGE_ORDER[...]).click()` 完成整页切换，再由 `animateSlide()`（`:146-151`）从 `translateX(±28px), opacity .85` 用 240ms 滑入 → 视觉上"先弹回、再滑入"。
3. **对话框无开合动画**：CSS 中没有任何 `dialog[open]` 的 transition/animation（已全量检索 `transition|animation|@keyframes`），设置页打开/关闭、选择弹窗、确认弹窗均为瞬时。
4. **reduced-motion 规则重复且不一致**：`daily-legacy.css:68`（`transition:none!important`）、`scheme-c-legacy.css:41,221` 与 `shared-components.css:110`（`.01ms!important`）、`design-system.css:252-254`（仅两个选择器）、`recovery.css:41,133`。

**性能/布局问题（可确定）**

5. **整页重渲染**：`render()`（`journal.js:1216-1239`）在每次切换/上下文变化时重建目标面板（`renderLog()` 重建计划横幅、其它运动、已完成列表；`renderHistory()` 重建概览、统计、历史；`plans.render()` 重建周视图）。源面板 DOM 保留但隐藏。
6. **滚动位置在 rAF 中恢复**（`journal.js:1259`）：切换后一帧内设置 `scrollTop`，若内容高度变化会出现一次可见跳动。
7. **拖动时对滚动容器做 transform**：`surface` 是 `#journal`（含 `.journal-scroll`），未设置 `will-change`，`pointermove` 每帧改 transform → 低端机可能掉帧；`setPointerCapture` 在 `.app` 上。
8. **键盘弹出时的布局重算**：`EasyViewport.update()`（`index.html:62-78`）在 `resize/focusin/focusout/visualViewport` 时重算 `--ep-viewport-height` 并切换 `app.dataset.keyboard`，会隐藏底栏与人员 dock（`viewport.css:9-10`）→ 属于必要的布局变化，但与"切换无过渡"叠加会显得顿挫。

**手势冲突（可确定）**

9. **全局滑动跨模块**：`PAGE_ORDER=['view-recovery','easy-training-today','view-plan','view-data']`（`app-navigation.js:76`）允许从「周计划」左滑进入「数据」，与 `DESIGN.md:22`（3.8.19：训练内滑动仅限今日/周计划，跨模块用底栏）冲突；#108 的需求表把"两层横向滑动的触发区域与优先级"列为待确认。
10. **9 个滑动面共用同一实现**：全局（`.app`）+ 8 个局部（`.health-date-line`、`.journal-trend-content`、`.journal-calendar`、`.journal-history-day`、记录卡 `.journal-card-head`、`#measure-chart`、`.plan-day-card`、地图 `.details-heading`）。`LOCAL_GESTURES`（`app-navigation.js:79`）排除了前 7 个，但**未排除 `.details-heading`**（它不在 `#map` 内）——目前因地图显示时 `journal.hidden` 为 true 而不触发，属于**依赖隐式条件的脆弱边界**。
11. **点击抑制窗口**：`attachSwipe` 的 `suppressClick` 在 60ms 内吞掉下一个 click（`map-catalog.js:165-170,224`）；若上一次滑动留下的抑制窗口未过，紧接着的程序化 `.click()` 也会被吞。

### 3.5 需要统一的具体位置（按优先级）

| 优先级 | 位置 | 动作 |
|---|---|---|
| 高 | `src/styles/scheme-c-legacy.css:2-6` | 语义主题变量迁出 "legacy" 文件，作为唯一主题源 |
| 高 | `shell-map-base.css:3-16` + `daily-legacy.css:244-246` | 删除被覆盖的旧别名定义（保留 `--radius` 单一定义并与 `--ep-card-radius` 合并） |
| 高 | `scheme-c-legacy.css:138`（五列底栏）、`daily-legacy.css:212,218`、`scheme-c-legacy.css:25,60`（`journal-person-select`）、`recovery-ui.js:32-33,154-159`（不存在的切换按钮） | 删除已失效的旧导航/旧控件残留 |
| 高 | `typography-roles.css` 与 `journal-base.css:89,148`、`daily-legacy.css:15,115,76,258` | 把冲突选择器纳入角色表或删除局部覆盖 |
| 中 | `settings.css` vs `journal-base.css`/`daily-legacy.css`（设置二级页） | 二级页统一到 `.ep-*`；删除 `daily-legacy.css:301,305` 的 700 字重覆盖 |
| 中 | `shared-components.css:7` vs `design-system.css:9-17`（动效）、`shared-components.css:6` vs `design-system.css:20-21`（阴影） | 合并为一套 token |
| 中 | `app-navigation.js:95-104` + `map-catalog.js:146-151,203-218` | 滑动改为"一次位移 + 一次淡入"，点击切换加 180–240ms 过渡 |
| 中 | 所有 `dialog[open]` | 增加统一开合过渡（尊重 reduced-motion） |
| 低 | `design-system.css:2` | 补齐或删除对不存在契约文档的引用 |

---

## 4. 第四部分：历史遗留代码清单

> 本阶段只审计，不删除。每项给出：文件路径、选择器/函数、依赖关系、删除风险。

### 4.1 确认已经废弃（可直接删除，风险低）

| # | 位置 | 内容 | 依赖 | 删除风险 |
|---|---|---|---|---|
| L1 | `src/index.html:544` | `<div hidden><button id="view-health">历史营养兼容入口</button></div>` | `app-navigation.js:28,107` 仍绑定并设置 `aria-pressed` | 低（但需先决定营养入口方案，否则会彻底失去唯一入口） |
| L2 | `src/styles/scheme-c-legacy.css:138` | `.app>.view-switch{grid-template-columns:repeat(5,minmax(0,1fr))}` 五列底栏 | 被 `design-system.css:64` 的三列覆盖 | 低（若删除 design-system 会复活五列，属危险残留） |
| L3 | `src/styles/daily-legacy.css:212,218` + `scheme-c-legacy.css:25,60` | `.journal-person-dock .journal-person-select` 样式 | 无对应 DOM（`profile-picker.js:20-45` 只创建按钮/span） | 低 |
| L4 | `src/journal.js:1864-1868` | `controls.profile` 的 `change` 监听（匹配 `.journal-person-select`） | 无 | 低 |
| L5 | `src/recovery-ui.js:32-33,154-159` | `data-recovery-gender` / `data-recovery-side` 查询与事件绑定 | HTML 中不存在这些按钮（0 处） | 低（`state.side` 随之失效；正/背图仍会渲染） |
| L6 | `src/icons.js:23,73-74` | `utensils` 图标 + `reference()` 里写死的「营养/训练/数据」三入口预览 | `build.mjs:45` 每次构建生成 `docs/icon-reference.html`（展示**旧导航**） | 低（需同步更新 ICONOGRAPHY.md） |
| L7 | `src/styles/*` 中针对 `#journal-data-panel #journal-health-insights` 的规则（`recovery.css:114,142,152`、`shared-components.css:50-51,58-59`、`design-system.css:165`） | 数据面板"健康数据"样式 | 元素在运行时被 `nutrition.js:78` 移出数据面板 | 低 |
| L8 | `src/journal.js:451` 起的空白注释块、`src/journal.js:1305-1307` 空行 | 历史遗留空块 | 无 | 无 |

### 4.2 存在重复实现（需明确权威实现）

| # | 功能 | 权威实现 | 重复/影子实现 | 说明 |
|---|---|---|---|---|
| D1 | 主题变量 | `scheme-c-legacy.css:2-6`（语义 token + 别名） | `shell-map-base.css:3-16`、`daily-legacy.css:57,244-246` | 三层定义，最终以 scheme-c 为准 |
| D2 | 底栏样式 | `design-system.css:62-107` | `shell-map-base.css:43-64`、`daily-legacy.css:71-72,132-133,251-254`、`shared-components.css:77-79`、`feature-layout.css:124-126`、`scheme-c-legacy.css:138-139` | 6 处定义 |
| D3 | 弹窗容器 | `design-system.css:236-248` | `journal-base.css:161-174`、`feature-layout.css:153`、`scheme-c-legacy.css:12,59`、`viewport.css:14-26,42-49`、`shared-components.css:133` | 圆角/阴影/全屏规则分散 |
| D4 | 卡片 | `design-system.css:160-202`（按 ID）+ `shared-components.css:23-24` | `journal-base.css:21-27`、`daily-legacy.css:2,267`、`scheme-c-legacy.css:32,216,225,237`、`feature-layout.css:141` | 8 处定义 |
| D5 | 按钮字重 | `typography-roles.css:7-8`（500） | `journal-base.css:89-99`、`daily-legacy.css:5`（600） | 同类按钮两种字重 |
| D6 | 动效/阴影/圆角 token | `design-system.css:9-21`（新） | `shared-components.css:5-7`（旧） | 两套并存 |
| D7 | 人员切换入口 | `src/journal/profile-picker.js` + `#journal-person-switcher`（`journal.js:722-751`） | ①头部头像（`journal.js:747`）②记录页 dock（`journal.js:1860-1863` + `profile-picker.js:41-43` 的「更多」）③设置「切换训练人」（`journal.js:751`）④设置「添加或编辑训练人」→ 触发 `#journal-manage-profiles`（`app-settings.js:205`）⑤更正弹窗内的训练人 `<select>`（`journal.js:1416`） | **5 个入口**指向同一能力；设置页入口会在设置 dialog 之上再叠一个 dialog |
| D8 | 训练人选择持久化 | 读：`journal.js:2661`（`scoped(profileKey)`） | 写：`profile-picker.js:51`（**未加作用域**的 `localStorage.setItem(profileKey, id)`） | 账户模式下写入共享键、读取账户键 → 选择不按账户保存，且构成跨账户状态泄漏 |
| D9 | 页面标题 | `record-core.js:88`（`navigationModel`） | `app-navigation.js:24`（地图标题分支） | 两处拼接标题 |
| D10 | 设置二级页组件 | `settings.css`（`.ep-*`） | `journal-base.css` / `daily-legacy.css` / `scheme-c-legacy.css`（`journal-card`/`journal-sync`/`journal-quiet`） | 账户页、同步页、备份页仍用旧组件 |

### 4.3 可能无用但需进一步验证

| # | 位置 | 内容 | 需验证的点 |
|---|---|---|---|
| V1 | `src/account/account-service.mjs:89-201` | `mountAccountPanel`（伙伴邀请 + 管理员控制台 UI） | 全仓无调用；服务端 `easy_v2_partner_*`/`easy_v2_admin_*` 已授权 → 需确认是否计划启用（与"不开发跨账户共享"冲突） |
| V2 | `src/account/storage-scope.mjs` | `createAccountScopedStorage` 的 `UNKNOWN_KEY`/`DEVICE_SCOPED_KEY`/`freeze` 防护 | `account-entry.js:149,158` 用 `void scope` 丢弃 → 防护未接入写路径；`preserveLegacySnapshot` 无调用者 |
| V3 | `src/account/account-cache.mjs:190-194` | `clearForLogout` | 无调用者 → 登出不清理账户缓存 |
| V4 | `src/account/migrate.mjs` | 迁移规划器 | 未被 src 引用，仅脚本与测试使用 |
| V5 | `src/journal.js:2493-2522` | `preserveLegacyMeasurements` / `backfillLegacyMeasurements` | 仅在共享路径调用，账户模式不迁移 |
| V6 | `src/measurements.js:863` | `storage` 事件监听使用未作用域键 | 账户模式下失效 |
| V7 | `src/app-settings.js:271,298` | 快照前置校验与诊断读取未作用域的 `gym-map-training-v1` | 账户模式下校验的是遗留共享键 |
| V8 | `src/styles/*` 中大量 `.view-switch`/`.journal-card`/`.journal-quiet` 旧规则 | 被后续文件覆盖 | 需逐条做"删除后计算样式不变"的回归验证 |

### 4.4 必须保留的兼容代码（不得删除）

| # | 位置 | 原因 |
|---|---|---|
| K1 | `src/record-core.js:202-240`（`storageRegistry` + `backupKeys`） | 历史键名与备份白名单，删除即破坏数据与恢复 |
| K2 | `src/journal.js:117-144`（`normalizeData`）、`:134-142`（别名迁移） | schema 1 校验与 `equipment:*` → 预设动作的历史 ID 迁移 |
| K3 | `src/journal.js:169-199`（`backupItemId`/`snapshotItems`）、`record-core.js:135-136`（`isPlanVersion`/`planEntryType`） | 更正备份与计划版本的旧 ID 兼容 |
| K4 | `src/record-core.js:310-426`（`planDeviceRestore`/`applyDeviceRestore`） | 旧版备份格式（无 sha256、旧健康汇总键）兼容 |
| K5 | `src/journal.js:2119-2133`（`readLegacyQueue`/`readSyncQueue` 合并） | 旧同步队列与新 outbox 并存期 |
| K6 | `src/journal/nutrition.js:76`（旧版健康备份兼容）、`:494-519`（导入） | 旧健康数据迁移 |
| K7 | `src/account-scope.js:30-40`（`key`/`keyFor`） | 无账户时键名保持历史行为 |
| K8 | `dist/sw.js:43-46`（`fallback` 含 `'3.0.0'`） | 旧壳回滚兜底 |
| K9 | `src/index.html:16-35`（`EasyBoot` 看门狗 + 安全模式） | 旧版客户端启动兜底与数据导出 |
| K10 | `scripts/prepare-legacy-companion.mjs`、`android-app/bootstrap/index.html` | 旧 APK 兜底页 |

### 4.5 已被新方案替代但仍然生效的旧逻辑

| # | 位置 | 旧逻辑 | 现状与风险 |
|---|---|---|---|
| S1 | `src/journal.js:13-24,233-263,2536-2594` | 共享房间同步（`gym_push`/`gym_pull` + 硬编码口令） | 非账户模式下**仍在生产生效**；账户模式仅靠客户端 `sharedRpcForbidden()` 自律禁用 |
| S2 | `src/measurements.js:128-155,200-226` | 共享口令健康读取（`health_read`，口令存 localStorage） | 非账户模式仍在生效；服务端仍授予 anon |
| S3 | `src/plans.js:16-23` | 按姓名推断旧档案模板 | 仍生效（`name.includes('玉'/'何')`） |
| S4 | `src/styles/scheme-c-legacy.css:138` | 五列底栏 | 被覆盖但仍存在，删除 design-system 会复活 |
| S5 | `src/measurements.js:183` | 推导脂肪量 | 仍生效且被标注为设备测量 |
| S6 | `src/app-settings.js:271,298` | 未作用域的存储读取 | 仍生效（账户模式下读到遗留共享键） |
| S7 | `src/journal/profile-picker.js:51` | 未作用域的选中训练人写入 | 仍生效 |
| S8 | `src/measurements.js:113` | "返回数据"按钮跳到训练历史 | 仍生效（与 `returnFromMeasurements` 冲突） |

---

### 4.6 补充：代码级遗留与重复清单（逐项证据）

**4.6.1 确认已废弃（补充）**

| # | 位置 | 内容 | 依赖 / 风险 |
|---|---|---|---|
| L9 | `src/ui-adapter.js:35-62` | `window.EasyUI`（`toast/busy/close/boot`）全仓无调用者；`boot()` 内 `new Framework7({el:'.app'})` 从未执行 | F7 **JS 运行时**零功能贡献；`build.mjs:41-44` 仍打包。删除风险：中（需确认 native shell 是否依赖） |
| L10 | `src/record-core.js:89` | `navigationModel` 返回的 `selectedTab`（旧三标签模型产物）全仓无消费 | 低（`tests/state-plan.test.mjs:14` 只断言 `pane/recording/back/primary`） |
| L11 | `src/map.js:6-17` | `stationTypography`（源码自述 "Legacy typography helper for compatibility"），生产只用 `nameTypography`（`map.js:194`） | 中（唯一引用是 `tests/map-picker.test.mjs:7,10,15`，需同步改测试） |
| L12 | `src/icons.js:23,37,41,42,43,45,49,50` | 7 个未引用图标：`utensils`、`trash-2`、`undo-2`、`calendar`、`grip-vertical`、`circle-alert`、`cloud-off` | 中（`tests/icons.test.mjs:10-13` 锁定 37 项与 `utensils` 路径） |
| L13 | `src/record-core.js:134,427` | `GymRecordCore.sameContext` 导出无人使用（`measurements.js:239`、`nutrition.js:158` 各自定义本地版本） | 低 |
| L14 | `src/styles/*` | **7 个死 id + 约 42 个死 class**（CSS→DOM 全量反查）：`#health-action`、`#journal-quick-body`、`#plan-map-category`、`#journal-history-date`、`#plan-day-progress`、`#ep-recovery-summary`、`#ep-recovery-label`；`journal-set-extras`、`journal-set-type-row`、`journal-type-switch`、`journal-dock-context`、`journal-dock-switch`、`journal-dock-people`、`easy-muscle-row`、`easy-progress-note`、`easy-equipment-code`、`plan-banner-chips`、`plan-group-label`、`plan-move-btns`、`plan-record-action`、`plan-alt-action`、`plan-add-move-row`、`plan-next-compact`、`journal-history-more`、`health-summary-note`、`measure-metrics`、`result-location`、`result-status`、`map-location`、`map-hint`、`easy-recovery-controls`、`easy-recovery-segment`、`easy-recovery-value`、`ep-recovery-trigger`、`easy-settings-row`、`ep-chips-label`、`ep-add-group`、`ep-body-link`、`ep-stat-link`、`ep-choice-group`、`ep-plan-check`、`ep-plan-count`、`ep-sync-host`、`ep-move-secondary`、`framework7-root`、`page-content`、`toast-bottom` | 低（但 `typography-roles.css:8,9` 的死绑定被 `scripts/check-typography.mjs:18-26` 与 `docs/design/typography-roles.json` 锁定，删除必须同步 JSON，否则构建失败） |
| L15 | `src/plans.js:84,117,124` | 模板文案「需要记录点下方入口即可 / 下方三个通用入口」，当前自由日只有一个「更多操作 → 用于今天」 | 低（纯文案，需产品确认） |

**4.6.2 重复实现（补充）**

| # | 功能 | 权威实现 | 影子实现 |
|---|---|---|---|
| D11 | 本地日期 | `GymPlans.localDate`（`plans.js:213`） | `measurements.js:170`（内联同算法）、`measurements.js:159 healthDateString`（**硬编码 +8 小时**）、`account/migrate.mjs:174`（`toISOString()` UTC） |
| D12 | 日期校验 | `record-core.js:2-6 validDate` | `recovery-engine.js:80-84 validDay`（独立实现） |
| D13 | 日期文案 | `journal.js:99-104 dateLabel`（`M月D日` / `YYYY年M月D日`） | `plans.js:214 shortDate`（恒 `M月D日`） |
| D14 | 存储键注册表 | `record-core.js:202-240 storageRegistry` | `app-settings.js:8-15`（fallback 字面量，缺 `measurements*`/`selectedTrainee`）、`measurements.js:2,537,608` |
| D15 | 启动初始化 | `GymJournal.mount()` 末尾（`journal.js:2659-2671`） | `app-navigation.js:126 setView(...)` → `GymJournal.open()`（`journal.js:2824-2849`）**再次** `refresh()/render()/syncNow()` |
| D16 | 全局事件 | — | `attachSwipe` 被调用 **9 次**，每次追加 4 个全局监听（`map-catalog.js:233-236`）→ **36 个同类监听**；`visibilitychange` 另有 8 处独立监听；`window 'storage'` 3 处 |
| D17 | 健康数据投影 | 账户：`data._manualHealth` + `writeManualHealth`（`journal.js:2143-2154`） | 非账户：`gym-map-health-local-v1` 聚合 + 分片键（`nutrition.js:125-137,180-181`）；`health.load()`/`savePart()` 内含两套投影与两套写路径 |
| D18 | 诊断数据 | `GymJournal.diagnostic()`（`journal.js:2759`） | `app-settings.js:295-306` 再组装一次；`window.__easyAccountSyncError`（`journal.js:2550`）仅被隔离测试读取 |

**4.6.3 需进一步验证（补充）**

| # | 位置 | 内容 |
|---|---|---|
| V9 | `src/account/storage-scope.mjs:69-81` | `preserveLegacySnapshot()` / `easy-pro-legacy-snapshot-v1` **从未被调用**（仅测试）→ 迁移前的"不可变旧快照"实际缺失 |
| V10 | `equipment.json` `eq-41` + `map-catalog.js:55` + `map.js:33` | 目录仍保留「俯卧腿弯举」，而 `plans.js:321-336` 已把计划中的该动作升级为「坐姿腿弯举」→ 目录与计划口径分叉，需现场确认器械是否仍存在 |
| V11 | `src/plans.js:267-296` | 硬编码的联合训练周补丁（`standardGroupsFrom`、`jointWeekStart='2026-12-08'`、`confirmedJointWeek()` 内写死 `eq-29/eq-03a-2/eq-42/eq-05/eq-37/eq-15/eq-16/eq-21/eq-03b/eq-06`）与模板 `templates.he/balanced` 并存 |
| V12 | `src/measurements.js:597-602` | `read()` 的 localStorage 分支在 journal 始终传入 `readAll` 时为死路径，但 `mirrorMeasurements`（`journal.js:815`）仍写 `gym-map-measurements-v1` |
| V13 | `src/account/migrate.mjs`、`src/account/activate.mjs` | 仅被测试与 `scripts/prepare-legacy-companion.mjs` 使用，不进浏览器包（`scripts/bundle-account-entry.mjs` 只打包 `account-entry.js`）→ 属运维/服务端逻辑，不可按"无引用"删除 |
| V14 | `docs/development/routes.json` | 其中的 release 路由符号（`public_matches`/`make_receipt`）不在 `src/`（在 `ops/`），需人工确认是否漂移 |

**4.6.4 字体角色的额外冲突（补充）**

| 选择器 | 冲突 | 结果 |
|---|---|---|
| `.easy-recovery-row-main strong` | `recovery.css:29` = 600 vs `design-system.css:224`（后加载）= 400 | 前者失效，实际 400 |
| `#easy-page-title`（地图态） | `typography-roles.css:2` = title 28px vs `map.css:96` `.app[data-primary=map] .easy-title-row h1#easy-page-title` = metric-small 20px | 地图页标题 20px，与其它页 28px 不一致 |
| 角色绑定分散 | `typography-roles.css` 自称 "sole owner"，但 `settings.css`、`account.css`、`map.css:96`、`design-system.css:28-35` 各自声明字体 | 需集中到一处 |

---

## 5. 第五部分：未解决问题清单

### P0（数据安全 / 账户隔离 / 数据丢失 / 核心功能故障）

| 编号 | 问题 | 证据 | 影响 |
|---|---|---|---|
| P0-1 | 营养页面在发布版中无任何可见入口 | `src/index.html:544`（`hidden`）、`src/app-navigation.js:107`、`src/journal/nutrition.js:78` | 核心功能事实不可用；用户明确要求不得因导航调整误删 |
| P0-2 | 发布版使用硬编码共享口令同步，且口令随公开页面分发 | `src/journal.js:16`、`dist/index.html`（1 处）、`docs/account-isolation.md:45-50` | 任何人都可读写共享房间数据；与"两账户完全独立"冲突 |
| P0-3 | 账户模式下"在本机使用"/退出 = 锁定空态且不可记录，UI 却提示"本机记录仍然保留" | `src/journal.js:148-149,162-167,1016`、`src/account-entry.js:353-359,368-376` | 用户可能误判数据丢失并清理/卸载（规则明令禁止） |
| P0-4 | 切换账户失败后旧会话残留，刷新即静默回到旧账户 | `src/account/boot.mjs:59-73`（失败分支未 `logout`）、`src/account-entry.js:65`（`persistSession:true`） | 账户隔离被绕过 |
| P0-5 | 账户模式无 UI 开关，且草稿/偏好在锁定态写入共享旧键 | `src/account-scope.js:11-20`（无人写 opt-in）、`src/journal.js:305,309,342,1883` | 无法在 UI 中进入/退出账户模式；跨账户写入 |
| P0-6 | 开放 PR #111 的 head 把**已签名 3.1.1 APK** 提交进公开仓库 | `refs/remotes/pr/111` → `b34e7b8` → `.uploads/eff497d2-ca06-4fef-9b91-c5ec75fb1b84_Easy-Pro-v3.1.1-release.apk`（3,091,624 B） | 形成绕过 `android-release` 人工批准的第二分发路径；与 `release-3.1.1.json`"未上传 GitHub Release"矛盾。**合并前必须移除** |

### P1（核心功能不完整 / 同步与兼容）

| 编号 | 问题 | 证据 |
|---|---|---|
| P1-1 | 底部导航文案「身体」与最终决定「恢复」不一致 | `src/index.html:255`、`src/record-core.js:88` vs `docs/design/INTERACTION_SPEC.md:47-48` |
| P1-2 | 数据首页顺序与最终决定不一致；"健康数据"消失 | `src/journal.js:573-583` vs #108 需求表第 6 项 |
| P1-3 | 恢复页未展示预计恢复时间（`hoursTo85` 未渲染）；性别/正背切换控件不存在 | `src/recovery-engine.js:169` vs `src/recovery-ui.js:95-111`；`data-recovery-*` 0 处 |
| P1-4 | 小米健康把推导脂肪量当设备测量展示（已发布） | `src/measurements.js:183,464,919-926`；库无 `fat_mass_kg` 列 |
| P1-5 | 小米健康 Web 层丢弃来源/设备/时区精度与 7 项指标；无 timezone/unit 列 | `src/measurements.js:173-199`、`scripts/sql/easy_v2_health.sql:63-73` |
| P1-6 | 采集端用 raw 覆盖已核验的 `record.weight_kg`/`bmi` | `scripts/xiaomi_sync_bridge.py:120-121` |
| P1-7 | 同步冲突（删除对旧修订、`body:`/`plan:` 自然键）fail-closed 且无人工入口，可锁死账户 | `src/journal.js:2428,2459`、`src/account-entry.js:170-194,363-376` |
| P1-8 | 账户模式恢复会导入同步队列/云端序号（违反契约）；对账入口在账户模式永远隐藏 | `src/record-core.js:333-349`、`src/app-settings.js:231` |
| P1-9 | 账户模式不迁移本机旧数据；`migrate.mjs` 未接入 | `src/journal.js:2493-2522`、`src/account/migrate.mjs` |
| P1-10 | 生产依赖未部署/未验证（激活 Edge Function、`easy_v2_health_*`、legacy_upgrade、RLS） | `docs/account-sync-contract.md:58`、`scripts/sql/easy_v2_health.sql:1` |
| P1-11 | 旧版 WebView 启动兼容问题未合入（#111 开放） | `refs/remotes/pr/111` |
| P1-12 | 周期化训练完全未实现 | 全仓无相关概念 |
| P1-13 | 跨设备回收站未实现；记录级回收站无永久删除入口 | `src/journal.js:2014-2024`、`src/app-settings.js:291-293` |
| P1-14 | "方案 A"（同步冲突 + 跨设备回收站）无书面定义 | 全量检索无原文 |
| P1-15 | 账户模式仍保留多训练人切换，与"一人一账户"冲突 | `src/app-navigation.js:19-20`、`src/index.html:335-343` |
| P1-16 | 服务端回退后已确认记录不会自动补传；单条毒丸操作可卡死整批 | `src/account/account-cache.mjs:132-188` |
| P1-17 | 旧版 WebView 启动新壳仍会失败：main 壳使用 `Object.hasOwn`×22 / `Array.at`×32 / `findLast`×4 / `replaceAll`×2 / `crypto.randomUUID`×2；#111 的 polyfill 不覆盖语法级 `?.`（975 处）与 `??`（349 处，需 Chrome ≥80），且未新增测试 | `dist/index.html`、`refs/remotes/pr/111` |
| P1-18 | 跨版本升级回归 `tests/update-cross-version.mjs` 不在 CI（仅被 `tests/test-isolation.test.mjs:38` 静态读取） | `.github/workflows/easy-pro-check.yml`、`ops/test-e2e.sh`、`package.json` |
| P1-19 | Android 版本元数据漂移：`config.xml` 3.1.3/30103 vs `android-app/README.md` 与 `docs/release-automation.md:27` 写 3.1.2/30102 vs 已分发 3.1.1/30101 vs 网页 3.9.7 | `origin/easy-pro-android:android-app/config.xml` |
| P1-20 | 已分发的 3.1.1 APK 内嵌 3.1.0 壳，其 `checkVersion` 直接使用 `AbortSignal.timeout(8000)` → 旧 WebView 必抛错，只能依赖 SW 驱动升级；一旦 `blocked` 只剩诊断面板"软件修复" | `origin/easy-pro-android:android-app/bootstrap/index.html` |
| P1-21 | native 分支自带旧 `src/`+`build.mjs`+`dist/` 无人使用（其 workflow 只用固定 3.1.0 bootstrap 并断言字符串 "3.1.0"），易被误改 | `origin/easy-pro-android:.github/workflows/build-easy-pro-android.yml` |
| P1-22 | `easy-pro-legacy-snapshot-v1` 从未生成（`preserveLegacySnapshot` 无调用者）→ 迁移前的"不可变旧快照"实际缺失 | `src/account/storage-scope.mjs:69-81` |
| P1-23 | 目录与计划口径分叉：`eq-41` 俯卧腿弯举仍在地图目录，计划已升级为坐姿腿弯举 | `equipment.json`、`map-catalog.js:55`、`plans.js:321-336` |
| P1-24 | CI 门禁套件在本次实测中不稳定：`account-e2e.browser.mjs` 3 次 2 失败、`update-cross-version.mjs` 6 次 3 失败（均为等待策略竞争） | `tests/isolated/account-e2e.browser.mjs:232,359-360`、`tests/update-cross-version.mjs:116,118` |
| P1-25 | main push 命中"合并树证明"时，回归 job **跳过全部测试**（单测/ESLint/Python/浏览器/账户 E2E），只剩构建校验与回执 | `.github/workflows/easy-pro-check.yml:27-32` + 各步骤 `if: steps.proof.outputs.reuse != 'true'` |
| P1-26 | 账户隔离数据库门禁对普通业务 PR 不触发（仅在改动 `src/account/**`、`scripts/sql/easy_v2_health.sql`、`tests/isolated/**` 时运行） | `.github/workflows/account-isolation-db.yml` |
| P1-27 | 仓库内存在直接触达生产云的自动化：keepalive 每 5 天用内联 publishable key 请求生产 Supabase | `.github/workflows/keepalive.yml:14` |

### P2（UI 不一致 / 交互问题 / 重复逻辑）

| 编号 | 问题 | 证据 |
|---|---|---|
| P2-1 | 多套设计系统同时生效（主题变量三层、底栏 6 处、弹窗 5 处、卡片 8 处） | 见 3.2 / 4.2 |
| P2-2 | 设置页与主页面字体层级不一致（13px 分组 vs 18px 区块；400 vs 500 行标题） | `settings.css:8,25` vs `typography-roles.css:3,6` |
| P2-3 | 设置二级页混用旧组件，折叠行标题被强制 700；两个下拉字号不同 | `daily-legacy.css:301,305`、`scheme-c-legacy.css:95` |
| P2-4 | 点击切换零过渡；滑动切换双位移；对话框无动画 | `src/journal.js:1244-1264`、`src/map-catalog.js:146-151,203-218` |
| P2-5 | 全局滑动跨模块（周计划 ↔ 数据）与 3.8.19 冲突 | `src/app-navigation.js:76` vs `DESIGN.md:22` |
| P2-6 | 5 个训练人相关入口；设置入口会叠两层 dialog | 见 4.2 D7 |
| P2-7 | 选中训练人写入未加作用域（跨账户泄漏 + 不按账户保存） | `src/journal/profile-picker.js:51` |
| P2-8 | "返回数据"按钮跳到训练历史 | `src/measurements.js:113` |
| P2-9 | `design-system.css` 引用的三个契约文档不存在 | `src/styles/design-system.css:2` |
| P2-10 | 21 处遗留代码（4.1/4.5） | 见第四部分 |
| P2-11 | 安全模式备份导出包含所有账户作用域键 | `src/index.html:27`、`dist/sw.js:48` |
| P2-12 | 文档与实现漂移（`docs/account-isolation.md:3,56`、`ACCOUNT-DELIVERY.md`、`account-service.mjs:1`、`storage-scope.mjs:5-6`、`account-cache.mjs:1-3`、`XIAOMI-DELIVERY.md:20,121,153`、`docs/development/a02-*.md`、`docs/easy-pro-2.md`、`docs/apple-foundation-batch1.md`） | 各文件 |
| P2-13 | `clearAcknowledgedOutbox` 可能 TypeError | `src/journal.js:2387` |
| P2-14 | 伙伴授权 RPC 已授予 authenticated 但无 UI 且 `account_push` 不校验 | `tests/isolated/sql/account-foundation.sql:150-198` |

### P3（低优先级优化 / 非必要清理）

| 编号 | 问题 |
|---|---|
| P3-1 | `prefers-reduced-motion` 5 处重复且写法不一致 |
| P3-2 | 设备趋势图标注"近 30 天"但实际取最近 14 条记录（`measurements.js:374`） |
| P3-3 | `measure-device-muscle` 的 id 与显示的"脂肪量"不符；设备卡未展示肌肉量 |
| P3-4 | 采集端从不发送 `steps`/`sleep_score`，但 UI 有对应展示位（恒为 —） |
| P3-5 | `install-health-sync.sh` 文案与实际安装的 `--sync` plist 不一致；plist 中 Python 路径硬编码 |
| P3-6 | `docs/icon-reference.html` 每次构建生成，仍展示旧三入口 |
| P3-7 | 122 个未合并分支未归档 |

---

## 6. 第六部分：后续开发路线

### 6.1 可以直接修复（不依赖外部条件，单文件/小范围）

1. `src/measurements.js:113` —「返回数据」改为 `openPane('data')`（或删除该按钮，改用统一返回）。
2. `src/journal/profile-picker.js:51` — 写入改为 `scoped(profileKey)`。
3. `src/app-settings.js:271,298` — 快照校验与诊断读取改为作用域键。
4. `src/measurements.js:863` — `storage` 事件改用作用域键。
5. `src/measurements.js:183` — 删除脂肪量推导（缺失即 `null`），并在 UI 标注来源（可与 #114 合并）。
6. `src/recovery-ui.js:134,176` — 恢复模型偏好改为作用域键（与 `storage-scope.mjs:14` 的分类一致）。
7. 删除 4.1/4.6.1 中的 L2/L3/L4/L5/L7/L8/L10/L13/L14（纯残留，无运行时依赖；L14 需同步 `docs/design/typography-roles.json`）。
8. `src/styles/design-system.css:2` — 删除或补齐对不存在文档的引用。
9. 合并 `prefers-reduced-motion` 规则；统一 `.journal-quiet` 字重（纳入角色表）；修正 `map.css:96` 对标题角色的覆盖。
10. 为对话框增加统一开合过渡；为点击切换增加 180–240ms 过渡；滑动改为单次位移。
11. **从 PR #111 移除 `.uploads/*.apk`**（不要把已签名 APK 放进公开仓库）。
12. 把 `tests/update-cross-version.mjs` 与 `tests/test_xiaomi_bridge_matching.py` 纳入 CI。
13. 修复两处测试时序竞争：`update-cross-version.mjs:116,118` 改为等待 `?epv` 清理完成后再断言；`account-e2e.browser.mjs:359-360` 改为等待本地冲突副本写入后再读取（不要用固定 10s 超时 + 立即断言）。

### 6.2 需要先处理依赖

1. **营养入口**（P0-1）：需用户先决定入口位置 → 再改 `index.html`/`app-navigation.js`/`nutrition.js:78`（把"健康数据"移回数据页或新增可见入口）。
2. **导航改名**（P1-1）：依赖 #108 的合并或复用；需同步 `record-core.js:88`、`ICONOGRAPHY.md`。
3. **数据首页顺序**（P1-2）：依赖 #108；需确认"训练统计"归属。
4. **账户模式修复**（P0-3/P0-4/P0-5）：需先确定"本机模式在账户模式下应表现为什么"，再改 `journal.js` 的 `accountLocked()` 分支与 `boot.mjs` 失败分支。
5. **同步冲突**（P1-7/P1-14）：需先有"方案 A"的书面定义，才能设计人工解决入口。
6. **账户模式恢复**（P1-8）：需先明确"恢复不得重放队列"的实现边界（记录级合并 vs 整键）。
7. **设计系统收敛**（P2-1/2/3）：需先建立"删除后计算样式不变"的回归基线（逐选择器比对），再逐文件删除。

### 6.3 需要真实手机 / 旧 APK

1. 地图手势、缩放、详情滚动与键盘（OPPO）。
2. 页面切换与动画的实际观感（低端机掉帧）。
3. 旧版 APK 升级到新版（同签名覆盖安装、飞行模式重启、Android Back）。
4. 小米健康真机授权与 raw 体成分口径比对。
5. 键盘/安全区/深浅色/大字号在真机上的表现。

### 6.4 需要用户 / 管理员授权

1. 生产 Supabase 管理员连接、schema/RPC/RLS 实库复核、只读备份角色。
2. 两个受邀账户真实开户、`legacy_profile_id` 映射、激活 Edge Function 部署。
3. 历史归属确认（`self` 与重复「何」档案 `a8b47cb7…` 的处置）。
4. 旧共享入口（`gym_pull`/`gym_push`/匿名 `health_read`）停写与口令轮换（**获批前不得提前关闭**）。
5. 冲突与跨设备回收站的产品决策（含"方案 A"书面定义）。
6. 真实加密备份、异地取回、隔离恢复演练。
7. 伙伴授权（`easy_v2_partner_*`）保留或关闭。
8. 正式发布（任何 main/gh-pages 变更）。
9. **PR #111 是否合并、是否移除仓库内已签名 APK**；`fix/worker-diagnostic-protocol`（3.9.9）与 #111（3.9.8）二选一。
10. APK 签名密钥、OPPO 真机验收、`android-release` 环境的人工批准。

### 6.5 适合交给其他 AI 的工作（边界清晰、互不冲突）

| 工作包 | 建议边界 | 冲突文件（需串行） |
|---|---|---|
| A. 遗留 CSS 清理 | 只改 `src/styles/*.css`，不改 JS/HTML | `src/styles.css` include 顺序、`tests/design-foundation.test.mjs` |
| B. 字体角色收敛 | 只改 `typography-roles.css` + `docs/design/typography-roles.json` + `scripts/check-typography.mjs` | 与 A 共享 CSS |
| C. 导航/营养入口 | `src/index.html`、`src/app-navigation.js`、`src/journal/nutrition.js`、`src/record-core.js` | 与 E（journal.js）共享 |
| D. 账户模式修复 | `src/account/*.mjs`、`src/account-entry.js`、`src/account-scope.js` | 与 E 共享 `journal.js` 的 `accountLocked`/`persist` |
| E. 同步与冲突 | `src/journal.js`（同步段）、`src/account/account-cache.mjs` | 与 C/D 共享 `journal.js` |
| F. 小米健康保真 | `src/measurements.js`、`src/record-core.js`（`latestBodyMetrics`）、`scripts/xiaomi_sync_bridge.py` | 与 C 共享 `record-core.js` |
| G. 测试补强 | `tests/**`、`.github/workflows/easy-pro-check.yml` | 与所有包共享 CI |

### 6.6 不应同时被多个 AI 修改的文件

`src/journal.js`、`src/index.html`、`src/record-core.js`、`src/app-navigation.js`、`src/app-settings.js`、`src/styles.css`、`src/styles/design-system.css`、`src/styles/typography-roles.css`、`build.mjs`、`dist/*`（生成物，禁止手改）、`.github/workflows/*`、`ops/release_pr.py`、`ops/pages_release.py`、`tests/isolated/*`。

---

## 附录 A：Easy Pro 总需求追踪清单（后续 AI 的统一依据）

> 权威顺序：`AGENTS.md`（执行纪律）＞ `docs/design/INTERACTION_SPEC.md`（2026-12-10 最终 UI 层级）＞ `docs/development/contract.md` / `docs/reliability.md`（安全与阶段门禁）＞ `PRODUCT.md` 的「独立账户最终规则（2026-12-10）」＞ 其他文档。`DESIGN.md`/`PRODUCT.md`/`README.md` 中的历史候选描述**不是**最终方案。

| 编号 | 最终需求（以用户最终确认为准） | 权威出处 | main 现状 | 状态 | 下一动作 |
|---|---|---|---|---|---|
| 01 | 记录优先、无强制教程、无经期追踪、15 条永久设计规则 | `AGENTS.md:24`、`docs/design/INTERACTION_SPEC.md:6-14` | 符合 | VERIFIED | 清理过期文档段落 |
| 02 | 底栏固定「恢复｜训练｜数据」，心率/哑铃/柱状图标；禁止第四入口与合并 | `docs/design/INTERACTION_SPEC.md:47-48`；#108 需求表 | 「身体/训练/数据」 | CONFLICT | 改名 + 更新 ICONOGRAPHY.md |
| 03 | 恢复页：人体图、状态、预计恢复时间、刺激来源、肌群详情；减少图例与重复状态 | `INTERACTION_SPEC.md:48`；#108 需求表 | 缺预计恢复时间；图例/列表头仍在 | PARTIAL | 展示 `hoursTo85`（标注估算）、精简重复状态 |
| 04 | 今日训练：删除热身建议与重复进度/统计/说明/入口 | `INTERACTION_SPEC.md:50`；#108 | 热身建议已无；仍有多处进度文案 | PARTIAL | 对照设计稿确认"重复"标准 |
| 05 | 周计划属训练模块（顶部标签 + 左右滑动）；**周期化训练** | `DESIGN.md:18-22`；用户需求第 5 项 | 周计划可用；周期化未实现 | PARTIAL | 由用户确认周期化是否仍属需求 |
| 06 | 数据首页顺序：训练概览 → 近期进步 → 身体数据 → 训练历史 | #108 需求表第 6 项 | 多出"训练统计"，健康数据被移走 | CONFLICT | 调整顺序 |
| 07 | 身体数据：6 项指标、逐项日期/来源/草稿、账户云同步 | #108 需求表第 7 项 | 指标齐全；返回按钮错误；来源标注有误 | PARTIAL | 修返回目标 + 来源/推导值 |
| 08 | 训练历史：完整历史、编辑/补录/删除、趋势 | 用户需求第 8 项 | 完整 | VERIFIED | — |
| 09 | 营养：保留简单入口与历史，不设底栏 | `PRODUCT.md:29,43`（历史）；#108 标"待用户确认" | **无可见入口** | CONFLICT | 用户决定入口位置后恢复 |
| 10 | 地图：训练页顶部入口；ID/搜索/缩放/拖动/动作关联 | `docs/PROJECT_MAP.md:29-39` | 完整 | VERIFIED | 真机验收 |
| 11 | 首次启动显示独立登录页（登录 + 继续本机使用；不强制；记住选择） | #108 需求表第 11 项 | 账户开关关闭时不显示 | PARTIAL | 合并 #108 或补首次启动逻辑 |
| 12 | 独立账户：何/玉，一人一账户，服务端隔离，切换需验证密码 | `PRODUCT.md:75-92` | 模块已合入但默认关闭；仍支持多训练人 | PARTIAL | 修 P0；确认一人一账户执行时机 |
| 13 | 本机模式长期保留，不得误述为已云备份 | `PRODUCT.md:75-92`；#108 第 13 项 | 存在但账户模式下锁定空态 | PARTIAL | 修锁定空态与文案 |
| 14 | 小米健康：设置内管理，仅何账户可读，来源区分 | `PRODUCT.md:89`；#108 第 14 项 | 链路存在；来源/时区/推导值有问题；生产未验证 | PARTIAL | 修推导值与来源；生产需授权 |
| 15 | 云同步：本地优先、离线队列、自动补传、换机恢复 | `docs/account-sync-contract.md`；#108 第 15 项 | 主链路已实现 | PARTIAL | 补冲突出口与毒丸隔离 |
| 16 | 同步冲突：能无损自动解决则自动，否则保留双方 | `docs/account-sync-contract.md:26-30`；**"方案 A"原文缺失** | 保留双版本 + fail-closed | NOT_VERIFIED | 请用户补书面定义 |
| 17 | 跨设备回收站：删除与恢复状态跨设备一致 | #108 第 17 项 | 仅本机 30 天 | NOT_STARTED | 需设计与授权 |
| 18 | 历史迁移：按唯一 ID 认领，先备份后迁移 | `PRODUCT.md:86-88`；`docs/development/b02-account-cutover.md` | 仅规划器 + 提案 SQL | NOT_VERIFIED | 需授权与演练 |
| 19 | 设置：独立页面、不新增底部入口、二级页统一返回 | `PRODUCT.md:90`；#108 第 19 项 | 符合；二级页组件混用 | PARTIAL | 统一组件；确认宽屏形态 |
| 20 | 隐私与安全：真实反映隔离/授权/存储 | `src/index.html:498-511` | 文案存在但与实际（共享口令）不符 | PARTIAL | 修作用域读取与安全模式导出范围 |
| 21 | 备份与恢复：保留、不覆盖、不跨账户 | `docs/reliability.md:45-46` | 本机完整；账户模式恢复有风险 | PARTIAL | 修账户模式恢复 |
| 22 | 全局视觉与字体统一 | `docs/design/TYPOGRAPHY_SPEC.md`；`AGENTS.md:25` | 多套系统并存 | CONFLICT | 收敛设计系统 |
| 23 | 手势与动画：自然连续、无顿挫 | `docs/design/INTERACTION_SPEC.md:13-14` | 点击无过渡；滑动双位移；对话框无动画 | PARTIAL | 统一过渡策略 |
| 24 | 自动更新：SW/清单/回滚/版本一致；旧版兼容 | `docs/reliability.md:2-3` | Web 侧完整；#111 未合入；APK 真机未验收 | PARTIAL | 合入 #111；真机验收 |
| 25 | 历史 PR/分支治理 | `docs/development/workflow.md` | 122 个未合并分支 | PARTIAL | 归档清单；#106 永不合并 |
| 26 | 测试与验收流程 | `AGENTS.md:3-7` | 有 CI 门禁；部分测试为静态断言 | PARTIAL | 补行为测试；真机验收 |
| 27 | 最终交付 | `docs/release-automation.md` | 3.9.7 已发布；P0/P1 未清 | PARTIAL | 先清 P0/P1 |

---

## 附录 B：本次审计未验证 / 无法验证事项（不得当作已验证）

| 事项 | 原因 |
|---|---|
| 公开 `index.html`（1.75 MB）字节核验 | 多次下载超时/SSL 中断；`version.json`/`sw.js`/`manifest` 已核验一致 |
| 生产 Supabase（表、RLS、RPC、Edge Function、账户 UUID、`health_*` 数据） | 禁止连接生产；仓库文档自述 `easy_v2_health.sql` 为 "PROPOSAL — not applied to production" |
| 真机（OPPO）行为：手势、键盘、动画、旧 APK 升级、小米健康授权 | 无设备 |
| 旧版 APK 是否已解决自动更新 | 网页端更新成功 ≠ 旧 APK 已解决；#111 仍开放 |
| 完整浏览器回归（mobile-smoke / scheme-c-ui / update-cross-version）实际结果 | 见附录 C（测试代理在隔离副本中的运行结果） |
| 隔离数据库门禁 | 需要 postgres 系统用户，本机无法执行 |
| 数据库会话时区（影响 #114 的归属日方案） | 需管理员只读连接 |
| 真实备份、异地取回、隔离恢复演练 | 未发生 |

---

## 附录 C：测试与 CI 证据（已核实部分）

**CI 实际执行的内容**（`.github/workflows/easy-pro-check.yml`、`ops/test-e2e.sh`、`package.json`）：

- 快速检查 `npm run test:fast`：Node 单测（含账户隔离、构建校验、静态检查）+ 发布校验 + ESLint。
- 完整回归 `npm run test:e2e`：`tests/mobile-smoke.mjs`、`tests/scheme-c-ui.mjs`、`tests/interaction-gestures.mjs`、`tests/isolated/account-entry.browser.mjs`、`tests/isolated/account-e2e.browser.mjs`。
- 独立数据库门禁 `.github/workflows/account-isolation-db.yml`（需要 postgres 系统用户，本机无法执行）。
- Pages 公开校验 `.github/workflows/verify-public-pages.yml`（gh-pages 分支）。

**已核实不在 CI 的测试**：

| 测试 | 状态 |
|---|---|
| `tests/update-cross-version.mjs`（跨版本升级/降级/篡改/慢链路） | **不在 CI**，仅被 `tests/test-isolation.test.mjs:38` 静态读取 |
| `tests/test_xiaomi_bridge_matching.py`（采集端 raw 匹配） | **不在 CI**（CI 只跑 `python3 -m unittest discover -s tests -p 'test_release*.py'`） |
| `tests/isolated/health-write.db.mjs` | 验证的是**已被取代的旧契约**，且需要真实 `HEALTH_JSON` |
| PR #115 新增的 `tests/audit/*` | PR 自述**按设计全部失败**（缺陷证据），且不在 CI 收集范围 |

**测试可信度问题**：`tests/measurements-health.test.mjs` 几乎全部是**源码正则断言**（只检查源码里有没有某段文本），唯一行为级断言只覆盖 `healthTimeLabel('2026-12-09')`；`normalizeHealthPayload` 的数值/来源/去重行为在 main 上**没有任何行为测试**。

### C.1 本次在隔离副本中的实测结果（`/tmp/gym-test-run`，Node 24.1.0，未连接生产）

| 项目 | 结果 |
|---|---|
| `npm ci --include=dev` | exit 0（157 packages） |
| `npm run test:fast`（= `ops/preflight.sh --iteration`） | **exit 0**（含 `node --check`、`node build.mjs`、单测、发布校验、ESLint） |
| `node --test tests/*.test.mjs` | **177 通过 / 0 失败**（9.2s） |
| `python3 -m unittest discover -s tests -p 'test_release*.py'` | **84 OK，2 skipped**（缺 `pg_dump`/`age`，合成备份周期与真实演练用例被跳过） |
| `tests/test_xiaomi_bridge_matching.py`（单独运行） | 3 OK（**CI 不会跑到**） |
| `tests/mobile-smoke.mjs` | **exit 0**（51s；含旧版 Service Worker 回归：无 `AbortSignal.timeout`、下载失败/慢速、完整性校验、被封版本不重试、启动失败回滚且个人数据不变） |
| `tests/scheme-c-ui.mjs`（带 `EP_BASELINE_DIST`） | **exit 0**（92s；`executed 125 / failures 0`，33 张截图；**基线对比只产出截图，无像素 diff 断言**） |
| `tests/interaction-gestures.mjs` | **exit 0**（24s；CDP 真实触摸） |
| `tests/isolated/account-entry.browser.mjs` | **exit 0** |
| `tests/isolated/account-isolation.db.mjs`（真实 PostgreSQL） | **29/29 通过**（非 root 运行，本地端口，未连接生产） |
| `tests/isolated/account-e2e.browser.mjs` | **不稳定**：3 次运行 2 次失败（① `recordSet` 等待 `#journal-weight` 可见 10s 超时；② `conflict copies are both present locally` 在服务端确认后立即读本地存储） |
| `tests/update-cross-version.mjs` | **不稳定**：6 次运行 3 次失败（`tests/update-cross-version.mjs:116` "update parameters must not survive a resolved launch"；`:118` "the new version must become the confirmed stable one"） |
| `tests/isolated/health-write.db.mjs` | **无法运行**（需要 `process.env.HEALTH_JSON`，仓库无 fixture） |
| 构建可复现性 | 重新 `node build.mjs` 后 `dist/index.html` sha256 与提交值**完全一致**（`710fd484…`），`git diff --stat -- dist docs/icon-reference.html` 为空 |

**两处不稳定的根因（已定位）**：`update-cross-version` 的断言落在"`<head>` 的版本 meta 已更新"与"`src/app-settings.js:7` 的 `history.replaceState` 清理 `?epv`"之间的时间窗口（`src/index.html:7` vs `:571`）；`account-e2e` 的冲突断言在服务端双版本确认后**立即**读取本地存储，未等待本地冲突副本写入。两者都是**等待策略竞争**，在 2 vCPU 沙箱中暴露；**GitHub CI 上的实际通过率本次无法验证（未调用 Actions API）**。

### C.2 CI 覆盖缺口（已核实）

| 缺口 | 证据 |
|---|---|
| `tests/update-cross-version.mjs` 不在 CI | 未被 `easy-pro-check.yml`、`ops/test-e2e.sh`、`package.json` 引用 |
| `tests/test_xiaomi_bridge_matching.py` 不在 CI | CI 只匹配 `test_release*.py` |
| `tests/isolated/health-write.db.mjs` 不在 CI 且无法独立运行 | 需要 `HEALTH_JSON` |
| 账户隔离数据库门禁对普通业务 PR **不触发** | `account-isolation-db.yml` 仅在改动 `src/account/**`、`scripts/sql/easy_v2_health.sql`、`tests/isolated/**` 或该工作流时运行 |
| **main push 命中"合并树证明"时，回归 job 只做构建校验+回执，单测/ESLint/Python/浏览器/账户 E2E 全部被跳过** | `easy-pro-check.yml:27-32` + 各步骤 `if: steps.proof.outputs.reuse != 'true'`（文档记载此类 run 约 12 秒） |
| 视觉"回归"无自动像素 diff | `scheme-c-ui.mjs:740-751` 只写 `before-*.png`/`after-*.png` |
| 公开校验存在针对 3.8.6 的硬编码历史豁免 | `ops/verify-public-pages.yml:42` |
| 仓库内存在直接触达生产云的自动化 | `.github/workflows/keepalive.yml` 每 5 天用内联 publishable key 请求生产 Supabase REST（本审计未运行、未打印该密钥） |

### C.3 无任何单测覆盖的模块

`src/account-scope.js`、`src/recovery-ui.js`、`src/recovery-map-data.js`、`src/typography.js`、`src/ui-adapter.js` 无单测；`src/account-entry.js` 仅由隔离浏览器套件通过构建产物覆盖；`src/map-catalog.js`、`src/app-settings.js` 只被静态正则触及；`src/journal/*`（nutrition、daily-execution、history-report、trend 等）只有"组装一致性"检查，行为仅由浏览器套件覆盖；`dist/sw.js` 无单测。

---

## 附录 D：PR / 分支 / 未集成工作全景

### D.1 开放 PR 分类（25 个）

**A. 仍然有效、main 确实缺失（建议保留并按序处理）**

| PR | 内容 | 与 main 的关系 | 合并前必须处理 |
|---|---|---|---|
| #108 | 恢复命名、恢复页估算与精简、今日训练去重、数据首页顺序、一人一账户、首次启动登录页、隐私页真实描述 + `tests/visual-acceptance.mjs` | 完全未集成（main 仍「身体」、仍有图例/列表头/计数） | ①版本号仍写 **3.9.7**（与已发布版本相同），必须重新编号并重建 dist；②与 #106 在 6 个源文件冲突；③与 #111/#114/#100/#88/#67 冲突 |
| #114 | 小米健康来源完整性（保留 source/device/time_precision、停止推导值、按记录日期归属、采集端传来源字段、8 项行为测试 + 浏览器回归） | main 确实存在其要修的问题（`measurements.js:182` 推导脂肪量、`record-core.js:266` 按浏览者时区归属） | ①**必须先确认数据库会话时区**（其 `measuredAt.slice(0,10)` 在 UTC 会话下会让中国区凌晨测量归到前一天）；②与 #112 同改 workflow；③dist 版本号未递增 |
| #112 | 17 类同步场景矩阵 + 隔离浏览器验证 + 文档 | main 无这两个文件 | 与 #114 同改 `easy-pro-check.yml` / `ops/test-e2e.sh` |
| #111 | 旧版 WebView 启动 polyfill（升 3.9.8）+ CI 字体安装重试 | main 无 polyfill | ①**head 含已签名 APK 入库，必须移除**；②与无 PR 分支 `fix/worker-diagnostic-protocol`（3.9.9）重复；③不覆盖语法级 `?.`/`??`；④未新增测试 |
| #76 | 离开动作时保留补录日、移除「回到今天」 | main `journal.js:372-376` 无补录分支 | 落后 main 144 提交，需 rebase + 重建 dist |
| #73 | 已完成动作下沉排序（`orderedMoves`） | main 无该排序 | 需 rebase + 重建 dist |
| #74 | 7 项 legacy/device 域数据可靠性不变式 | main 的同名文件是账户域 14 项 | **必须并入** main 现有文件，不能整文件合并（add/add 冲突） |
| #31 | 智能地图作为器械/动作切换器 | main 完全未集成（`smartChoices`/`openSmart`/`planMoveId` 为空） | 落后 241 提交、11 文件冲突、含记录归属语义变更 |
| #12 | 邀请制手机号/密码 + 伙伴授权 + AAL2 + staging SQL | main 无 `staging/`、`supabase/staging/` | ①文档声称"已部署至现有 Supabase"**未核实**；②与"不开发跨账户共享"冲突；③需用户授权 |
| #70 | 多智能体协调与发布队列协议（文档） | main 无该文档 | 无冲突，可直接合并 |
| #115 | 验收审计交付物（报告 + 总需求追踪 + 8 项验收测试 + 本机模式浏览器验收） | main 无 `docs/audit/`、`tests/audit/` | 8 项测试**按设计全部失败**（缺陷证据） |
| #113 | 核心域核对基线与 P0 追踪（仅文档） | main 无该文档 | 无冲突 |
| #10 | 发布管线加固（`src/sw.js` 单一版本源 + preflight 拒绝无版本提升的产物变更） | main `build.mjs` 仍直接改写 `dist/sw.js` | 落后 299 提交；与 main 现有方案需二选一 |
| #1 | 产品边界章节（文档） | 与 main `AGENTS.md:24` 部分重复 | 需人工合并 |

**B. 已被取代 / 重复，建议关闭（10 个）**

`#100`（被 #102 取代，patch-id 已在 main）、`#104` / `#105`（head 已在 main，合并为空操作）、`#86` / `#88`（被 #90 取代）、`#75`（重复已合并的 #83）、`#81` / `#82`（自述"勿合并"，且会回退 main 的账户/健康实现）、`#41`（会删除 main 的 `typography-roles.css` 并回退 3.9.3 设计系统）、`#67`（大部分已被 #68 与 B01 取代）。

**C. 与最终方案冲突，必须由用户裁决**

`#106`（draft）：删除 `#view-recovery`、恢复并入数据页、**移除「隐私与安全」设置页**、版本号仍是 3.9.5、未 rebase、未跑 CI —— 与 `AGENTS.md:25`「Keep exactly three first-level tabs」和 2026-12-10 最终确认**方向相反**。

### D.2 无 PR 的孤儿分支（13 个）

| 分支 | 最后提交 | 判断 |
|---|---|---|
| `fix/worker-diagnostic-protocol` | 2026-12-11 23:44 | **最新工作**，基于 main HEAD，含 #111 的 polyfill + worker 诊断应答，版本 3.9.9；与 #111 重复，**应提 PR 或与 #111 二选一** |
| `trae/m4-nav-final` | 2026-12-11 23:36 | 基于 main HEAD，身体→恢复 + 去掉导航条胶囊样式 + 新增 `tests/isolated/nav-contract.browser.mjs`（断言「恢复>训练>数据」）；**与 #108 重复**，版本仍写 3.9.7 |
| `storage/indexeddb-local-first` | 2026-12-08 | IndexedDB local-first 候选 + 测试（对应批准路线第 3 阶段），未集成 |
| `dev/pr3-record-reference-prep` | 2026-12-09 | 记录参考预填预研，6 文件冲突（`recording-input.js` 已由 #58 进 main） |
| `easy-pro-android` / `feat/easy-pro-3.3-polish-android` / `easy-pro-android-insets-20261207` / `easy-pro-android-stage01-versioning` | 2026-12-07~08 | 原生 Android 长期分支（AGENTS 规定保留） |
| `ops/web-release-mutex` | 2026-12-11 | **整棵树只有 `release-mutex.json`**，是发布锁载体，**绝不能合并**（合并会"删除"整个工作树） |
| `health-sync-validation-20261207` | 2026-12-07 | 落后 378 提交，已被 B01/B02 取代 |
| `trae/agent-ZID01w`、`chatgpt-maintenance-test-20261207` | 2026-12-07 | 基于 Initial commit 的试验分支，勿合并 |
| `gh-pages` | 2026-12-11 | 发布分支 |

### D.3 main 最近的合并脉络与"方向反转"

| 时间(+0800) | 提交 / PR | 内容 |
|---|---|---|
| 12-10 02:20 | `6a344cd` / **#68** | 两入口整合（营养退出一级导航） |
| 12-10 23:30 | `2d9a63e` / **#85** | **重新加入第三入口 `view-recovery`**（当时文案为「恢复」，图标 refresh-cw） |
| 12-11 10:52 | `7b6e307` / **#90** | 3.8.56：改名「身体」+ heart-pulse 图标；恢复页去标题 |
| 12-11 17:01 | `cc47be9` / **#98** | 连续滑动导航（4 站 `PAGE_ORDER`） |
| 12-11 17:02 | `41d5654` / **#95** | Framework7 统一设计系统；`AGENTS.md:25` 写入"恰好三个一级标签" |
| 12-11 17:27 | `5a2a485` / **#101** | 3.9.4 |
| 12-11 17:43 | `2ade194` / **#102** | A02 整合（"替代 #100"），**同时把 #104/#105 的 head 带入 main**（导致这两个 PR 至今仍开放但内容已在 main） |
| 12-11 18:21 | `20b5297` / **#107** | 3.9.6 整合（B01/B02-B/B02-C） |
| 12-11 21:47 | `2fe2b52` / **#109** | 旧版客户端自动更新 |
| 12-11 22:18 | `468c836` / **#110** | 真实 SW 作用域下的旧版更新测试 |

**方向反转与重复实现**：

1. 导航：两入口（#68）→ 三入口「恢复」（#85）→ 改名「身体」（#90）→ 不变式写入 AGENTS.md（#95）→ **#106 又要改回两入口**。
2. 文案：#90 的图例「需要更多恢复/正在恢复」→ #91（`0fde219`）改回「需要休息/恢复中」。
3. 同一功能多次实现：date-only 标签（#83 已合并 vs #75 仍开放）；身体快捷录入（#100 vs #102）；三页 UI 精简（#86 → #88 → #90）；账户与健康（#77/#78/#80 合并后，#81/#82 又各自重做 draft）。
4. **无任何 revert 提交**（`git log --grep=revert|rollback` 只命中更新回滚机制相关提交）。

### D.4 必须由用户裁决的冲突（7 项）

1. **导航方案**：现状「身体/训练/数据」 vs #108 / `trae/m4-nav-final`「恢复/训练/数据」 vs #106「训练/数据 + 删隐私页」。
2. **旧版启动兼容二选一**：#111（3.9.8，head 含 APK） vs `fix/worker-diagnostic-protocol`（3.9.9，无 APK，含 worker 诊断）。
3. **恢复页与数据页信息层级**：#108（去图例/列表头/计数） vs #106（恢复并入数据页、删隐私页）。
4. **账户路线**：main 现有 `src/account/*.mjs` vs #12（邀请制 + 伙伴授权 + AAL2，文档声称已部署生产）。
5. **字体/设计系统**：main 3.9.3 vs #41（会回退设计系统）→ 建议放弃 #41。
6. **版本号策略**：#108 与 `trae/m4-nav-final` 都写 3.9.7（= 已发布版本）却改变产物；#106 写 3.9.5；#100 写 3.9.4 → 合并后必须重新编号 + `node build.mjs`。
7. **CI 接入顺序**：#112 与 #114 同改 `easy-pro-check.yml` + `ops/test-e2e.sh`；#115 的 `tests/audit/` 不在 CI 收集范围。

---

*本报告仅做审计，未修改任何源码、配置、数据库或发布分支。*
