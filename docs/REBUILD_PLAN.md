# Easy Pro 重建方案（阶段一交付：源码审计 + 架构 + 迁移方案）

> 本文件是**技术来源与阶段记录**。产品需求的唯一清单是 `docs/EASY_PRO_TASKS.md`；
> 文中出现的「第四代」是历史称呼，统一底座就是 Easy Pro 本身。

状态：**阶段一完成（只读审计 + 方案）**。本文件所有结论都来自实际读取的源码，证据以「文件:行」标注。
阶段二（建立独立底座并完成构建/运行/测试）已开始，见第 9 节。

---

## 0. 一页结论

1. **底座可行**：openGym v1.4.6（commit `97f0c919`）是 React 19 + Vite 8 + Capacitor 8 + Node API 的成熟工程，前端 5,632 条动作、训练引擎、计划/周期化、恢复模型、正背面人体模型、导入导出、离线与同步齐备，且自带大量测试。Easy Pro 不需要再写这些。
2. **许可必须先接受**：新 Easy Pro 整体变成 **AGPL-3.0-or-later**（含 App Store 分发例外）。人体模型轮廓是 MIT（MuscleMap），可保留；**动作图片/动画（Gym visual）禁止携带**，本分支已物理排除 `catalogue/media/still|clip`（216 MB）。
3. **统一架构（建议，待所有者确认）**：客户端用 openGym 的 store + `lib/sync-merge.js`；服务端**不新建服务器**，在现有 Supabase 项目上实现 openGym 的「每账号单文档 + rev + 409 + 服务端盖章」契约，淘汰 item 级 `account_items` 同步（旧表保留只读用于回滚）。账户继续用 Supabase Auth，训练搭子与小米健康 Edge Function 原样保留。
4. **Android 覆盖升级可行但有一个硬门槛**：旧壳从 `https://h1509426121-pixel.github.io/gym-map/` 加载页面，新 Capacitor 壳默认 `https://localhost`，**origin 不同则 localStorage 不可见**。必须让新壳使用与旧壳相同的 origin（`server.hostname` 设为旧 host + `androidScheme: https`），并在首次启动清理旧 Service Worker；同时 `applicationId` 改回 `io.github.h1509426121pixel.easypro`、`versionCode` 必须 > 30103、使用原签名密钥。
5. **小米健康不能想当然**：openGym 只有体重/体脂/去脂体重/骨量/体水分/基础代谢/围度/心率/步数，**没有**骨骼肌量、肌肉量、肌肉率、脂肪量、内脏脂肪、身体评分、腰臀比、睡眠评分和设备型号；也没有设备来源字段的落库。必须新增小米专用测量模型，并保留现有 Supabase Edge Function 链路。
6. **两处 openGym 语义与 Easy Pro 规则冲突，必须扩展**：① openGym 同一记录 id 冲突时按字段最后写入自动合并，**不保留双方版本**；Easy Pro 要求无法无损解决时保留双方版本交用户处理。② openGym 回收站恢复是**原地恢复**（墓碑取负值），Easy Pro 要求恢复生成新 ID。

---

## 1. 实际读取的源码与证据

### 1.1 openGym（`git clone --depth 1`，HEAD `97f0c91925106f505838e22e7cdc9ce49a323deb`，2026-11-30，v1.4.6）

| 事实 | 证据 |
|---|---|
| 许可 AGPL-3.0 + App Store 例外 | `LICENSE`（661 行）、`NOTICE.md:8-14` |
| 人体轮廓派生自 MuscleMap（MIT） | `NOTICE.md:15-48`、`frontend/src/lib/body-paths.js:1-14` |
| 动作媒体由 Gym visual 授权、第三方禁用 | `NOTICE.md:47-64`、`catalogue/media/NOTICE.md` |
| 动作文本 MIT 子集与 AGPL 自写 | `NOTICE.md:66-75`、`catalogue/exercises/*.json` 的 `textSource` |
| 前端栈 | `frontend/package.json`：react 19.3.1、vite 8.3.4、@capacitor/core 8.5.3、zustand 5、react-router-dom 7、leaflet 1.9.4、typescript 7.0.2、vitest 4.1.12 |
| 架构（客户端/服务端/同步/媒体/发布） | `docs/ARCHITECTURE.md:1-198` |
| 状态单文档 + localStorage + 手机文件镜像 | `frontend/src/store/useStore.js:38-72`、`frontend/src/lib/mobile.js:51-149` |
| 同步：单文档 rev + 409 + 字段级盖章 | `frontend/src/lib/sync-merge.js`、`api/server.js:3166-3260`、`api/sync-stamps.js` |
| 每账号恰好一个状态文档 | `api/server.js:245` |
| 目录规模 | `catalogue/exercises` 6,554 个文件（5,632 动作 + 922 变体）、`catalogue/i18n` 27 MB、`frontend/src/lib` 867 文件 |
| Android 包名/版本 | `frontend/android/app/build.gradle:4,10,13-14`（`ch.duartesantos.opengym`，versionCode 57） |
| Capacitor 默认 origin | `frontend/capacitor.config.json`（无 `server` 段 → `https://localhost`） |

本地已验证（阶段二前半）：`npm ci` 成功（257 包）、`npm run build` 成功（约 10 秒）、`VITE_DEMO=1` 浏览器版构建成功并可启动（截图 `/tmp/opengym-shots/demo-01-boot.png`，localStorage 出现 `gym_state_v1` 等键，无失败请求）。

### 1.2 原 Easy Pro（`/tmp/gym-audit`，main = `444c689`，3.13.0）

| 事实 | 证据 |
|---|---|
| 线上字节与 main 一致 | `https://h1509426121-pixel.github.io/gym-map/` 的 `index.html` sha256 = `ee2f6eb…`，与 `dist/index.html` 相同 |
| 快速预检通过 | `bash ops/preflight.sh --iteration`：212 个 Node 单测通过、18 个小米桥接 Python 测试通过、构建与发布校验通过 |
| 完整浏览器回归通过 | `bash ops/test-e2e.sh` 退出码 0（含跨版本升级 3.8.56→3.13.0、回滚、旧 WebView、账户隔离、同步冲突、健康来源） |
| 数据模型 | `src/journal.js:112-113`（profiles/movements/sets/activities/sports/bodyStats/plans/correctionBackups）、`src/record-core.js:1-60` |
| 服务端契约 | `docs/account-sync-contract.md`（`auth.uid()` 归属、`expected_seq` 冲突、墓碑、搭子 RPC） |
| 搭子能力 | `src/account/account-service.mjs:64-70`（`easy_v2_partners` / `partner_invite` / `partner_accept` / `partner_set`） |
| 小米健康链路 | `supabase/functions/xiaomi-health-sync/*`、`src/measurements.js:236-315` |
| Android 旧壳 | `origin/easy-pro-android:android-app/config.xml:2,5,12-13`、`android-app/MainActivity.java:28-32,98-138` |

---

## 2. 许可证与素材授权核查（结论：可采用，但有三条硬约束）

| 资产 | 实际许可 | 证据 | Easy Pro 处置 |
|---|---|---|---|
| openGym 代码 | AGPL-3.0-or-later + App Store 例外 | `LICENSE`、`NOTICE.md:8-14` | 整体继承；仓库必须公开源码并保留声明 |
| 人体轮廓 `body-paths.js` | MIT（MuscleMap，© Melih Colpan） | `NOTICE.md:15-48` | 保留并署名 |
| 动作文本（1,322 条 `textSource: exercisedb`） | MIT（ExerciseDB v1，© Hasan Emir Yıldırım） | `NOTICE.md:66-75` | 保留并署名 |
| 动作文本（4,310 条 `textSource: opengym`） | AGPL | 同上 | 随整体 AGPL |
| **动作图片与动画 `catalogue/media/`** | **Gym visual 专有授权，第三方无权复用/提取/再分发，禁止用于训练或提示 AI** | `NOTICE.md:47-64`、`catalogue/media/NOTICE.md` | **物理排除**；任何构建不得调用 `scripts/catalogue/stage-media.mjs`（本分支 `build:mobile` 已移除该调用，并新增一个会直接失败的 `build:mobile:upstream-media`） |
| lean-qr / jsQR / ML Kit 插件 | MIT / Apache-2.0 / Apache-2.0 | `NOTICE.md:76-140` | 可用 |
| Garmin Connect IQ SDK | 闭源（Garmin 许可） | `NOTICE.md:141-188` | 不入库；Easy Pro 暂不需要 |

**AGPL 义务落地清单**（必须在发布前完成）：
1. 仓库根保留 `LICENSE` 与 `NOTICE.md`，并在 `NOTICE.md` 追加 Easy Pro 自己的修改说明与版权行。
2. 任何对外分发（网页、APK、商店包）都要能拿到对应源码；公开仓库已满足，仍需在应用内「关于」页写明源码地址与许可。
3. 不得把 Gym visual 媒体以任何形式带入（包括截图、演示数据、构建缓存）。

---

## 3. openGym 直接继承清单（不重复造轮子）

| 能力 | openGym 现状 | 证据 | 继承方式 |
|---|---|---|---|
| 动作库 | 5,632 条 + 922 变体，23 种语言翻译，按肌肉/器械筛选 | `catalogue/`、`frontend/src/lib/exercises-data.js` | 直接继承（去媒体） |
| 训练记录与每组数据 | workout → entries → sets，含 RIR/RPE、drop set、rest-pause、per-side、timed、cardio | `lib/finish-workout.js:121-192`、`lib/workout-model.js:16-53` | 直接继承 |
| 计划与周期化 | routines + week/dayPlan/rotation/queue/programmes，9 种进阶规则 | `lib/progression.js:29-36`、`lib/rotation.js`、`lib/queue.js` | 直接继承 |
| 上次数据自动带出 | `exWeights`、progression 读历史 | `lib/progression.js:392-404` | 直接继承 |
| 肌群训练量与恢复 | 疲劳模型（半衰期 24/30/48h、有效组/8、饱和）+ 三档状态 | `lib/recovery.js:496-549`、`lib/recovery-view.js:12-46` | 直接继承模型，映射到 Easy Pro 三态 |
| 正背面人体模型 | 4 视图 333 条 path，INERT 只画轮廓 | `lib/body-paths.js`、`components/BodyMap.jsx:38-67` | 继承几何，重写交互组件（见 4.4） |
| 历史与进步趋势 | 1RM 曲线、结构平衡、年度热力图、体重曲线 | `views/Stats.jsx`、`lib/onerm.js`、`lib/structuralBalanceTemplates.js` | 直接继承 |
| 离线与恢复 | localStorage + 手机文件镜像 + 备份/恢复 | `store/useStore.js:38-72`、`lib/mobile.js`、`lib/backup-sane.js` | 直接继承 |
| 多设备同步与冲突 | 单文档 rev + 409 + 字段级盖章 + kept copy | `lib/sync-merge.js`、`api/sync-stamps.js` | 客户端直接继承；服务端重写到 Supabase（见 5） |
| 导入导出备份 | 整份 JSON、含媒体 zip、CSV、Strong/Hevy/FitNotes 等 | `lib/backup-media.js`、`lib/import-apps.js`、`docs/DATA_IMPORTS.md` | 直接继承（媒体 zip 分支需禁用） |
| Health Connect / Apple Health | 双向：训练写出、体重/体成分/心率读入 | `frontend/android/.../HealthConnectPlugin.java`、`lib/health-sync.js` | 继承并扩展小米字段（见 4.5） |

---

## 4. Easy Pro 独有能力的重建设计

### 4.1 最终导航结构（恢复 → 训练 → 数据）

openGym 现状是 5 个 tab（Home / Plan / Start / Stats / Exercises）+ 中央 FAB（`components/TabBar.jsx`）。
Easy Pro 必须换成**固定三个一级入口**，且不允许新旧导航并存：

| Easy Pro 入口 | 承载的 openGym 页面 | 改造 |
|---|---|---|
| 恢复 | 新建 `/recovery`：人体模型 + 恢复三态 + 肌群详情 | 用 `lib/body-paths.js` + 自写 `EasyBodyMap`；数据来自 `lib/recovery.js` |
| 训练 | 今日训练（`Home` 的今日课表与开始训练）、每周计划（`Plan`）、器械地图（新建）、动作选择与记录（`Workout` + `Library`） | 新建 `EasyTabBar`；训练内二级页用统一 `.ep-page` 骨架；`Workout` 进行中隐藏 tab（openGym 已有 `no-tabbar` 机制） |
| 数据 | 训练概览（`Stats` 概览）、近期进步（1RM/趋势/结构平衡）、身体数据（`Measurements` + 小米）、训练历史（`History`） | 合并入口，禁止重复卡片 |
| 设置 | 独立全屏二级页 | 复用 `views/Settings.jsx` 的分组结构，替换为 Easy Pro 分类 |

必须删除/关闭的上游「非产品」内容：Advent 日历、年度总结、每月挑战、Community、Coach、Trainer、Admin、Modules、Programmes 等（首页已出现「Door 12 is waiting for you」「Show me my year」「This month's challenges」）。Easy Pro 规则明确不要积分、排行榜、挑战。

### 4.2 场馆地图（方案 B）

openGym **完全没有**场馆平面图/器械地图（`leaflet` 只用于到店提醒选坐标：`components/GymMap.jsx`、`views/GymReminder.jsx`）。需要新建：

- 状态：`S.gymMaps = { [gymId]: { v:1, basemap:{kind:'svg'|'image', data|dataUrl, w, h}, items:[{id, kind, label, x, y, w?, h?, rot?, mk?, exIds:[]}], _ts } }`，并在 `lib/sync-merge.js:98` 的 `STAMPED_MAPS` 登记以参与同步。
- 复用：`lib/gym-inventory.js`（场馆/器械档案）、`lib/equipment.js`、`lib/machine-kinds.js`、`lib/journal.js`（场馆备注）、`lib/exercises.js`（动作↔器械）、`lib/exercise-history.js`（器械↔记录）。
- 新增：场馆 JSON Schema（供其他 AI 生成）、导入预览、SVG/图片底图渲染（图片用 `L.CRS.Simple` 或纯 SVG viewBox 相机）、器械点击热区、拖动/缩放后坐标正确性、导出与分享、重复 ID 识别、错误文件安全拒绝、SVG 脚本注入防护（必须 sanitize，禁止 `<script>`/`on*`/外链引用）。
- 底图**不得**使用 `catalogue/media/`。

### 4.3 训练计划导入（方案 A）

openGym 已有：`lib/plan-share.js`（`buildPlanBundle:267`、`parsePlan:315`、`mergePlan:396`）与 `sheets.jsx:3399-3445` 的导入入口。
现状缺口：**预览只有一行汇总**、**只有「Add to my plan」**（`mergePlan` 一律新 uid 追加，从不覆盖）、没有 replace 分支。

Easy Pro 需要：
1. 完整预览：逐 routine、逐动作（名称/组数/次数/重量/休息/进阶），未匹配动作单独列出（`parsePlan` 已返回 `dropped`）。
2. 二选一：**新增到现有计划**（沿用 `mergePlan`）／**替换现有计划**（新增 `replacePlan`：重写 `week/dayPlan/rotation.sequence/queue.ids/programmes` 指针，替换前把旧计划快照到 `correctionBackups` 以便回滚）。
3. 历史保护：任何分支都**不得写 `S.workouts`**；替换会让 `sessionsFor(S, exId, cfg, rid)`（`lib/progression.js:392`）的每 routine 历史脱钩，必须在确认文案中说明，并优先保留原 routine id 以延续进阶历史。
4. 导入失败回滚：写入前先做快照，异常时整体还原。

### 4.4 人体模型（方案 A）

- 几何：直接用 `frontend/src/lib/body-paths.js`（MIT），四个视图各自 viewBox（男前 `0 95 727 1280`、男背 `718 95 727 1280`、女前 `0 0 650 1450`、女背 `823 0 650 1450`）。
- 映射（Easy Pro 16 个肌群全部有对应，无缺口）：
  - 1:1（14 个）：chest、lower-back、quadriceps、hamstring、gluteal、biceps、triceps、trapezius、calves、abs、forearm、adductors、hip-flexors、obliques
  - upper-back → `lats` + `upper-back`
  - deltoids → `front-delts` + `side-delts` + `rear-delts`（openGym 泛化权重 1 / 0.6 / 0.4，`lib/muscles.js:44-46`）
  - openGym 有而 Easy Pro 无恢复状态：`serratus`、`tibialis`（需决定并入相邻肌群还是显示为「未跟踪」，**不得臆造状态**）。
- 交互：openGym 的 `BodyMap.jsx` 用**每条 path 的 onClick** 作为热区，键盘只给每块肌肉第一条 path（`:55-61`）。Easy Pro 需要「独立肌群交互 + 热区准确 + 正反面一致」，因此自写 `EasyBodyMap`：按肌肉分组 `<g data-muscle>`、正反两图同时渲染、每个肌群可聚焦、点击后恢复焦点。
- 状态：`lib/recovery-view.js:12-18` 的三档（<0.25 ready、≤0.5 recovering、>0.5 fatigued）直接对应 Easy Pro 的「状态平稳 / 恢复中 / 需要休息」。
- 验收要求：至少三轮真实页面截图对比（移动端 390×844 与桌面），检查比例、肌群边界、点击热区、恢复着色、移动端不变形。

### 4.5 小米健康（保留专项能力）

- 现有链路：Android 壳**没有原生桥**，数据来自 Supabase RPC `health_read`（`src/measurements.js:289-315`）+ Edge Function `supabase/functions/xiaomi-health-sync/`（`mifit.ts`、`normalize.ts`）。
- openGym 的 Health Connect 只有：体重、体脂、去脂体重、骨量、体水分、基础代谢、围度、血压脉搏、静息心率、HRV、步数、睡眠；读入后 `origin`（来源包名）被丢弃（`lib/health-read.js:26-33`），**没有设备型号字段**。
- 必须新增：小米专用测量模型（骨骼肌量、肌肉量、肌肉率、脂肪量、内脏脂肪、身体评分、腰臀比、睡眠评分、设备型号、`source_record_id`、`time_precision`），并保证**来源标记不被丢弃**；`lean`（去脂体重）**不得**换算成骨骼肌量。
- 结论：「openGym 已有 Health Connect ⇒ 小米健康已兼容」**不成立**。

### 4.6 账户与训练搭子

- openGym：每 uid 一个状态文档（即一个训练档案），多档案 = 多账号（`api/server.js:245,1697`）；passkey + 可选密码；设备配对一次性码。
- Easy Pro 规则：**每个正式账户对应一个人**（与 openGym 一致，可直接继承）；**本机模式继续支持多人轮流记录**（openGym 没有，需要扩展：把状态键改为按 profile 维度 `gym_state_v1:<profileId>`，并提供本机档案切换器；账号模式下每个账户只允许一个档案）。
- 训练搭子：Easy Pro 的 `easy_v2_partners / partner_invite / partner_accept / partner_set`（可代记）是**朋友间双向授权**，openGym 的 Coach 共享是另一回事，**不得等同**。需要在服务端保留搭子 RPC，并在新客户端实现搭子界面与「代记」写入鉴权（写入目标档案时必须服务端校验授权）。

### 4.7 同步、冲突与跨设备回收站

| Easy Pro 规则 | openGym 现状 | 需要做什么 |
|---|---|---|
| 能无损自动合并的自动处理 | 字段级盖章 + 逐字段最后写入（`lib/sync-merge.js:423-463,832-1017`） | 直接继承 |
| 无法无损解决时保留双方版本交用户处理 | **同一 id 不会保留两份**；只能整份副本另存（`gym_stash` / kept copy） | 新增「真冲突」检测：同一记录同一字段两侧都改且值不同 → 生成冲突记录保存双方版本 + 用户选择界面；冲突不得无限自动重试 |
| 删除/恢复状态跨设备同步 | `S.deleted` 墓碑映射（正值删除、负值恢复，上限 5000） | 继承墓碑模型 |
| 恢复生成新的记录 ID | 原地恢复（墓碑取负） | 恢复时**克隆记录并分配新 uid**，原记录保持删除，避免跨设备复活 |
| 不自动过期、永久删除需用户确认 | 无过期概念；永久删除语义需确认 | 明确「永久删除」入口与二次确认；删除传播不得让已删记录重新出现（墓碑只增不减，`api/sync-stamps.js:601-608`） |

### 4.8 其他保留项

- 统一字体/组件/设计规范：Easy Pro 采用经典 Apple Fitness / Apple Health 方向（浅色、克制阴影、明确边界），**不复刻 openGym 的深色 + 荧光绿**，也不使用 Liquid Glass。openGym 的 `frontend/src/index.css` 需整体替换为 Easy Pro 设计系统（保留必要的布局类名以降低改动面）。
- 训练成功反馈保留；不要积分/排行榜/挑战。
- 营养健康辅助保留轻量（openGym 有 `sister-nutrition` 依赖，Easy Pro 保持简单，不做大营养平台）。
- 数据诊断与备份能力保留（openGym 有 `lib/audit.js`、备份/恢复面板）。

---

## 5. 统一架构（建议方案，待所有者确认后进入阶段四）

### 5.1 客户端
- 底座：openGym frontend（React + Vite + Capacitor），保留 `store/useStore.js`、`lib/sync-merge.js`、`lib/state-json.js`。
- Easy Pro 定制层：导航（3 tab）、设计系统、场馆地图、计划导入增强、人体模型组件、小米测量模型、冲突与回收站扩展、本机多档案。
- 部署：GitHub Pages 静态构建（`VITE_DEMO` 之外的正式模式需要后端；见 5.2）。

### 5.2 服务端（关键决策）
现状两套：Easy Pro 的 Supabase（item 级 `easy_private.account_items` + `expected_seq` 冲突 + `auth.uid()` + 搭子 RPC + 小米 Edge Function）与 openGym 的 Node API（每账号单文档 + rev + 409 + 服务端盖章 + passkey）。

**建议：保留 Supabase 作为唯一后端，在其上实现 openGym 的文档同步契约。**
- 新增 `easy_private.profile_documents(user_id, rev, wid, state jsonb, updated_at)` + RPC `doc_pull` / `doc_push`（`baseRev`/`baseWid` 不匹配返回 409 + 当前文档）。
- 服务端盖章规则用 SQL/Edge Function 复刻 `api/sync-stamps.js`，并保留一个与 `lib/sync-merge.js` 的**对拍测试**（openGym 已有 `lib/sync-stamps-parity.test.js` 的做法可借鉴）。
- 账户继续用 Supabase Auth（手机号/密码），搭子与小米 Edge Function 不动。
- 迁移完成后把 `account_items` 设为只读并保留，用于回滚与核对；**旧客户端（现网页/旧 APK）在切换期仍可读写旧 RPC**，直到新客户端全量铺开后再下线。

**备选（不推荐）**：直接运行 openGym Node API。需要额外服务器与运维、passkey/密码体系重建、Supabase 现有账户与云数据整体搬迁，且与「不新增服务器成本」的现状冲突。

### 5.3 账户与数据隔离
- 账号模式：1 账户 = 1 人 = 1 文档；服务端强制 `auth.uid()`，客户端提交的 owner 一律忽略（沿用 Easy Pro 现有契约）。
- 本机模式：无账户，多档案本地切换；每个档案未来可「认领」为独立账户。

---

## 6. 历史数据迁移方案

### 6.1 迁移对象
| Easy Pro（schema 1） | openGym 目标 | 规则 |
|---|---|---|
| `profiles[]` | 本机档案（`gym_state_v1:<profileId>`） | 保留原 `profileId`，**不改写**（服务端要求 profileId = 账户 UUID 或 `legacy_profile_id`） |
| `sets[]`（每组一行：id/profileId/day/movementId/equipmentId/mode/weight/reps/rir/note/updatedAt） | `workouts[].entries[].sets[]` | 按 (profile, day) 聚合成一次训练；动作按顺序成 entry；**保留原 set id** 以便核对 |
| 计重语义 `mode`（total/plates/dumbbell/assisted/bar/body） | openGym 的**总重量**语义 + `dbLoad`/assisted/bodyweight | **必须显式换算并可逆**：plates → 杠铃重量 + 2×每边；dumbbell → 每只×2 或写入 `dbLoad`；assisted → 助力重量；body → 自重。迁移报告必须逐条列出换算结果，任何无法确定的记录标记为待人工确认，**不得猜测** |
| `movements[]` | 目录动作 id 或 `customEx[]` | 建立 Easy Pro 动作名 → openGym 动作 id 的映射表；无法映射的进 `customEx` 并保留原名 |
| `plans[]` | `routines[]` + `week{}` | 保留计划版本语义；历史计划版本另存，不覆盖当前计划 |
| `bodyStats[]` | `bodyweight[]` + `measurements[]` + 小米扩展字段 | 未知值保持 null/缺省，**零只在明确已知时写入** |
| `sports[]`/`activities[]` | `workouts[]`（cardio/其他运动） | 保留日期与归属 |
| 场馆与器械（`venue:<venue>:<equipment>`、`easy-pro-convenience-v1`） | `equipProfiles[]` + `gymMaps` | 器械 id 保持稳定身份；地图坐标需人工/工具补齐 |
| 回收站/墓碑 | `S.deleted` | 墓碑原样保留，不合并、不删除 |
| 待同步队列 `gym-map-sync-queue-v1` | openGym 的 dirty/pending 标记 | **不得重放队列、不得导入云端序号**；只作为核对证据 |

### 6.2 迁移工具与演练
1. 独立命令行工具（Node），输入：Easy Pro 备份 JSON / localStorage 导出 / Supabase 导出；输出：openGym 状态文档 + 迁移报告。
2. 报告必须包含：记录数量、字段映射、日期范围、**校验值**（条数、id 集合哈希、重量/次数合计）、未映射项清单、语义换算清单。
3. 先在**生产数据副本**上演练（只读导出 → 转换 → 校验 → 回滚验证），不触碰生产写入。
4. 双写/回滚：迁移后保留原 Easy Pro 数据与旧表只读访问；新客户端出现异常时可切回旧版本，**代码回滚不回滚数据**。

---

## 7. Android 覆盖升级方案（必须真机验证）

| 项 | 旧壳（Easy Pro） | 新壳（必须改成） |
|---|---|---|
| 包名 | `io.github.h1509426121pixel.easypro`（`config.xml:2`） | Capacitor `appId` 与 `applicationId` 改为同一包名 |
| 版本 | versionCode 30103 / 3.1.3 | versionCode **必须 > 30103** |
| 签名 | 原正式密钥（GitHub 环境 `android-signing` secrets，仓库内无 keystore） | 使用**同一把原密钥**，否则无法覆盖安装 |
| 页面来源 | `https://h1509426121-pixel.github.io/gym-map/`（`config.xml:5`） | `server.hostname = h1509426121-pixel.github.io` + `androidScheme = https`，使 origin 与旧壳一致 |
| 旧 Service Worker | 旧应用在该 origin 注册过 `dist/sw.js` | 首次启动必须 **unregister 全部 SW + 清空 CacheStorage** 后再加载新壳，否则会命中旧缓存 |
| 本地数据 | WebView localStorage（origin `https://h1509426121-pixel.github.io`） | 同 origin ⇒ 直接可见；迁移在页面内完成 |
| 兜底 | 旧壳有 `shouldInterceptRequest` 离线兜底 | 新壳需提供等价的离线兜底（Capacitor 本地资源） |
| 验证 | — | **OPPO 真机**：旧 APK → 新 APK 覆盖安装、数据可见、迁移后条数一致、离线可用；模拟器不算 |

风险与备选：若 origin 方案在真机上不可行，退回「隐藏 WebView 加载旧 origin 读取 localStorage → 传给新壳」的原生迁移（需一次性、只读、校验后写入）。

---

## 8. 旧代码淘汰清单（需逐项证明无引用后才删除）

以下为**计划**淘汰项，删除前必须给出引用搜索证据（`grep`/构建/测试）：

| 旧实现 | 替代 | 证明方式 |
|---|---|---|
| 旧三页导航与双导航残留 | 新 3 tab | 构建产物中不存在旧 tab id；视觉回归 |
| 旧人体模型 `src/recovery-map-data.js` + `recovery-ui.js` + 旧恢复引擎 | `body-paths.js` + `EasyBodyMap` + `lib/recovery.js` | 16 个肌群 id 全部映射；恢复三态回归 |
| 旧场馆地图 `src/map.js` + `floorplan.svg` + `equipment.json` | `gymMaps` + 场馆 JSON 导入 | 器械 id 稳定、记录关联不丢 |
| 旧计划编辑与计划数据结构 | `routines/week/rotation` | 历史训练记录条数与 id 不变 |
| 旧记录核心 `record-core.js`（schema 1 写入规则） | openGym 记录模型 + 迁移工具 | 迁移报告校验值一致 |
| 旧设置页与重复入口 | 新设置二级页 | 入口清单对比，无重复 |
| 旧 Service Worker `dist/sw.js`（手写版本化缓存） | openGym 的构建戳 SW（`scripts/sw-stamp.mjs`） | 跨版本升级与回滚回归 |
| 旧发布脚本 `ops/release_pr.py` / `pages_release.py` | 新仓库自有发布流程 | 不触碰旧仓库 main/gh-pages |

---

## 9. 阶段二至五执行计划

**阶段二（进行中）**：独立分支 `rebuild/opengym-base` 建立；完成 `npm ci` / `npm run build` / `VITE_DEMO=1` 构建与启动验证；跑通前端测试套件与 API 测试；记录上游版本与排除项（`UPSTREAM.md`）。

**阶段三**：三导航与页面重组、设计系统替换、训练动线、场馆地图、计划导入增强、人体模型组件与三轮截图迭代、小米测量模型、搭子界面。

**阶段四**：迁移工具（本地 + Supabase）、账户隔离、同步契约落到 Supabase、冲突双方版本与回收站新 ID、离线队列保护。

**阶段五**：桌面/移动端回归、**OPPO 真机**、旧 APK 覆盖升级、迁移演练与校验、账户隔离与同步冲突实测。

每阶段产出：实际提交、完成事项、测试结果、剩余问题。

---

## 10. 风险、阻塞与需要所有者决策

1. **AGPL 接受度**（阻塞级）：新 Easy Pro 将整体 AGPL。若不接受，必须放弃「以 openGym 为底座」，改为只借鉴设计并自行实现（成本高一个量级）。
2. **服务端统一架构**（阻塞级）：建议「Supabase 上实现 openGym 文档同步契约」。需要所有者确认后再动生产；在此之前只做本地与分支内工作。
3. **动作媒体**：Easy Pro 将没有动作图片/动画。若产品必须有，需要向 gymvisual.com 单独采购授权（预算与法务问题）。
4. **origin 迁移**：Android 覆盖升级依赖「同 origin + 清理旧 SW」，必须真机验证；这是不可回退的数据安全点。
5. **计重语义换算**：plates/dumbbell/assisted → 总重量 的换算必须逐条可核对，任何不确定记录不得自动写入。
6. **本机多档案**：openGym 单文档模型需要扩展为按档案分键，改动面涉及 store 持久化、镜像文件与同步入口。
7. **冲突语义**：openGym 自动字段合并与 Easy Pro「保留双方版本」冲突，需要新增真冲突检测与界面。
8. **未完成**：openGym 前端全量测试（957 个测试文件）在本机 3 GB 内存下会被系统杀掉，已改为按目录分批、`--maxWorkers=1` 运行；全量结果待补。

---

## 11. 阶段执行记录（真实提交与验证）

### 阶段一：源码审计与方案 — 完成
- 交付：本文件 + `UPSTREAM.md` + `AGENTS.md`。
- 证据：openGym `97f0c919`（v1.4.6）与原 Easy Pro main `444c689`（3.13.0）实际源码；原项目基线为 212 单测 + 18 Python 测试 + 完整浏览器回归全部通过，线上字节与 main 一致。

### 阶段二：独立底座 — 完成
- 分支：`rebuild/opengym-base`（已推送，未合并、未发布）。
- 提交：`3f28c2f` 导入 openGym v1.4.6 底座（9,688 个文件，按 `UPSTREAM.md` 排除授权媒体与上游 CI）。
- 验证（在本分支工作树内）：
  - `npm ci` 成功（257 个包）。
  - `npm run build` 成功（约 9 秒）。
  - `VITE_DEMO=1 vite build` 成功，浏览器可启动，localStorage 出现 `gym_state_v1` 等键，无失败请求。
  - `vitest`：`src/lib/{sync-merge,plan-share,recovery-view,body-geometry}.test.js` 147 个用例通过。
  - `api/`：`npm ci --omit=optional` + `npm test` → **1132 个用例，1125 通过，0 失败，7 跳过**（退出码 0）。
    - 其中 4 个跳过是本分支有意为之：`web/`、`kubernetes/`、`helm/`、`website/` 不属于 Easy Pro 重建范围（见 `UPSTREAM.md`），对应检查改为「目录不存在则自动跳过」，测试代码保留，恢复部署即可恢复检查。
- 未完成：957 个前端测试文件的全量回归（3 GB 内存下整跑会被系统终止，改为按目录分批 + `--maxWorkers=1`）。

### 阶段三：第一刀 — 已提交
- 新增：`lib/easy-muscles.js`（16 个肌群映射 + 折叠 + 三态）、`components/EasyBodyMap.jsx`、`views/Recovery.jsx`、`components/EasyTabBar.jsx`、`easy.css`、`lib/easy-muscles.test.js`。
- 修改：`App.jsx`（新增 `/recovery` 路由、用 `EasyTabBar` 取代上游五 tab）、`main.jsx`（引入设计系统样式）、`frontend/package.json`（禁止打包授权媒体）。
- 更新上游测试到新契约（不删覆盖）：`App.no-tabs.test.js`、`App.workout-tabbar.test.jsx`、`App.scroll-top.test.jsx`。
- 真实页面验证（Playwright，Chromium，390×844 与 1280×900，截图见 `docs/rebuild-evidence/`）：
  - 标题「恢复」、摘要「5 个需要休息 · 2 个恢复中」（演示数据）。
  - 正反两面同时渲染（正面 viewBox `0 95 727 1280`、背面 `718 95 727 1280`），22 个肌群分组、16 个 Easy Pro 肌群 id 全部出现。
  - 状态分布：ready 12 / rest 7 / recovering 2 / unknown 1。
  - 点击已绘制区域选中胸大肌；键盘 Enter 选中背面斜方肌；三个 tab 可切换 `/recovery` `/home` `/stats`。
  - 无控制台错误、无失败请求。
- 测试：`src/lib/easy-muscles.test.js`（9）+ `App.*` 相关 13 个用例全部通过。
- 已知缺口（下一刀处理）：默认主题仍是 openGym 的深色 + lime；训练/数据两个入口暂时直接指向 openGym 的 Home/Stats，尚未做二级页与去重；场馆地图、计划导入增强、小米测量模型、搭子界面、冲突与回收站扩展均未开始。

### 阶段三：第二刀 — 训练与数据两个一级页面（已提交）
- 新增：`views/EasyTraining.jsx`（今日训练 / 开始训练 / 今日训练内容 / 计划与动作；无计划时可载入入门计划）、`views/EasyData.jsx`（训练概览 / 近期进步 / 身体数据 / 训练历史）、`lib/easy-summary.js`（纯函数 + 14 个用例）、`lib/easy-defaults.js`。
- 导航：底栏三入口指向 `/recovery`、`/training`、`/data`，图标换成单色线性图标；默认落点由上游 `/home` 改为 `/recovery`；训练结束、最小化、放弃后回到 `/training`；`lib/easy-pager.js` 的站点表同步。
- 策略接线（此前只有纯函数）：`main.jsx` 应用 `lib/easy-policy.js`——激励、季节、教练、集成、社区模块在所有档案中关闭，`/admin`、`/trainer`、`/assistants`、`/connect` 不再提供；不再提供导览（“想要多少功能”“1 分钟导览”）与上游“新功能”卡片；首次训练不再询问布局（固定整页列表）；新副本默认简体中文、浅色与 Easy Pro 蓝；登录页品牌改为 Easy Pro 并注明基于 openGym（AGPL-3.0）。
- 许可：本构建不携带动作图片/动画，内置动作图不再请求（`components/Media.jsx` + `Media.easy.test.jsx`），用户自己的动作媒体不受影响。
- 真实浏览器（390×844）走通核心流程并留证：`docs/rebuild-evidence/easy-{login,training,workout,data}-390.png`。
  流程：不用账号继续 → 训练 → 载入入门计划 → 选择计划或动作 → 开始 → 记录 60 kg × 8 → 结束并保存 → 训练页显示已完成 → 数据页显示 1 次训练、480 kg 与该动作最佳组（估算 1RM 76 kg）。
- 测试：`easy-summary` 14、`Media` 28 + `Media.easy` 4、`accent.migration` 20、`App.*`/`Home` 21、`sheets` 48 全部通过；`npm run build` 通过。
- 已知缺口（下一刀）：训练、计划、动作库、历史、身体数据等二级页仍是上游界面；场馆地图、计划导入增强、小米测量模型、搭子、冲突双方版本与回收站新 ID 仍未开始；本机模式仍是 openGym 访客模式；账户与同步仍走上游 Node API（未接 Supabase）。

### 阶段三：第三刀 — 场馆器械地图（已提交）
- 新增：`lib/easy-gymmap.js`（解析 / 校验 / 清洗 / 增删改 / 检索 / 导出，纯函数，23 个用例）、`lib/easy-gymmap-venue.js`（内置原有二楼健身房：49 台器械 + 平面图 SVG + 逐条核对过的动作关联）、`lib/easy-gymmap-venue.test.js`（5 个用例）、`views/EasyGymMap.jsx`、`components/GymMapSheets.jsx`。
- 状态：`S.gymMaps`（DEF 新增）按场馆整份同步（`lib/sync-merge.js` 的 STAMPED_MAPS 增加 `gymMaps`）；器械 id 原样保留，不重新编号；当前场馆是本机视图偏好（localStorage），不进入同步文档。
- 功能：场馆切换 / 新建 / 改名 / 删除；搜索（名称、编号、区域、关联动作名）与分类；可纵向滚动的平面图 + 热区（按当前缩放保证最小 44px 触控）；缩放；器械详情（关联动作、开始训练、看该动作记录、标记不可用 → 替代动作、编辑 / 关联 / 删除）；编辑模式（拖动改位置、添加器械、更换 SVG / 图片底图）；JSON 导入（新格式与旧版 `equipment.json`，带预览、丢弃清单与未映射清单）与导出 / 分享。
- 训练主流程接入：训练页「器械地图」入口；「今日训练内容」每个动作的「器械」入口（只显示能做该动作的器械）；器械详情里直接开始训练（走上游同一套训练状态，不新建第二套）。
- 许可与安全：底图 SVG 经 `sanitizeSvg` 清洗（去掉脚本、事件属性、外部引用与 SMIL）后才进入状态与 DOM；图片只接受 `data:image/*` base64 且不超过 600 KB；不引入任何 `catalogue/media` 素材。
- 真实浏览器（390×844）验收 20 项全部通过，截图 `docs/rebuild-evidence/easy-gymmap-*.png`：空状态 → 载入原有场馆 → 49 个热区与底图 → 搜索过滤 → 器械详情 → 标记不可用后出现替代动作 → 添加器械（50）→ 导出含 50 台器械的 JSON → 再导入成第二个场馆 → 刷新后仍在 → 从今日训练定位器械（2 台）→ 从器械开始训练进入训练页 → 放弃后回到训练页；全程无控制台错误。
- 测试：`easy-gymmap` 23、`easy-gymmap-venue` 5、`sync-merge` 86、store 全部（63 个文件 544 个用例）、既有 App / Easy 51 个用例通过；`npm run build` 通过。
- 已知缺口（下一刀）：计划导入的完整预览与「替换」分支；小米测量模型与来源标记；冲突双方版本与回收站新 ID；账户与同步仍在上游 Node API；计划、动作库、历史、身体数据、设置等二三级页面仍是上游界面；底图会进入同步文档，超过 600 KB 的底图需要先压缩后再导入。

### 阶段三：第四刀 — 训练计划导入：完整预览 + 新增 / 替换（已提交）
- 新增：`lib/easy-plan-import.js`（处方文本、完整预览、`replacePlan`、`restorePlanBackup`、快照列表，纯函数，11 个用例）。
- `lib/plan-share.js`：`parsePlan` 现在同时返回 `droppedList`（点名没能识别的动作，而不只是一个数字），并导出 `convertedBundle` / `cleanCustom` 供替换分支复用；既有 42 个用例全部通过，行为未变。
- 状态：`S.planBackups`（DEF 新增，STAMPED_MAPS 增加 `planBackups`）保存替换前的整份计划快照（只留最近 5 份，不含训练记录）。
- 导入弹层（`sheets.jsx` PlanImport）：逐计划、逐动作的完整预览（名称、星期、组数 × 次数 / 时长 / 距离、重量、休息、是否带进阶规则、备注），点名未识别的动作；两种真实操作 ——「新增到我的计划」（上游 `mergePlan`，不动现有计划）与「替换现有计划」（二次确认 → `replacePlan` → 提示里可撤销）。
- 替换的规则：同名计划沿用原 id（按计划统计的进阶历史不断）；每周安排以文件为准；指向已不存在计划的某日临时指定、轮换、周期计划一律清理；浮动周队列清空；**从不写 `S.workouts`**。
- 真实浏览器（390×844）验收 17 项全部通过，截图 `docs/rebuild-evidence/easy-plan-import-*.png`：预览列出两个计划与逐动作处方、点名未识别动作、提供两种操作 → 替换二次确认 → 计划换成文件里的两个、同名计划 id 不变、每周安排来自文件、35 条训练记录一条没动、留有快照 → 提示里撤销 → 原计划整体回来、快照清空；全程无控制台错误。
- 测试：`easy-plan-import` 11、`plan-share` 42、`sync-merge` 86、`sheets` 4 通过；`npm run build` 通过。
- 已知缺口（下一刀）：小米测量模型与来源标记；冲突双方版本与回收站新 ID；账户与同步仍在上游 Node API；计划、动作库、历史、身体数据、设置等页面仍是上游界面。

### 阶段三：第五刀 — 数据页补齐真实可用的分析（已提交）
- 新增：`lib/easy-analytics.js`（年度活动、力量趋势、个人最佳、肌群训练量与长期未训练肌群；全部复用上游 `onerm.js` / `muscles.js` / `history.js` 的纯函数，不另造算法；12 个用例）。
- 数据页（`views/EasyData.jsx`）从「四个数字 + 入口」变成可以直接看的分析：年度活动（上游 `Heatmap` 组件，点某天打开当天记录）、力量趋势（最近练得最多的动作的估算 1RM 走势与变化）、个人最佳（每个动作的历史最佳与来源组，标出近 30 天新纪录）、肌群训练量（近 30 天已完成正式组，按 16 个肌群折叠，并点名「上个周期练过、这个周期没练」的肌群）。点任意一行打开该动作的历史。
- 口径写进页面：容量与肌群训练量只算已完成的正式组；估算 1RM 只在相同动作、相同计重方式之间比较；没有可比对象时不给「进步 / 回落」的结论。
- 真实浏览器（390×844）验收 10 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-data-*.png`：热力图 376 格、年度活动给出次数与连续天数、3 个动作的力量趋势带折线、5 个动作的个人最佳、15 个肌群的训练量条、点趋势打开动作历史、点训练日打开当天记录。
- 测试：`easy-analytics` 12 通过；`npm run build` 通过。
- 已知缺口（下一刀）：小米测量模型与来源标记；冲突双方版本与回收站新 ID；账户与同步仍在上游 Node API；计划、动作库、历史、身体数据、设置等页面仍是上游界面。

### 阶段三：第六刀 — 历史数据迁移（安全子集）与演练（已提交）
- 新增：`lib/easy-migrate.js`（纯函数，16 个用例）、`scripts/migrate/migrate.mjs`（命令行：备份 → 状态片段 + 报告）、`scripts/migrate/rehearse.mjs`（合成备份演练 + 不变量核对）。
- 只迁**没有歧义**的部分，且从不猜测：
  - 训练组按（档案, 日期）聚合成训练，动作按出现顺序成条目，**保留原 set id**（写在 `sid` 上）；热身组、RIR、备注原样带过去。
  - 计重语义显式换算并逐条记录：total / bar 原样；dumbbell（每只）写成 openGym 的 `dbLoad: 'each'`；body 写成自重动作（仅当映射到的动作本身是自重）；assisted 仅当映射到的动作本身是助力类；plates（每侧）**必须给出杠铃重量**才换算成总重量（`20 + 2 × 25 = 70`），否则不写。
  - 计时动作、单侧记录、未知计重方式、没能映射到动作库的动作（自定义动作、器械动作）一律进 `report.pending`，原记录留在报告里，不写进新状态、不丢弃。
  - 体重（`bodyStats.weight`）→ 体重记录；体脂 / 骨骼肌 / 围度、计划、其它运动、活动、更正备份、待同步队列本刀不迁，报告里给出条数。
- 报告带校验值（已迁移与未迁移各自的 set id 哈希、Σ 重量×次数），`complete` 恒为 false —— 本工具不声称迁移已完成。
- 映射补全：旧版 41 个预置动作里此前未映射的 3 个自重动作补上（平板支撑 → `0463`、死虫式 → `0276`、鸟狗式 → `1241`），「核心训练」太笼统仍不映射；`lib/easy-gymmap-venue.js` 重新生成，5 个用例通过。
- 演练（合成备份，56 组）：已迁移 32 组 / 12 次训练，未迁移 24 组（计时 8、单侧 8、未映射 8），换算 16 条；不变量全部成立（已迁移 + 未迁移 = 源数据、id 不重不漏、校验值与实际写出一致、备份原样未动）。
- 真实浏览器（390×844）5 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-migrate-*.png`：把迁移结果写进本机状态后，数据页显示 2 次训练、历史列出两天、个人最佳来自迁移记录、训练详情保留 `60×8 (RIR 2)`、`12 each × 12` 与 `70×5`。
- 已知缺口（下一刀）：身体指标与计划的迁移、计时 / 单侧记录的迁移规则（需要人工确认后再写）、旧 APK 覆盖升级与真机验证；小米测量模型与来源标记；冲突双方版本与回收站新 ID；账户与同步仍在上游 Node API。

#### 下一刀（小米健康）已经查清的底座事实
- 体重：openGym 的体重记录原生支持来源标记（`addWeighIn` 的 `src` / `sid` / `t`，`mergeDay` 里手填的体重优先于设备读数），小米体重可以无损落库。
- 身体成分与围度：`lib/measurements.js` 的 `normalizeMeasurementEntry` **只保留已知字段**（内置字段 + `note` + `other`），条目上挂的 `src` / `device` 会被丢掉 —— 所以「来源 / 设备型号 / 同步状态」不能骑在测量条目上，需要单独的盖章映射（STAMPED_MAPS）。
- 小米专有字段（骨骼肌量、肌肉量、肌肉率、脂肪量、内脏脂肪、身体评分、睡眠评分）用 openGym 的**自定义测量**（`customMeasurements` + 条目 `other`）承载，原生参与同步；`lean`（去脂体重）不得换算成骨骼肌量。腰臀比原本也在这里，第七刀查明 openGym 把无单位测量四舍五入到一位小数，改成原样留在每天的来源标记里。
- 真正的数据通路仍是原 Easy Pro 的 Supabase Edge Function（`supabase/functions/xiaomi-health-sync/`）与 `health_read` RPC：第四代仓库里没有它们，客户端适配与隔离验证可以先做完，真实设备同步属于外部条件。

#### 第七刀：小米健康（页面、真实读取通路与验收）— 已提交
- 页面：`views/EasyXiaomi.jsx`（数据下的二级页 `/xiaomi`，底栏「数据」保持高亮；数据页「身体数据」卡片新增入口）。三张卡片：连接（状态、立即同步、导入 JSON、连接设置折叠区）、设备（列表、移除 / 放回列表）、最近读数（按天：日期、来源徽标、数值、出处；默认 10 天，可展开全部）。没有读到数据就显示「未连接」，不放假数据。
- 读取通路：`lib/easy-xiaomi-client.js`（8 个用例）——只读 RPC `health_read` 的请求拼装（东八区日历范围，90 天 / 200 条；旧接口拒绝宽窗口时自动收窄到 30 天 / 60 条）、返回与错误翻译（口令过短、授权失效、参数无效、HTTP、网络）、`health_read` JSON 文件解析；地址 / publishable key / 健康口令只写 localStorage，**不进同步文档**（浏览器已核对）。
- 数据模型的补正（`lib/easy-xiaomi.js` 现 22 个用例）：
  - 认服务端真实形状：`body_measurements` / `daily_summaries`（短名 `body` / `daily` 也认，数组包裹也认）——此前只认短名，真实返回会被读成空。
  - 体重按**档案单位**写入（设备报公斤），并改走上游 `addWeighIn`，不再手写 `ins`。
  - **已被用户删除的读数不复活**：整天删除（`S.deleted.bodyweight`）或单条删除（`gone`）晚于测量时刻时跳过，并在结果里说明。
  - 手环日摘要的来源单独盖章（新增 `S.xiaomiDaily`，进 STAMPED_MAPS），只有手环数据的一天也会列出来并标「仅手环」。
  - 同一天多条读数从早到晚写，来源标记停在最新一条；「上次同步」只往前走，导入更早的导出文件不会把它往回拨。
  - 「移除设备」只是本机列表：设备快照留在 `S.xiaomiUnbound`，可放回；之后的同步不会把它带回来；历史读数与来源标记一律保留。**服务端的绑定没有变**，页面如实说明。
  - 腰臀比不做成自定义测量（openGym 把无单位测量四舍五入到一位小数，0.84 会变成 0.8），原样留在每天的来源标记里，页面按两位小数显示。
- 真实浏览器（390×844）验收 27 项全部通过，无控制台错误、无脚本报错，截图 `docs/rebuild-evidence/easy-xiaomi-*.png`：未连接时如实显示「未连接」且同步不可用 → 填入假口令向**真实端点**发一次请求，被拒后如实显示「读取失败：健康授权已失效……」→ 导入一份 `health_read` JSON（体脂秤 + 手环、4 天）→ 设备 2 台；读数按天带数值 / 来源 / 原始记录 id / 时间精度；腰臀比 0.84；只有手环的一天标「仅手环」；没有把去脂体重换算成骨骼肌量 → 数据页入口显示「2 台设备 · 最近 X月X日」→ 再次打开页面（距上次超过 6 小时）自动读一次（端点用本地替身）→ 移除设备后历史一条没少、再次导入不重复、移除的设备不被带回、放回列表后回来 → 刷新后仍在。
- 外部条件（未完成，不得声称已接入）：真实设备同步需要所有者的健康口令与已开通的服务端读取；`health_read` 是只读接口，设备绑定 / 解绑在服务端；`easy_v2_health_read`（账户口径）随第四代的 Supabase 账户体系一起接。
- 测试：`easy-xiaomi` 22、`easy-xiaomi-client` 8、`sync-merge` 86、store 60 个文件 430 个用例、App 6 个文件 17 个用例全部通过；`npm run build` 通过。
- 已知缺口（下一刀）：冲突双方版本与回收站恢复生成新 ID；迁移剩余部分（身体指标、计划、计时 / 单侧规则）；Supabase 账户与同步；计划 / 动作库 / 历史 / 身体数据 / 设置页统一。

#### 小米健康口令清理（本次）
- 删除 `views/EasyXiaomi.jsx` 的口令输入框、连接设置（地址 / key / 口令）、「立即同步」与自动同步；`lib/easy-xiaomi-client.js` 只保留 `parseHealthFile`，不再有 `MIN_PASSWORD`、`p_health_password` 与本机连接存储。
- 原因：小米官方没有「健康口令」，那只是旧 Easy Pro 自加的一层访问口令；服务端 `health_read` 已退役，账户读取走 `easy_v2_health_read`（随第四代 Supabase 账户体系接入）。
- 来源口径补上真实采集端写入的 `mi_fitness_cloud`（此前只认 `xiaomi_scale` / `xiaomi_band`，真实数据会被整条丢弃）。
- 页面如实说明「账户读取尚未接入本分支」，不放假数据、不发任何网络请求。

### 阶段三：第八刀 — 冲突双方版本与回收站（已提交）
- 新增：`lib/easy-recover.js`（10 个用例）、`views/EasyRecover.jsx`（数据 →「回收站与冲突版本」，`/recover`）。
- 回收站（`S.trash`）：一次改动从训练 / 计划里拿掉的记录原样留一份（`stampTrash`，store 的 update 每次都跑；合并、导入备份、登录时对方副本里没有的记录同样进回收站），跨设备按 `of:key` 盖章合并，最多留最近 50 条。删除确认的文案改为「移入回收站，可以随时恢复」。
- 冲突版本（`S.conflicts`）：两台设备把同一条训练 / 计划的**同一个字段**改成不同值时，合并只能留一个（`mergeEntry`）；被换下来的版本原样记在这里，而不是悄悄丢掉。条目 id 只由那个版本自己决定（原记录 id、编辑时间、内容哈希），所以两台设备合出同一条、再合一次也不会多出第二条；处理过的条目留一个带时间戳的空壳，不会被旧副本带回来。
- 恢复一律**生成新的记录 id**（原来的 id 上挂着删除记录，用旧 id 放回去会被同步再次删掉）；放弃 / 彻底删除只留空壳。
- 合并规则不受影响：`conflicts` / `trash` 按条目盖章合并，不走「较新副本的设置」那一套；合并代数（交换、幂等、三份副本殊途同归）在 `sync-merge.property.test.js` 下仍然成立。
- 顺带修掉两处早先留下的问题：`api/sync-stamps.js` 的 `STAMPED_MAPS` / `OWN_MERGE` 没跟上客户端（场馆地图、计划快照、小米健康几张图），`ex-unit` / `gym-split` 的对账用例从第三刀起一直在失败；底栏 `.ep-tabbar` 直接读 `env(safe-area-inset-bottom)`，违反「只有 index.css 读 env()、其余用 `--sab`」的约定（Android 15 上底栏会压在导航栏下面）。
- 真实浏览器（390×844）验收 17 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-recover-*.png`：数据页入口初始「暂无」→ 从界面删掉一条训练 → 历史少一条、入口显示「1 条待处理」→ 回收站里看得到 → 恢复后历史多一条（新 id）、回收站清空 → 冲突版本列出一条并写明「另一台设备上的版本」→ 恢复后多一条新记录、原记录还在、条目变成空壳 → 彻底删除后全部清空 → 刷新后仍是空的。
- 测试：`easy-recover` 10、`sync-merge` 94、`sync-merge.property` 7、`sync-stamps-parity` 9、`ex-unit` 28、`gym-split` 10、`machine-stack` 16、`android-system-bars` 5、store 60 个文件 430 个用例、App 17 个用例通过；`src/lib` + `src/store` 全量 583 个文件 7747 个用例通过，剩下 5 个文件 3 个用例失败都是环境原因（`web/`、`.github/workflows/ios.yml` 不在这个工作树里；素材包用例在 Windows 上路径分隔符不同）。`npm run build` 通过。
- 已知缺口（下一刀）：迁移剩余部分（身体指标、计划、计时 / 单侧规则）；Supabase 账户与同步；计划 / 动作库 / 历史 / 身体数据 / 设置页统一；自定义动作、器械档案、场馆卡与体测 / 体重同一天的冲突仍按「后写的赢」，没有双方版本。

### 阶段三：第九刀 — 迁移剩余部分：计时 / 单侧、身体指标与个性化计划（已提交）
- `lib/easy-migrate.js`（现 21 个用例，`MIGRATION_VERSION` 升为 2）补齐此前「不迁」的四类内容，仍然只做没有歧义的转换：
  - 计时动作（`movement.timed` 或 `preset:plank`）：旧版 `reps` 是**秒数** → openGym 的 `{ sec, w }` 行 + 条目 `mode: 'time'`；Σ(重量×次数) 对计时行按 0 计。
  - 单侧动作（`set.perSide` / `movement.perSide`）：旧版 `reps` 是**每侧次数** → 一条 `sides: { L, R }` 行（两侧各记各的，标量 `r` 是两侧之和、`w` 取较重一侧，由 `lib/workout-model.js` 的 `syncSideAggregate` 算），条目 `side: true`；「既计时又单侧」在 openGym 里是另一种排法，不迁，进 `pending`（`timed-per-side`）。
  - 身体指标：体脂 / 胸围 / 腰围 / 臀围 → 测量记录的内置字段；骨骼肌量不在内置字段里，写成自定义测量 `xm-skeletal-muscle`（kg，与小米健康读到的同一个量共用同一个字段，不另起字段）。读不了的读数（超出范围、长度为 0）不写，逐行进 `metricPending`。
  - 个性化计划日（`customDaysOf` 与旧版 `customDaysFor` 同序：先整周 `days`，再让 `planDay` 覆盖同一天）→ `routines` + `week`（周一=1 … 周六=6、周日=0）。组数取 `targetSets` 或目标文本开头的「N 组」；次数 / 秒数读「N 组」之后的部分（可带范围，单侧按两侧合计写 `reps`）；备选动作 `altId` → `subs`；自由日、模板默认日与计划版本历史不迁（只计数）；映射不到动作、读不出组数或目标、单侧写法有歧义（动作本身是单侧但目标文本没写「每侧」）的条目进 `planPending`。
- `scripts/migrate/rehearse.mjs` 的合成备份补上计时 / 单侧 / 身体指标 / 计划日（含自由日、整周旧项、版本历史、读不出的目标与有歧义的单侧写法），不变量增加：写出的 id 都在源数据里、测量日期都在源数据里、计划动作都在动作库里、`week` 的键是 `getDay()` 索引且指向存在的计划；演练把合成备份也写进输出目录，可直接喂给 `migrate.mjs`。
- 验证：vitest `easy-migrate` 21 个用例通过；演练（合成备份 56 组）：已迁移 48 组 / 12 次训练、未迁移 8 组（未映射动作），身体指标 12 天 / 37 个读数、读不了 1 行，计划 3 个个性化日（自由日 1）→ 2 个计划 / 4 个动作、未迁 3 个动作（`unmapped-move`、`sets`、`per-side-ambiguous`），换算 24 条，不变量全部成立；`migrate.mjs` 对同一份备份跑通（`complete=false`）。
- 已知缺口（下一刀）：迁移结果写进本机状态的浏览器验收随集成主线一并做；旧 APK 覆盖升级与真机验证；Supabase 账户与同步；计划 / 动作库 / 历史 / 身体数据 / 设置页统一。

### 集成：并行刀（第二轮分支 dev/gen4-round2-20261213）并入本主线
- 两个 PR 不能直接合并的原因：PR #146 的基线是 `rebuild/opengym-base`（第四代底座），不是 `main` —— 合并到 main 等于用第四代替换稳定的第三代主线，按所有者要求暂不发生；PR #165 的首个提交 `eb1dc29` 与本主线的第八刀**重复实现了跨设备回收站**（同一批文件：`App.jsx`、`sync-merge.js`、`api/sync-stamps.js`、`useStore.js`、`sheets.jsx`、`EasyData.jsx`、`locales/zh.js`），所以 GitHub 判定 CONFLICTING。
- 处理：`dev/gen4-round1-20261213` 是唯一集成主线。`cb5ef68`（并行刀 B）与 `de6feff`（训练页去掉重复入口）原样摘入本主线；`eb1dc29` 不整体并入 —— 回收站以第八刀为准（`lib/easy-recover.js`：回收站 + 冲突双方版本，`/recover` 一页；彻底删除已带二次确认），只把它独有的两处修正带过来：
  - 逐条合并表被整体覆盖的缺陷：本主线的 `gymMaps` / `planBackups` / 小米四张图进了 `STAMPED_MAPS` 却没进 `OWN_MERGE`，改动时会被盖上 `edited.<字段>`，合并时整张表听最后改动的那一份，另一台设备改的场馆、计划快照或小米读数会丢。客户端与服务端都改为**从 `STAMPED_MAPS` 推导**，不再靠手抄。
  - 演示构建的默认外观：`resetDemo` 原来用 `clone(DEF)` 建档，显示底座的深色 + 绿色；改为 `freshState()`，与任何新副本一致（浅色、Easy Pro 蓝、整页训练列表）。

### 阶段三：并行刀 B — 关掉上游首页入口、补上设置入口、修正返回键根页面（已提交）
- **上游首页不再是产品的一部分**：`/home` 原来可由设置页的返回按钮直接到达，页面上是底座的品牌（openGym）、每周次数目标（「本周还剩 1/3 次」）、签到 —— 都不属于 Easy Pro。现在 `/home` 重定向到 `/training`，`views/Home.jsx` 不再进入构建。
- **设置入口**：三个一级页头栏右上角各有一个齿轮（`components/EasySettingsLink.jsx`），设置仍是独立全屏页；设置根页的返回按钮从「首页」改为「返回」，有历史就回到来处，没有就回到恢复。
- **返回键根页面**：`lib/back.js` 的 `atRoot` 从上游的 home/plan/stats/library 改成 Easy Pro 的 恢复 / 训练 / 数据 —— 否则安卓壳在三个一级页按返回会回放历史而不是提示退出。`lib/back.test.js` 同步到新契约。
- **训练页的重复入口**：「今日训练」里每条待完成的训练已经各有一个「开始训练」，下面「开始训练」卡片里的「开始今日训练」是同一个入口（`nextSessionIds` 就是今天第一条待完成的训练），已去掉，只留「选择计划或动作」「自由训练」两种别的开始方式。
- 真实浏览器（390×844）10 项全部通过，无控制台错误：直链 `/home` 落到训练、上游首页的品牌与每周目标消失、三个一级页都有设置入口、齿轮进设置、返回回到来处、无历史时回到恢复。
- 测试：`back` + `App` + `lib/easy-*` + `views/Recovery` 合计 18 个文件 176 个用例通过；`VITE_DEMO=1 vite build` 通过。
- 已知缺口：`views/settings-pages.test.jsx` 在十二月会失败（上游主题页的「雪球」「圣诞日历」两行不在搜索里）—— 该页在 Easy Pro 里已因策略隐藏，与本刀无关，未改。

### 集成修正：合并缺陷、演示外观、旧 Safari 兜底、语言包与全量回归（已提交）
- 逐条合并表不再被整体覆盖：`gymMaps` / `planBackups` / 小米四张图进了 `STAMPED_MAPS` 却没进 `OWN_MERGE`，改动时会被盖上 `edited.<字段>`，合并时整张表听最后改动的那一份 —— 另一台设备改的场馆、计划快照或小米读数会丢。客户端与服务端（`api/sync-stamps.js`）都改为从 `STAMPED_MAPS` 推导 `OWN_MERGE`，不再靠手抄；新增 24 个回归用例（每张表一个），去掉修复即有 6 个失败（`gymMaps`、`planBackups`、`xiaomiDevices`、`xiaomiReadings`、`xiaomiDaily`、`xiaomiUnbound`）。
- 演示构建的默认外观：`resetDemo` 原来用 `clone(DEF)` 建档，显示底座的深色 + 绿色；改为 `freshState()`，与任何新副本一致（浅色、Easy Pro 蓝、整页训练列表）。
- 旧 Safari（< 16.2）没有 `color-mix()`：`easy.css` 里 16 处混色（人体图状态色、选中行、强调卡片、徽标、场馆热区）原来没有兜底，旧版 Safari 上这些颜色会整个消失；补上 `@supports not (color: color-mix(...))` 块里的纯色兜底（带透明度），源码与压缩后都通过 `color-mix-fallback` 检查。
- 语言包补齐：第八刀新增的回收站提示语只加进了 `zh.js`，`check-locales` 因此一直失败；25 个语言包补上各自译文（26 个语言包 5972 个键一致）。
- 设置搜索补齐：十二月才出现的「摇一摇，雪花水晶球」开关原来搜不到，补上搜索条目；圣诞日历入口是主题自己的页面、不是设置项，在用例里注明不参与搜索。
- 旧契约的用例跟上新契约（之前一直红着没人管）：`back.native` 的根页面（`/stats` → `/data`）、`Workout` 最小化后回到训练页（`/home` → `/training`）、计划导入按钮的新文案、删除训练的确认文案；`rest-alert.native` 不再要求已被删除的 iOS CI 工作流；内置动作媒体的三个用例文件在用例里打开 `EASY_EXERCISE_MEDIA`（本构建不携带内置动作图，`Media.easy` 覆盖实际构建）。
- 跨平台：`color-mix-fallback`、`Seasonal.lazy`、`android-asset-packs`、`check-mobile-bundle` 四个用例文件里的路径分隔符改为与平台无关。
- 本仓库不携带的东西：`web/`（nginx 模板、Dockerfile）与 `website/`（apple-app-site-association）不在第四代仓库里，`api-base` / `csp` / `app-links` 三个用例文件在文件缺失时跳过相关用例并写明原因（其余用例照常运行）。
- 验证：`src` 全量 976 个文件 11062 个用例通过、34 个跳过（2 个文件整体跳过：`csp`、`app-links`）；`scripts/check-locales` 26 个语言包 5972 个键一致；`VITE_DEMO=1 vite build` 通过；迁移演练与 `migrate.mjs` 跑通。vitest 收尾时还报了一个与用例无关的 worker 竞态（`Closing rpc while "onUserConsoleLog" was pending`，来自 `App.workout-tabbar.test.jsx` 的控制台转发），不是用例失败。
- 真实浏览器（390×844，演示构建，中文）13 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-integration-*.png` 与 `easy-migrate2-*.png`：演示默认浅色 + Easy Pro 蓝；直链 `/home` 落到训练；恢复 / 训练 / 数据三页各有且只有一个设置入口，进设置后「返回」回到来处；训练页「开始训练」不再重复今日入口；把第九刀的迁移结果写进本机状态后，数据页显示 12 次训练、历史列出 12 天，训练详情里平板支撑按 `1:00` 显示、单臂划船左右分开（`左 20×10 · 右 20×10`），身体数据页有腰围 / 臀围 / 胸部与自定义测量「骨骼肌量 31.2 kg」，计划页有迁移过来的两个计划并排进每周安排。
- 已知缺口（下一刀）：Supabase 账户与同步（现在仍走上游 Node API）；旧 APK 覆盖升级与真机验证；计划 / 动作库 / 历史 / 身体数据 / 设置页统一；自定义动作、器械档案、场馆卡与体测 / 体重同一天的冲突仍按「后写的赢」。- 集成后的功能复验（同一演示构建，390×844，中文）：器械地图载入内置场馆后 49 个热区；回收站页可打开；小米健康页如实显示「未连接」；从训练页「今日训练」进入训练界面 → 记录 60 kg × 8（完成组数 1/19、容量 480 kg）→ 结束 → 提前结束确认 → 训练完成总结（总量 480 kg、1 组）→ 训练记录 35 → 36；全程无控制台错误。截图 `docs/rebuild-evidence/easy-integration-{gymmap,recover,xiaomi,workout,workout-logged,finish-sheet,workout-saved}-390.png`。

### 阶段三：第十刀 — 轻量健康记录与旧版健康数据迁移（已提交）
- 新增 `lib/easy-health.js`（19 个用例）：`S.healthDays`（每天一条 `{ water, sleep, energy, protein, carb, fat, steps, sleepDetails?, more?, _ts }`）与 `S.healthGoal`（`maintain` / `cut` / `gain`）。清空一天写成带章的墓碑 `{ gone: true, _ts }` 而不是删键 —— 删掉的键在合并时会被另一台设备还留着的那一天带回来；`healthDays` 进了客户端与服务端的 `STAMPED_MAPS`，按天逐条盖章合并（两台设备的合并用例：各自的天都留着，同一天后改的赢，墓碑不会被旧副本复活）。
- 新增 `views/EasyHealth.jsx`（数据 →「健康记录」，`/health`，高亮数据标签）：日期切换（默认今天，不能翻到未来）、饮水 ＋250 / ＋500 / −250、睡眠 + 营养四项 + 步数一个表单一次保存（留空不写，填 0 就是 0；超范围的值用一行中文说明拒绝，不用浏览器自带的气泡）、身体目标三选、最近 7 天、整页清空（带二次确认）。不做热量 / 营养目标计算，也不给医疗建议。
- 旧版健康数据迁移（旧版的健康数据**不在训练备份的 `data` 里**：本机模式在 localStorage，账户模式在 `data._manualHealth`）：
  - 账户记录（`migrateManualHealth`）：只取本档案的条目，别的档案只计数；`value === null` 的一天写成墓碑（保持「已删除」）；同一档案两条个人目标取 `seq` 较大的那条。
  - 本机导出文件（`migrateHealthExport`，命令行 `--health <file>`）：文件归属与所选档案不一致直接报错，不猜。
  - 两个来源都有时账户记录优先，导出文件只补没有的日子。`migrateProfile` 顺带处理 `backup._manualHealth` 与 `healthExport`，报告新增 `health`（天数、墓碑、目标、读不了的条目、未迁的餐食 / 食物库 / 目标快照条数）。
  - 餐食与食物库不迁（第四代没有餐食记录；旧版单项上限 240 KB，整份带进同步文档会顶到服务端 5 MB 的请求上限），只计数并在报告里写明旧版导出文件仍是唯一来源；`trainingMinutes` / 蔬菜 / 水果 / 膳食纤维原样放进 `more`，入睡 / 起床 / 夜间清醒原样保留。
- 验证：vitest `easy-health` 19、`easy-migrate` 25、`sync-merge` 119、`sync-stamps-parity` 9 通过；演练（合成备份 + 账户健康记录 + 一份健康导出）：健康记录 3 天、已删除 1 天、目标已迁、读不了 1 项、未迁餐食 4 条 / 食物库 3 条，不变量全部成立；`VITE_DEMO=1 vite build` 通过。
- 真实浏览器（390×844，演示构建，中文）31 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-health-390.png`、`easy-data-health-entry-390.png`：数据页入口初始只写「饮水 · 睡眠 · 营养」→ ＋250 两次 / ＋500 / −250（500 → 1000 → 750 ml）→ 超范围的睡眠被拒绝并说明原因且什么都不写 → 保存后页头显示七项 → 选目标 → 最近 7 天列出今天 → 前一天加水后清空（状态里是带时间戳的墓碑，列表里不出现）→ 刷新后仍在 → 数据页入口显示当天摘要。顺手修掉入口行在长摘要下把「健康记录」四个字挤成竖排的版式问题（改为上下两行）。
- 已知缺口（下一刀）：恢复页的体感反馈与校准；迁移结果写进本机状态的界面入口（旧版备份 / 健康导出文件的导入界面，现在只有命令行）；Supabase 账户与同步；旧 APK 覆盖升级与真机验证。

### 阶段三：第十一刀 — 恢复体感反馈与校准（已提交）
- 新增 `lib/easy-recovery-feedback.js`（13 个用例）：`S.recoveryFeedback = { [肌群 id]: { log: [{ type: 'sore' | 'reset', at }], _ts } }`，每个肌群留 30 天内最近 8 条，按肌群逐条盖章同步（客户端与服务端的 `STAMPED_MAPS`）。
- 反馈是**事件**，不是覆盖值：估算仍由 openGym 的疲劳模型给出，`lib/recovery.js` 只多导出了事件序列（`fatigueStimuli` / `fatigueValue`），反馈套在事件序列上再读值：
  - 「仍有明显酸痛」：那一刻加一次刺激（相当于 4 组正式组），之后按这个肌群自己的半衰期衰减；模型说「状态平稳」而你确实还酸痛时会变成「恢复中」，没有可识别训练的肌群也不再是「暂无记录」（`easyFatigue` 新增可选的 `alsoKnown`）。
  - 「感觉已经恢复」：那之前的刺激全部作废，之后的训练照常累计；撤销写一条带章的空记录，另一台设备上的那条不会把它带回来。
  - 一小时内重复点同一种只记一条；反馈只影响恢复页的估算，训练量、力量趋势等统计不读它。
- 恢复页肌群详情补上「近 14 天主要来自：…」的刺激来源（`lib/easy-stimulus.js` 早已实现但没有任何页面在用），两个反馈按钮、「你上次反馈」一行与撤销；没有可清的东西时「感觉已经恢复」不可点。页面仍然写明恢复度是估算、不是生理检测。
- 验证：vitest `easy-recovery-feedback` 13、`easy-muscles` 9、`sync-merge` 120、`sync-stamps-parity` 9 通过；`VITE_DEMO=1 vite build` 通过。
- 真实浏览器（390×844，演示构建，中文）22 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-recovery-feedback-{sore,unknown}-390.png`：胸大肌「状态平稳」→ 点「仍有明显酸痛」→ 恢复中 · 预计约 33 小时后恢复（列表与页头摘要跟着变）→ 刷新后仍在 → 撤销回到「状态平稳」→ 点「感觉已经恢复」保持「状态平稳」→ 之后再报酸痛重新变重，一小时内重复点只记一条 → 「暂无记录」的肌群不能点「已经恢复」，报了酸痛后变成「恢复中」，撤销后回到「暂无记录」。
- 外部条件：Supabase 只读 MCP 尚未接入本会话（需所有者在 TRAE 的 MCP 页面添加 `https://mcp.supabase.com/mcp?project_ref=imamiqvdqyhhxbzabnao&read_only=true&features=docs%2Cdatabase` 并授权）。接上后先只读查看表结构、RLS、`health_read` 等 RPC 与 Auth 配置，再设计第四代的账户与同步；在此之前不碰任何生产数据。
- 已知缺口（下一刀）：迁移结果写进本机状态的界面入口（旧版备份 / 健康导出文件的导入界面，现在只有命令行）；Supabase 账户与同步；旧 APK 覆盖升级与真机验证。

### 阶段三：第十二刀 — 导入旧版数据（界面入口、只增不删、可撤销）（已提交）
- 新增 `lib/easy-migrate-import.js`（12 个用例）与数据下的二级页 `/migrate`（数据 →「导入旧版数据」）：选旧版备份文件（可再选一份本机模式的健康导出文件、填杠铃重量、多训练人时选人）→ 预览（已迁移 / 未迁移的条数、读不了的内容、换算条数）→ 导入到这台设备。转换仍是 `lib/easy-migrate.js` 的纯函数，界面只负责选文件、看预览、确认、撤销。
- 导入是叠加的：训练 / 计划按 id 并入；体重 / 身体指标 / 健康记录按天，已经有的一天不覆盖；每周计划只补空着的日子；身体目标只在没设置过时写入；旧版按公斤记录，档案用磅时换算成磅。同一份文件再导入一次不新增。
- 每次导入记在这台设备上（localStorage，不进同步文档）：新增了哪些 id / 哪天，可以原样撤销；撤销只删那次导入新增的记录（界面上先说明「导入之后改过的也会一起删」）。
- 验证：vitest `easy-migrate-import` 12 通过；`VITE_DEMO=1 vite build` 通过。
- 真实浏览器（390×844，演示构建，中文）21 项全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-migrate-{preview,done}-390.png`：不是 JSON / 不是旧版备份的文件如实说明且不进入导入 → 演练备份预览「已迁移 12 次训练 · 48 组 · 2 个计划，未迁移 8 组训练」，加上健康导出后「健康记录 3 天 · 已删除 1 天」，预览期间什么都不写 → 导入后训练 35 → 47、原有记录一条没改、演示数据里已有的 3 天体重与 1 天身体指标被跳过 → 同一份文件再导入一次没有新增 → 撤销第一次导入后训练 / 计划 / 体重 / 身体指标 / 健康记录全部回到导入前 → 刷新后导入记录仍在。
- 已知缺口（下一刀）：Supabase 账户与同步（等只读 MCP 接入后先看表结构 / RLS / RPC）；旧 APK 覆盖升级与真机验证；设置页与计划 / 动作库 / 历史等页面的统一。

### 阶段三：第十三刀 — 把已经存下来的数据变成用户读得懂的结论（已提交）
- 背景：后台数据（训练组、器械与动作关联、健康读数）一直停在存储层和接口层；这一刀只做「读取与呈现」，不新增任何数据录入，也不碰账户、同步与生产接口。
- 新增 `lib/easy-surface.js`（19 个用例）：`recentSummary`（近 N 天的训练天数 / 次数 / 完成组数 / 动作数 / 平均每周次数 / 最近一次训练与主要部位）、`progressHighlights`（窗口内至少两次、且最新一次估算 1RM 高于上一次的动作，按提升幅度取前几条，给出前后两组）、`todayHealth`（睡眠 / 静息心率 / 体重 / 体脂 / 近 7 天训练负荷 / 恢复状态，设备读数与手填分开记来源）、`dataStatus`（记录规模 + 回收站与冲突待处理 + 小米设备）、`recoveryBrief`（与恢复页同一套模型）。
- 新增 `lib/easy-gymmap-surface.js`（14 个用例）：`musclesOfItem`（器械主要训练部位）、`itemsForMuscle` / `musclesOfMap`（按肌群找器械）、`lastUseOfItem`（上次使用：能给出重量 × 次数时给最佳组，计时 / 自重 / 助力类只给日期）、`planUseOfItem`（未来 7 天的计划里哪天用到这台器械）。
- 数据页（`views/EasyData.jsx`）新增「我的数据」（已登录 / 本机模式、组数 · 次数 · 动作数 · 最近训练、同步状态与重试、回收站与冲突、导入入口；没有记录时直说没有并给出去训练 / 导入两个入口，不摆一排 0）、「今日状态」（睡眠 / 静息心率 / 体重 / 体脂 / 近 7 天训练 / 恢复）两张卡；原「训练概览」改为「近 30 天」（训练天数 / 完成组数 / 动作数 / 平均每周次数 + 最近一次练了哪里），原「近期进步」改为「最近进步」（最多 3 条，写明 `55 kg × 5 → 60 kg × 5`，点一行进动作记录）。
- 器械地图：`components/GymMapSheets.jsx` 的器械详情补上「主要训练」「上次使用（可看记录）」「未来 7 天的计划里是否用到」三行，读不到就不写；`views/EasyGymMap.jsx` 增加「按肌群找器械」筛选（按钮带器械台数），器械列表每行写出练什么。
- 口径写进页面：没有读数的就是还没有记录；设备测量存在误差，趋势仅供参考；恢复度是估算，不是生理检测；估算 1RM 只在相同动作、相同计重方式之间比较。
- 修掉两处会误导人的读法：日期晚于今天的读数（体重 / 体脂 / 小米读数 / 训练）不再当成「最近」或「今日状态」；计划检测不再因为没有浮动周队列（`queue` 为 null 是常态）而整行不显示。
- 验证：vitest `easy-surface` 19、`easy-gymmap-surface` 14、`easy-gymmap` 23、`easy-summary` / `easy-analytics` / `easy-xiaomi` / `easy-health` / `easy-recover` 合计 96 通过；回归 `src/lib` 525 个文件 7442 个用例、`src/components` + `src/store` 165 个文件 1336 个用例、`src/views` 167 个文件 1618 个用例全部通过；`VITE_DEMO=1 vite build` 通过。
- 真实浏览器（390×844，演示构建，中文）全部通过，无控制台错误，截图 `docs/rebuild-evidence/easy-data-surface-390.png`、`easy-gymmap-{muscle,surface-item,item-lastuse}-390.png`：数据页「这台设备上有 652 组训练记录 · 共 35 次训练 · 17 个动作 · 最近训练 12月11日」「当前仅显示本机数据」，今日状态里没有读数的项写「暂无」，近 30 天给出天数 / 组数 / 动作数 / 周均，最近进步列出三条带前后对比；器械地图载入内置场馆后出现 17 个肌群筛选，点「背阔肌 / 上背部（22）」后 49 台只剩 22 台，器械详情写出主要训练部位与计划情况，注入一条真实训练后详情出现「上次使用：… 42.5 kg × 10」。
- 已知缺口（下一刀）：健康读数的真实来源仍是生产侧未部署的 `easy_v2_health_*`（前台已按「没有就是没有」如实显示，不得声称已接入）；账户与同步仍走上游 Node API；训练计划完成度、肌群平衡文案、其它运动统计、记录更正与原始记录保护仍是数据层已有、界面未做。
### 阶段三：第十四刀 — 本周计划完成度（数据层已有、界面补上）
- 背景：第十三刀列出的缺口之一是「训练计划完成度」——`lib/queue.js` 的 `weekTally(S, today)` 早就在算「本周计划了几次 / 完成了几次」（上游首页的连续卡在用），但 Easy Pro 把上游首页关掉之后，这个数在三个一级页里都看不到。
- 新增 `lib/easy-surface.js` 的 `weekPlan(S, { today })`（4 个用例）：只读包装 `weekTally`，统一成 `{ planned, done, hasPlan, left }`；**没有排计划就是没有计划**（`planned` 为 0 时 `hasPlan` 为 false，页面写「本周没有排计划」而不是「0 / 0」）；多练了不出现负数（`left` 最小为 0）；指向已删除计划的工作日不算计划日（沿用 `weekTally` 自己的口径）。
- 数据页「近 30 天」卡片补一行「本周计划」：副标题写「还差 N 次 / 本周计划已完成 / 本周没有排计划；到训练页排一个周计划或开始轮换」，数值写 `done / planned 次`（没有计划时写「暂无」）；卡片底部说明计划次数的口径（固定周计划按排了计划的天数算，有轮换队列时按队列的课次算）。
- 验证：vitest `easy-surface` 23、`queue` 44、`easy-summary` 14 全部通过；`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）数据页读到「本周计划 · 本周计划已完成 · 3 / 3 次」，无控制台错误。
- 已知缺口（下一刀）：肌群平衡文案、其它运动统计、记录更正与原始记录保护仍是数据层已有、界面未做；健康读数的真实来源仍是生产侧未部署的 `easy_v2_health_*`；账户与同步仍走上游 Node API。

### 阶段三：第十五刀 — 其它运动统计与可达入口
- 背景：第十三刀列出的缺口之一是「其它运动统计」。`lib/activities.js` 的登记与读取（`activitiesOf` / `readActivity` / `SPORT_LABEL`）早已存在，历史里也能逐天登记，但数据页没有任何汇总；而且在 Easy Pro 里「登记一条其它运动」的入口被埋在「某一天的弹层」里——热力图只对有训练或有备注的日子可点，空日子根本打不开那个弹层，等于平时记不了。
- 新增 `lib/easy-surface.js` 的 `activitySummary(S, { days, today })`（3 个用例）：近 N 天的次数、天数、总时长、里程与按项目的分布；`label` 是 i18n 键，由页面 `t()` 翻译；窗口外、日期晚于今天、以及读不出来的坏条目都不计；没有记录就是没有（不补零）。
- 数据页新增「其它运动（近 30 天）」卡片：三块数字（次数 / 天数 / 总时长）+ 按项目的行（次数 · 时长 · 里程，里程沿用 `distText` 的单位口径）+ 一句说明（进入恢复估算、不增加训练组数、最近一次）；没有记录时直说没有，并给出**「记录其它运动」按钮**——这是这一刀补上的可达入口，直接打开既有的登记弹层（日期默认今天，可改）。
- 验证：vitest `easy-surface` 26 通过；`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）走完整路径：空态 → 点「记录其它运动」→ 选项目与时长 → 保存 → 卡片变成「1 次 · 1 天 · 30 分 · 跑步 1 次 · 30 分 · 最近一次 12月13日：跑步」，无控制台错误。截图 `docs/rebuild-evidence/easy-activity-390.png`。
- 已知缺口（下一刀）：肌群平衡的结论文案（现有 `neglected` / `high` / `low` 三行只在有数据时出现，没有「各肌群占比都在 5%–35% 之间」这类正面结论）；记录更正与原始记录保护；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；账户与同步仍走上游 Node API。

### 阶段三：第十六刀 — 记录更正与原始记录保护
- 背景：第十三刀列出的缺口之一是「记录更正与原始记录保护」。`saveWorkoutEdit` 一直是直接覆盖历史里的那条记录（`state.workouts[index] = record`），更正错了就没有回头路；而在 Easy Pro 里，补记与修改是每天都会用到的动作。
- 新增 `lib/easy-corrections.js`（7 个用例）：每次更正把**改动前的那一版**整条留在这台设备上（localStorage 键 `easy_workout_corrections_v1`，**不进同步文档**，另一台设备不会因为合并把旧版带回来）；每条训练只留最近 5 版，写不进去就只在这次会话里记得；留的是深拷贝且不含媒体（照片视频可能很大，恢复时取当前值）；坏条目不算一版。
- 新增 `lib/session-edit.js` 的 `restoreWorkoutVersion(state, key, version, now)`（3 个用例）：把留着的某一版换回成当前记录——保留历史认识它的 id、当前记录的日期时间与媒体，重新盖章，徽章与保留的训练重量按 Save 同一套规则重算；记录已不在时拒绝（不偷偷把它带回来）。
- `useStore.saveHistoryEdit` 在保存真的改了记录时记一次更正；新增 `restoreCorrection(key, id)`：换回某一版，同时把被换下的那一版也留下，两边都还能再换。
- 数据页之外没有新增入口：训练详情弹层的「更多」菜单里，只有这条训练确实留过更正版时才出现「更正前的版本」，点开是一个弹层（`components/CorrectionSheet.jsx`），列出留着的几版（日期、组数、容量）与「恢复这一版」。
- 语言包：新增 5 个键，26 个语言包全部补上译文（`scripts/check-locales` 5977 键一致）。
- 验证：vitest `session-edit` 28、`easy-corrections` 7、`src/store` 全部 62 个文件 465 个用例通过；`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）：给 35 条训练各留一版（首组 7.7 kg）→ 历史里打开一条训练 → 更多菜单出现「更正前的版本」→ 弹层列出该版 → 点「恢复这一版」→ 本机状态里恰好那一条训练的首组回到 7.7 kg（恢复前 0 条、恢复后 1 条），无控制台错误。截图 `docs/rebuild-evidence/easy-correction-390.png`。
- 已知缺口（下一刀）：肌群平衡的正面结论；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；账户与同步仍走上游 Node API；本机多档案；二级页面统一。

### 阶段三：第十七刀 — 肌群平衡的正面结论（并修掉底座上一直红着的 pt-BR 继承快照）
- 背景：第十三刀列出的缺口里最后一条「肌群平衡文案」。现有三行只在「有问题」时出现（`neglected` / `high` / `low`），而且「偏低」那一行被 `high.length > 0` 挡着——只有偏低、没有偏高时整行不显示；全部落在正常范围时页面一句话都不说，用户只能自己从条形图里判断。
- 新增 `lib/easy-analytics.js` 的 `muscleBalance(mv)`（4 个用例）：`uneven`（有上个周期练过而这个周期没练的肌群，或占比超出 5%–35%）/ `thin`（折算量不足 10，占比没有参考意义，不做判断）/ `even`（练到的肌群占比都在 5%–35% 之间）；`trained` 是这个周期练到的肌群个数，没练到的肌群不参与占比，也不算偏科。
- 数据页「肌群训练量」卡片：偏高 / 偏低各自成句（只有偏低时也显示）；`even` 写「练到的 N 个肌群占比都在 5%–35% 之间，没有明显偏科。」；`thin` 写「近 30 天完成的组数还不够（不到 10 组），暂不判断是否均衡。」；一条记录都没有时仍然只说「还没有已完成的正式组」。
- 顺带修掉两处底座上的长期红灯：① `lib/pt-br-locale.test.js` 的继承快照指纹自 `3f28c2f`（底座导入）起没有再更新，第十六刀给 `pt.js` 加的 5 个键由 pt-BR 直接继承，指纹因此对不上——逐条审阅这 5 条 pt-PT 文案（无 `ficheiro` / `telemóvel` / `ecrã` / `registo` / `definições` 等欧洲葡语用词，阴阳性一致），接受新指纹 `24ba6994…`；② `views/History.grow.test.jsx` 的 `beforeEach` 要 `vi.resetModules()` 后重新导入 store 与 History，全量并发下超过默认 10 秒钩子超时而失败（单独运行 4 个用例全过），按仓库自身惯例（`season-clock.build` / `voice-strings` 等）给它 30 秒钩子超时，断言一条没改。
- 验证：vitest `easy-analytics` 16、`pt-br-locale` 5、`History.grow` 4 通过；全量 `npx vitest run`：987 个文件里 985 通过、2 跳过，11197 个用例全部通过、0 失败（进程仍以非零退出，原因是 `legacy-state.test.jsx` 在 worker 拆卸时 `onUserConsoleLog` 尚未完成的竞态，不是用例失败）；`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）四种情形逐一走通，无控制台错误，截图 `docs/rebuild-evidence/easy-balance-390.png`：四个肌群各 4 组 → 「练到的 4 个肌群占比都在 5%–35% 之间，没有明显偏科。」；只练 3 组 → 「近 30 天完成的组数还不够（不到 10 组），暂不判断是否均衡。」；只练一个肌群 12 组 → 「占比偏高：胸大肌」；演示数据本身 → 出现此前被挡住的「占比偏低：斜方肌、下背部、腹肌 / 核心、腹斜肌」。
- 已知缺口（下一刀）：健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；上游 Node API 的账户 / 同步 / 通行密钥 / 设备配对一套仍与统一账户并存（见 `docs/EASY_PRO_TASKS.md` §6）；本机多档案；二级页面统一。

### 阶段三：第十八刀 — 二级页面页头与返回统一
- 背景：Easy Pro 的一级页（恢复 / 训练 / 数据）和自己的二级页（健康记录、小米健康、器械地图、回收站、导入旧版数据、账户）用同一套页头（`ep-page-head` + `‹ 返回` + 标题 + 一句说明）。但从三个一级页点进去的**上游二级页**仍是上游页头：历史与身体数据返回的是上游「统计」页，计划、动作库、统计页干脆没有返回行。在 Easy Pro 里它们真正的父级是 数据 / 训练，返回目标不对，用户会被带到一个没见过的页面。
- 五个可达二级页统一成 Easy Pro 二级页头，返回指向真正的父级：历史 / 统计 / 身体数据 → `‹ 数据`；计划 / 动作库 → `‹ 训练`。标题与说明沿用原有 i18n 文案（不写死中文，其它语言照常），各自的按钮（表现报告、历史、选择测量项、计划菜单、按肌肉 / 阶梯）收进标题右侧的 `ep-head-actions`；动作库的按钮改成标题下独立一行（原来挤在标题旁，320px 上波兰语标题只剩 95px），数量说明仍在整行位置并保持单行省略。
- 返回按钮带 `data-back`：边缘滑动返回照旧「按下这个按钮」（`lib/edge-swipe-back.js`），并落回父页面原先滚动到的位置；系统返回（`lib/back.js`）与历史栈行为不变。
- 训练中页面（`/workout`）**不加**返回行：上游刻意让它没有返回（避免误触退出训练），边缘滑动也因此不生效，保持原样。
- 样式：`easy.css` 新增 `.ep-head-actions`（不挤压标题）；`index.css` 里只给动作库用的 `.hdr.lib-hdr*` 规则改为不再依赖 `.hdr`（`.lib-hdr-btns` / `.ep-page-head .lib-count`），旧的 `.hdr.lib-hdr` 规则已无人使用，删除。
- 测试：6 个用例更新到新结构（`App.back-button` 改为从数据页进历史再返回数据页、`App.scroll-top`、`Library`、`Library.header-wrap`、`Plan.rotation`、`Plan.day-rows`），`subscreen-header` 把历史与身体数据移出上游页头清单并新增 5 条「Easy Pro 二级页头」契约；其余断言未动。
- 验证：全量 `npx vitest run`：987 个文件里 985 通过、2 跳过，11200 个用例全部通过（退出码 0）；`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）五个页面逐一走通——读出页头文字与 `data-back`，点返回行后 hash 落到 `#/data` / `#/training`，无控制台错误。截图 `docs/rebuild-evidence/easy-pagehead-{history,stats,measurements,plan,library}-390.png`。
- 已知缺口（下一刀）：二级页面**正文**仍是上游卡片与列表样式（这一刀只统一页头与返回）；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；上游 Node API 的账户 / 同步 / 通行密钥 / 设备配对一套仍与统一账户并存（见 `docs/EASY_PRO_TASKS.md` §6）；本机多档案。

### 阶段三：第十九刀 — 设置里的账户入口接到 Easy Pro 统一账户
- 背景：Easy Pro 的统一账户页在 `/account`（数字账号 + 密码登录、读取账户全部历史、设备健康数据、云同步状态），但设置首页顶部那张账户卡打开的是**上游**「账号」页（自托管 openGym、通行密钥登录、多设备同步），数字账号登录在设置里根本到不了——只能从数据页绕进去。实测：设置 → 账号显示「自托管 openGym / 通行密钥登录」，`/account` 才是「用 11 位数字账号和密码登录，不收短信验证码」。
- 设置首页的账户卡改读 Easy Pro 的账户门面（`lib/easy-account-singleton.js`）：已登录写「已登录 · 名字 / 一个账户对应一个人。」，未登录写「账户 / 本机模式：数据只在这台设备上。登录后读取这个账户的全部历史。」，点击进 `/account`。读不到账户门面（离线启动、测试里的精简 store）就按未登录显示，不猜。上游的服务器用户（`user`）不再影响这张卡。
- 任何落到 `/settings/account` 的链接（设置搜索、其它上游页里的账号入口）都改去 `/account`（`App.jsx` 在 `/settings/:page` 之前加一条重定向）。
- 演示构建里的「重置演示数据」原本在上游账号页，跟着搬到统一账户页（`views/EasyAccount.jsx` 的「演示数据」卡片，确认后 `resetDemo()` 并回到训练页）。
- 测试：`settings-pages` 的 4 处断言改为新行为（卡片文案、已登录显示名字、点击进 `/account`），并把账户门面换成可控的 mock；其余 49 项通过。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）三项走通，无控制台错误：设置卡片显示「账户 / 本机模式…」并点进 `#/account`；直接打开 `#/settings/account` 落到 `#/account` 且登录卡片在；演示账户页出现「重置演示数据」。截图 `docs/rebuild-evidence/easy-settings-account-card-390.png`、`easy-account-demo-reset-390.png`。
- 已知缺口（下一刀）：设置页其余项目仍是上游设置页，未按 Easy Pro 分类重排；「关于与更新」仍显示上游版本号（v1.4.6），关于页的 AGPL 源码地址与许可说明未落地（`docs/EASY_PRO_TASKS.md` §7.6）；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；本机多档案。

### 阶段三：第二十刀 — 设置里不再出现 Easy Pro 没有的东西
- 背景：Easy Pro 的产品策略（`lib/easy-policy.js`）早已把 `integrations` 模块关掉，但**设置页本身没有标 `mod`**，所以模块开关管不到它：设置首页照常显示「集成」，点进去是 Apple Health / Health Connect / Garmin / COROS / Polar / Fitbit / Samsung Health / Oura / Withings / Renpho、Webhooks、MCP、日历订阅——全是 Easy Pro 没有的东西；设置搜索里搜「webhook」也能搜到它。实测（演示构建）：设置首页 10 行里有「集成」，页面可打开。
- `lib/easy-policy.js` 新增 `EASY_OFF_PAGES = ['integrations']`；`views/settings-pages.js` 的 `pageVisible` 增加一条 `ctx.offPages`（构建不提供的设置页），`views/Settings.jsx` 的两处 ctx 带上它。于是「集成」从设置首页消失，直接打开 `/settings/integrations` 会被送回设置首页，搜索也不再命中。
- 同一类漏洞还有两处，一并补上：① 设置首页的「使用你的订阅」行通向 `/assistants`，而 Easy Pro 不提供这个页面（点进去只会落到兜底重定向）——该行与搜索里的同名条目现在按 `easyRouteOff` 过滤；② 搜索会给出「模块」页里已关闭模块的那一行（搜「webhook」返回「集成 · 模块」），而模块页并不提供它——搜索索引现在按 `moduleBuilt` 过滤。
- 有用的东西没有丢：CSV 导出、从其他应用导入、导入备份都在「数据与备份」里，实测仍在。「模块」页保留：它的开关（强度、杠铃片和热身、动作视频、手表、签到、自重、健康）对应真实功能，Easy Pro 自己的页面不读这些开关，所以不存在关掉就坏的问题。
- 测试：`settings-pages` 3 处断言更新（首页行、分组标题、管理员的 Coach 行后面不再有订阅行），`easy-policy` 新增「不提供 Easy Pro 没有的设置页」一条；53 项通过。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）四项走通，无控制台错误：设置首页 9 行、没有「集成」；`#/settings/integrations` 落到 `#/settings`；搜「webhook」显示「没有匹配的设置」；「数据与备份」仍有 CSV 导出与导入。截图 `docs/rebuild-evidence/easy-settings-root-390.png`。
- 已知缺口（下一刀）：设置页其余项目仍是上游设置页，未按 Easy Pro 分类重排；「关于与更新」仍显示上游版本号（v1.4.6），关于页的 AGPL 源码地址与许可说明未落地（`docs/EASY_PRO_TASKS.md` §7.6）；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；本机多档案。

### 阶段三：第二十一刀 — 关于页：Easy Pro 自己的版本、许可与源码
- 背景：第二十刀列出的缺口之一是「关于与更新仍显示上游版本号（v1.4.6），关于页的 AGPL 源码地址与许可说明未落地」（`docs/EASY_PRO_TASKS.md` §7.6）。实测关于页仍是上游内容：「获取 Android 应用」（指向 opengym.ch 的 APK）、「此版本新功能」（上游发布说明）、「报告问题」（上游 GitHub 的 bug 表单）、「导览」（策略早已关闭）、「支持 openGym」（上游作者的赞助链接）、安装提示，以及本构建并不携带的动作媒体署名；页脚写的是「openGym v1.4.6 · 免费且开源（AGPL v3）」与上游源码地址。
- 页面改为 Easy Pro 自己的五行：版本（`Easy Pro · <构建提交的前 7 位>`，副标题 `openGym v1.4.6 · AGPL-3.0-or-later`）、许可（`免费且开源（AGPL v3）` → `AGPL-3.0-or-later`，打开本次构建的 `LICENSE`）、源代码（打开本次构建的仓库树）、openGym（`© 2026 Duarte Santos · AGPL-3.0-or-later`，指向上游仓库）、`NOTICE.md`（本次构建的第三方声明）。第二组底部是 AGPL 声明原文，26 个语言包各自翻译。
- 「本次构建」是真的：`vite.config.js` 在构建时取 `git rev-parse HEAD`（取不到时退回集成分支名）并定义为 `__BUILD_COMMIT__`，许可、源码、声明三个链接指向同一个提交。
- 侧载 APK 的「检查更新」行保留（那个构建仍从这里安装更新）；网页构建不显示它，也不显示任何上游专属行。设置搜索里关于页的条目同步为版本、许可、源代码三项；`openGym` 与 `NOTICE.md` 是专有名词，按上游对品牌名的做法不进搜索索引。
- 测试：`Settings.update` 的三组上游断言（APK 版本说明、赞助链接、报告问题）改为 Easy Pro 关于页的契约（版本行、四个链接指向同一提交、没有任何上游行）；`settings-pages` 的「每行都能搜到」把两个专有名词登记为例外，「曾漏掉的行」里关于安装提示的三条断言改为「不出现」；`pt-br-locale` 的继承指纹按新增的 pt-PT 文案复核后更新（`b9167016…`）。`check-locales`：26 个语言包 5978 键一致；`check-source-strings --strict` 通过；`Settings.tour`（导览与四段引导）与 `Settings.reset`（页脚源码链接）改为 Easy Pro 关于页的契约，`tap-targets` 里关于页小字链接的断言改为「关于页不再有小字链接」。全量 `npx vitest run`：987 个文件里 985 通过、2 跳过，11194 个用例全部通过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）18 项全部通过，无控制台错误：设置首页有「关于与更新」；关于页恰好五行；版本行写明 Easy Pro、openGym 底座与许可；AGPL 声明在页面上；许可 / 源代码 / NOTICE.md 三个链接指向同一提交，上游链接指向 openGym；没有任何上游专属行；搜索「开源」找到许可行、搜「source code」找到源代码行。截图 `docs/rebuild-evidence/easy-about-390.png`。
- 已知缺口（下一刀）：设置页其余项目仍是上游设置页，未按 Easy Pro 分类重排；搜索「许可」「源码」这两个中文词还找不到关于页的对应行（索引只有英文关键词与已翻译的标题）；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；本机多档案。

### 阶段三：第二十二刀 — 设置首页不再显示上游版本号；关于页的许可与源码行可被中文词搜到
- 背景：第二十一刀把关于页改成了 Easy Pro 自己的版本、许可与源码，但设置首页仍有两处显示上游版本号：「关于与更新」行的预览值是 `v1.4.6`，页脚写的是 `openGym v1.4.6`；上一刀记下的缺口还有搜索「许可」「源码」这两个中文词找不到关于页的对应行（索引只有英文关键词与已翻译的标题）。
- 两处版本号改为 Easy Pro 自己的构建标识 `Easy Pro · <提交的前 7 位>`，与关于页一致（来自 `__BUILD_COMMIT__`）。
- 搜索：关于页的许可行与源代码行各加一个 `tkw`（`Licence` / `Source`），26 个语言包补上译文（中文「许可」「源码」）；搜「许可」「源码」「开源」「source code」都能找到对应行。
- 测试：`settings-pages` 里关于页预览值的断言改为 Easy Pro 构建标识；`pt-br-locale` 的继承指纹按新增的两个 pt-PT 词复核后更新（`9653a98c…`）。`check-locales`：26 个语言包 5980 键一致；`check-source-strings --strict` 通过；设置页相关 16 个测试文件 157 个用例通过；全量 `npx vitest run`：987 个文件里 985 通过、2 跳过，11194 个用例全部通过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）7 项全部通过，无控制台错误：关于行预览与页脚都是 `Easy Pro · <提交>`、页脚不再出现 openGym；四个搜索词都找到对应行。截图 `docs/rebuild-evidence/easy-settings-root-version-390.png`。
- 已知缺口（下一刀）：设置页其余项目仍是上游设置页，未按 Easy Pro 分类重排；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；本机多档案。

### 阶段三：第二十三刀 — 统一账户切换身份时，其它标签页不再合并新文档
- 背景：底座的跨标签页协议按 `gym_owner` 判断「这份副本是不是我的」（`useStore.js` 的 `savedIsMine` / `takeSaved`）；统一账户不走那套账户模型，从不写 `gym_owner`，所以两个标签页都认为对方的写入可以合并。读代码确认的后果：一个标签页登录或退出后，另一个还开着的标签页会收到新的写入标记，把新身份的文档与自己的内存副本合并并**回写**（`syncFromSaved` → `persist(merged, true)`）——本机数据会被带进账户，账户数据会被带进本机。
- 做法：新增 `lib/easy-account-tabs.js`。门面在 `activate` / `backToLocal` 替换文档**之前**写一个身份信号（`easy_account_doc_epoch_v1`）；其它标签页的监听器收到后先封住本标签页的写入（`Storage.prototype.setItem` / `removeItem` 置空，底座的监听器即使先跑到也写不回任何东西），再 `location.reload()`，以新身份重新读取文档。信号写不进去（存储已满）时照常切换，只是别的标签页不会跟着重新加载。
- 范围：只在真正的浏览器存储上监听；单标签页行为不变；无关的存储写入不触发任何事。
- 测试：新增 `easy-account-tabs` 6 个用例（信号写入与失败、守卫的顺序与幂等、清空不是信号、监听器的挂载与取消、没有监听能力的目标）；`easy-account` 新增「登录与退出都会先发出信号」；账户相关 5 个测试文件 31 个用例通过；全量 `npx vitest run`：988 个文件里 986 通过、2 跳过，11200 个用例全部通过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（演示构建，两个标签页）6 项全部通过，无控制台错误：无关写入不触发；信号发出后另一个标签页重新加载、发出信号的标签页不动；重新加载后写入恢复、三个一级页正常。
- 已知缺口：另一个标签页里**尚未保存**的内存改动（正在进行的训练）会在重新加载时丢失，这是为了不让本机数据进入账户而接受的取舍。设置页其余项目仍是上游设置页；二级页面正文仍是上游样式；本机多档案（同样受这套跨标签页协议约束，实现前要先解决文档替换的信号）。

### 阶段三：第二十四刀 — 本机多档案：同一台设备上多个人轮流记录
- 背景：旧底座在本机模式下有「训练人」，一台设备上几个人各记各的；统一底座只有一份工作副本，多人轮流用就会把记录记到同一个人名下。第二十三刀留下的约束是：本机多档案同样要换整份文档，实现前必须先有文档替换的信号——这一刀把它补上。
- 模型（`lib/easy-local-profiles.js`）：工作副本永远是「当前档案」的文档；其它档案的文档各存在 `easy_local_profile_state_v1:<id>`。切换 = 先把当前档案存进它自己的键 → 改名单 → 整份换进目标档案的文档。名单在 `easy_local_profiles_v1`（`{ v: 1, active, list: [{ id, name, createdAt, lastUsedAt }] }`）；第一次用到时建一个默认档案「我」并把现在的工作副本收归它，已有的用户什么都不用做。
- 身份切换的两道闸（`lib/easy-account-tabs.js` + `store/useStore.js`）：
  - 事件闸：切换前写身份信号，其它标签页收到后封住写入并重新加载（第二十三刀已有）。
  - 同步闸（这一刀新增）：底座的 `persist` 在写任何东西**之前**同步读一次信号，发现别的标签页宣告过身份切换就不再写、封住本标签页的写入并重新加载。storage 事件可能排在另一个标签页自己的定时器后面——那时旧身份的文档已经写进去了，事件才到。信号值带一个递增序号，同一毫秒里的两次切换也是两个不同的值。
  - 切换身份时先把目标文档直接写进存储，再让底座换内存里的副本（`lib/easy-doc-replace.js` 的 `switchDocument`）：底座的 `persist` 会把「另一个标签页写过的副本」合并进来（`joinSaved`），而另一个标签页写的正是刚离开的那份文档；先写存储，它读到的就已经是目标文档。账户登录 / 退出走同一条路。
- 中途被打断：先改名单，换完文档之后才写「工作副本属于谁」（`easy_local_profile_doc_v1`）；两者不一致就是没做完，启动时（`main.jsx`，第一次绘制之前）按名单重做一遍。目标档案的文档在它自己的键里，新档案没有键就是一份空白档案，所以重做不丢东西。
- 存不下：任何一步写不进去都如实失败并回到原样（名单、归属、内存里的副本）；工作副本没真的写进存储同样回滚——宁可这次不切换，也不能让 A 的数据顶着 B 的名字。
- 界面：`views/EasyProfiles.jsx`（训练下的二级页 `/profiles`，`ep-*` 组件）：档案列表（当前标记、切换 / 改名 / 删除）、添加档案（添加并切换）、撤销、导出与导入全部档案。训练页头部在账户未登录时显示当前档案名（人形图标 + 名字，44px），账户模式下入口不出现（一个账户就是一个人）。文案与其它 Easy Pro 页面一致用中文。
  - 删除：只能删不是当前的档案；删掉的档案整份进一个撤销位（`easy_local_profiles_undo_v1`），撤销一次能原样拿回来；撤销位只留最近一次。
  - 导出：一份文件包含全部本机档案的文档（当前档案用实时文档）；设置里的「导出备份」仍只导出当前档案，页面上写明了这一点。
  - 导入：替换这台设备上的全部本机档案，导入的档案一律用新的 id、撞名加后缀；原来的档案整份进撤销位。
  - 有训练正在进行时拒绝切换、添加与导入。
- 账户与本机档案：登录时照旧把本机副本暂存起来，退出时放回去，并记下它属于当前档案（`noteLocalDoc`）；账户模式下所有档案改动都被拒绝（不只是界面不显示）。
- 测试：新增 `easy-local-profiles` 25 个用例、`easy-account-tabs` 2 个用例（同一毫秒两次宣告、同步读信号）、`useStore.identity-guard` 3 个用例（没有信号照常写、自己宣告的不挡、别的标签页宣告后不再写）。全量 `npx vitest run`：990 个文件里 988 通过、2 跳过，11230 个用例通过、34 跳过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）20 项全部通过，无控制台错误：训练页头部入口与 44px 触控；档案页默认档案「我」；添加「玉」后数据页没有任何训练记录；切回「我」后 35 次训练原样回来；重名被拒、改名成功；删除后撤销放回；导出文件含两个档案各自的记录；导入后撤销回到原样；另一个标签页跟着换成新档案；有训练在进行时拒绝切换。截图 `docs/rebuild-evidence/easy-profiles-390.png`、`easy-training-profile-entry-390.png`。
- 已知缺口：另一个标签页里尚未保存的内存改动（正在进行的训练）会在重新加载时丢失（与第二十三刀同一个取舍）；设置页其余项目仍是上游设置页；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`。

### 阶段三：第二十五刀 — 账户页的隐私与数据：归属说明 + 移除这台设备上的账户数据
- 背景：账户页有登录、读取历史、设备健康、云同步与改密，但没有一句说明数据归谁、退出登录后这台设备上还留着什么。读代码确认的实际行为是：退出登录只回到本机模式，账户在这台设备上的副本（`easy_account_state_v1:<账户 id>`）仍然留着——云同步没部署时，登录期间新记录的数据只保存在那里。共享设备或转让手机前需要能把这份副本删掉。
- 账户页新增「隐私与数据」一段（已登录时出现）：写明训练、身体、健康与营养记录属于这个账户、别的账户读不到；本机档案留在本机、登录不会把它们带到账户里。「退出登录」下面补一句：退出后这个账户在这台设备上的副本会留着，下次登录同一账户直接接着用。
- 新增动作「从这台设备上移除这个账户的数据」：先弹确认并说清后果（会退出登录；这台设备上还没同步到云端的数据会一起消失，无法恢复），确认后 `account.logout({ forget: true })` —— 退出登录并删掉这个账户在这台设备上的副本；本机档案不动。
- 测试：`easy-account` 新增 1 个用例（普通退出副本留着；`forget` 退出后副本的键不存在）；新增 `views/EasyAccount.test.jsx` 4 个用例（归属说明与普通退出的提示、移除前必须确认且文案说清后果、确认后以 `forget` 退出、未登录时不显示这一段）。全量 `npx vitest run`：991 个文件里 989 通过、2 跳过，11235 个用例通过、34 跳过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文，账户请求全部本地拦截、不碰生产）11 项全部通过，无控制台错误：未登录时没有这一段；登录后写明归属与普通退出的提示；这台设备上有账户副本；确认框说清后果；确认后退出并删除副本、本机档案还在；普通退出后副本还在。截图 `docs/rebuild-evidence/easy-account-privacy-390.png`。
- 已知缺口：设置页其余项目仍是上游设置页；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`；云同步未部署，登录期间的新数据仍只在这台设备上。

### 阶段三：第二十六刀 — 设置页去掉调不到任何东西的开关；动作库不再说动作带动画
- 背景：设置页里有几组开关调的是 Easy Pro 不提供的界面——上游首页（`/home` 不进构建）、动作图片与动画（授权禁止，构建不携带）、连胜与节日的小图标（motivation / seasonal 在每个档案里都关着）。它们摆在那里只会让人以为改了有用；动作库页头还写着「带动画的动作」。
- 去掉「外观与首页」页的「首页上」分组标题与四行：首页排布（自定义 · 首页）、首页体重卡、首页恢复提示、首页每周组数；保留 NFC 贴纸、语音捷径、「自定义 · 统计」与连接状态。分组不再叫「首页上」。
- 去掉「图标」一行（openGym 图标 / 表情符号）：它只影响连胜火苗、奖牌、冻结与节日日历，这些界面在 Easy Pro 里都不存在。
- 「动作动画」「动画质量」「动作图示」三行改为只在携带动作媒体的构建里出现（`lib/easy-defaults.js` 的 `EASY_EXERCISE_MEDIA`，当前为 false）：设置页、训练中的设置面板与搜索索引走同一个开关；将来若采购了图片授权，打开开关它们就回来。
- 搜索索引同步去掉这五行（`views/settings-pages.js`）；简体中文与繁体中文里这一页的名字从「外观与首页」改为「外观」（手机端「应用图标」的两句指引同步）。
- 动作库页头不再说「5632 个带动画的动作」：没有媒体的构建只说动作数量（自建动作计入总数），有媒体的构建照旧（`views/Library.jsx`）。
- 测试：`settings-pages` 增加六条「不再提供」的断言并去掉两条已不成立的期望；`Modules` 的「模块关掉就搜不到」用例改用「Apple Health」；`Settings.gifsize`、`WorkoutSettingsSheet`、`Library` 改为在携带媒体的构建里验证原来的行（`vi.mock` `EASY_EXERCISE_MEDIA: true`）；新增 `Library.easy` 2 个用例（没有媒体时只说数量、不说动画）。全量 `npx vitest run`：992 个文件里 990 通过、2 跳过，11237 个用例通过、34 跳过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）16 项全部通过，无控制台错误：外观页只剩主题 / 强调色 / 动效 / 文字大小 / 身体图示与「自定义 · 统计」；训练设置页与训练中的设置面板都不再有「动作动画」；搜「动画」「图标」「恢复提示」「体重卡片」没有结果，搜「每周组数」命中的是计划里的「每块肌肉的每周组数」；动作库页头写的是「5632 个动作」。截图 `docs/rebuild-evidence/easy-settings-look-390.png`。
- 已知缺口：设置页其余项目仍是上游设置页，未按 Easy Pro 分类重排；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`。

### 阶段三：第二十七刀 — 冲突不丢：自定义动作、场馆档案、场馆卡、每天的体测与每个场馆的地图
- 背景：`docs/EASY_PRO_TASKS.md` §3 记着「自定义动作、器械档案、场馆卡与体测同一天的冲突仍是『后写的赢』」。读代码确认：训练与计划被换下来的版本会进冲突版本（`S.conflicts`，`lib/easy-recover.js`），这五类不会 —— 两台设备把同一个自定义动作改成两个名字、把同一天的体测改成两个值、把同一张场馆地图改成两份，被换下来的那一份直接消失，用户既看不到也不知道。场馆地图（`gymMaps`）整份按场馆合并，同样如此。
- 合并（`lib/sync-merge.js`）：
  - 自定义动作、场馆档案、场馆卡与计划走同一条 `mergeEntry` 路径，被换下来的版本现在同样记进冲突版本。这三类没有「合并时自己会重算或并集」的字段，所以连自定义动作的图片（`media`）也算它自己的内容 —— 两边换成不同的图，被换下的那张留下（训练的 `media` 仍是两边并集，规则不变）。
  - 每天的体测（`measurements`）按天只留一份的规则不变；被换下的那份里有留下的那份没有的内容时，记进冲突版本。被换下的那份只是留下的那份的子集（老版本没有某个字段）时不算冲突。
  - 场馆地图按场馆整份合并的规则不变；同一个场馆两边改成不同的地图时，被换下的那份记进冲突版本。
  - 登录（`prefer`）时照旧不记冲突：账户那份是准的，本机多出来的记录由登录时的询问处理。
- 恢复（`lib/easy-recover.js`）：
  - 自定义动作、场馆档案、场馆卡：与训练、计划一样，恢复成一条新 id 的记录，现在那条不动。
  - 每天的体测与每个场馆的地图只有一份，没有「新的一条」可放：恢复是把两个版本对调 —— 换下来的那份同样记进冲突版本，所以恢复也不会丢东西；换上去的版本盖上现在的时间，别的设备下次合并才认这次恢复。
  - `conflictEntry` 的时间戳对体测取 `t`（其它取 `_ts`）。
- 界面（`views/EasyRecover.jsx`）：冲突版本列表按类型写明是训练 / 计划 / 自定义动作 / 场馆档案 / 场馆卡 / 身体测量 / 场馆地图，各自一行说明；恢复后的提示按类型说清发生了什么；页面上的说明补上「身体测量和场馆地图恢复是把两个版本对调」。
- 测试：`sync-merge.test.js` 新增 6 个用例（三种记录各丢一个版本、自定义动作的图片、每天的体测、被覆盖的体测不记、场馆地图、登录不记）；`easy-recover.test.js` 新增 4 个用例（三种记录恢复成新记录、体测与地图对调且换下的那份留着、无法放回的种类拒绝）。全量 `npx vitest run`：992 个文件里 990 通过、2 跳过，11247 个用例通过、34 跳过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器（390×844，演示构建，中文）18 项全部通过，无控制台错误：数据页入口显示「5 条待处理」；冲突版本页列出自定义动作 / 场馆档案 / 场馆卡 / 身体测量 / 场馆地图五行并写明对调规则；恢复身体测量后当天腰围换成另一台设备的 82、换下来的 80 留在冲突版本里、待处理条数不变；恢复自定义动作后作为新记录放回。截图 `docs/rebuild-evidence/easy-recover-kinds-390.png`。
- 已知缺口：设置页其余项目仍是上游设置页；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`。
### 阶段三：第二十八刀 — 触控热区补齐到 44px（按「点得到」的范围实测）
- 背景：上一刀的体检按「可见尺寸」报了一批小于 44px 的控件。读代码发现上游早就给图标按钮、开关、小按钮、分段选项和标签加了看不见的热区（`index.css` 的 `::before`，设计说明就写在规则旁边），所以先改成按 `elementFromPoint` 实测「点得到」的范围：真正不够的只有分段选项（28px + 上下各 6 = 40）、`.btn.xs`（没有热区）和「?」按钮（宽 36）。
- 做法（`easy.css` 最后一段，只加看不见的热区，不改任何可见尺寸）：分段选项与 `.btn.xs` 的热区改成「以控件为中心、44px 高」；「?」按钮补成 44×44；横向不外扩，邻居之间不会互相抢点击。标签（`.chip`）保持上游的做法不动：单独一个 42px，滚动标签条里 30px（条本身会裁掉纵向热区，改它要动版式）。
- 一次没成的尝试也记下来：最初把标签也改成居中 44px，实测工具页 5 个标签的中心被相邻行的热区盖住（自身被盖 11 → 16），已撤回。
- 测试：新增 `easy-tap-targets` 4 个用例守住这三条规则（44px、居中、不画任何东西、不碰 `.chip`）。全量 `npx vitest run`（变基到 `ea7f4fc` 之后）：991 个文件里 989 通过、2 跳过，11240 个用例通过、34 跳过、0 失败（退出码 0）。
- 验证：`VITE_DEMO=1 vite build` 通过；真实浏览器实测（演示构建，390 宽，浅色，19 个页面，294 个控件）：高度不足 46 → 24，宽度不足 6 → 5，自身被邻居热区盖住 11 → 11（没有新增），控制台无错误。剩下的 24 个里 6 个是实测在边缘差 1–2px 的假象（返回按钮与「?」按钮本身已是 44px），18 个是滚动标签条里的标签。四个设置页（外观 / 计划与安排 / 单位与语言 / 训练）从 22 个不足降到 2 个。
- 这一刀进行期间，另一条线先后把「云同步闭环」（`lib/easy-account-sync.js`）、「统一入口与唯一账户」（删除上游登录页）与「冲突不丢」（`ea7f4fc`、`0d3e241`）合进了底座。本刀先变基到 `ea7f4fc` 并重跑全量单测与实测（数字不变：294 个控件、24 / 5 / 11），再变基到 `0d3e241`；第二次变基只动了文档，没有再跑一遍全量单测。
- 已知缺口：滚动标签条里的标签（动作库 8、工具 7、日志 3）、工具页的加减步进器（宽 30）、并排的图标按钮（宽 40）——都要改版式；设置页其余项目仍是上游设置页；二级页面正文仍是上游样式；健康读数真实来源仍是生产侧未部署的 `easy_v2_health_*`。

### 阶段三：第二十九刀 — 两份待部署契约的隔离演练；搭子代记对齐已部署结构；修掉代记投递的串号误判
- 背景：云同步（`scripts/sql/easy_v2_doc_sync.sql`）与搭子代记（`scripts/sql/easy_v2_partner_records.sql`）是第四代仅有的两份「写好但没执行」的服务端契约，执行前必须先在演练库演练、测冲突、演练回滚。读已部署的账户基础（2026-12-08 应用，`tests/isolated/sql/account-foundation.sql`）核对时发现两处对不上：
  - 搭子契约假设授权表是 `partner_grants(owner_id, partner_id, allow)`；已部署的是 `partner_grants(subject_id, recorder_id)`（一行就是一次授权，撤销即删除）加 `easy_private.can_record(subject, recorder)`（双方都必须是已激活的账户）。按旧假设执行会被开头的校验块拒绝，授权判断本身也对不上。
  - 客户端请求封装把「结果里的 `owner_id` 必须是调用者本人」套在**所有**接口上；代记投递返回的 `owner_id` 是**主人**（调用者正是因此不是本人），所以每一次成功投递都会被判成 `OWNER_MISMATCH`，记录永远发不出去。这一条单测发现不了：现有用例用的是不带这个守卫的假 `rpc`。
- 做法：
  - 搭子契约改为直接用已部署的 `easy_private.can_record(主人, 代记人)`，校验块改成核对已部署的列（`subject_id` / `recorder_id`）与函数是否存在；记录校验与客户端 `validPartnerRecord` 对齐——顶层与 `set` 内都不得带归属 / 身体 / 健康字段，必须带 `sessionId`、`d`（`YYYY-MM-DD`）、`exId`、`set`（对象）。客户端契约（函数名、参数、返回形状、错误码）不变。
  - `lib/easy-account-auth.js`：代记投递按请求里的 `p_owner` 核对 `owner_id`，其余接口照旧核对调用者本人。
  - 新增 `scripts/rehearse-staged-sql.mjs`（根目录 devDependency `embedded-postgres`，版本锁定）：在真实 PostgreSQL 上重建已部署账户基础里两份契约依赖的部分（`accounts` / `partner_grants` / `is_active` / `current_session` / `caller_ready` / `can_record` 与 `auth.uid()` / `auth.jwt()` / `auth.sessions`），外加旧客户端路径的替身；客户端一侧用仓库里真实的 `easy-account-auth.js`、`easy-account-doc.js`、`easy-partner-records.js`，只把 PostgREST 换成直接执行 SQL 的替身（错误按 PostgREST 的做法把 SQLSTATE 放进 `body.code`，HTTP 状态取最保守的假设：40001 不映射成 409）。
- 演练内容（59 项全过，`REHEARSAL PASSED`）：
  - 前置校验：授权表列名不符、缺少 `can_record` 时拒绝执行，且不建表也不建函数。
  - 权限：`anon` 与 `service_role` 不能执行四个新接口；两张新表对四个角色都没有表级权限且已开启行级安全；旧表与旧接口的授权没有变化。
  - 文档同步：未登录 / 会话吊销 / 账户未激活被拒；基线 0 首推得 rev 1；过期基线 40001 且不覆盖；正确基线推进；无文档带非零基线被拒；空 / 非对象 / 超 8MB / 带归属字段的状态被拒且云端不变；别的账户读不到也写不动这份文档；两台设备同时基于同一修订推送时先到的成功、后到的被拒。
  - 代记：未登录、投给自己、空批次、超 100 条、无授权、授权撤销、主人停用都被整批拒绝；不合规的单条被拒、合规的照常接收且不合规的不落库；重复投递不多出记录；主人按游标拉回，同一游标再取结果不变，并入时按记录 id 去重；无关的人与代记人自己都拉不到主人的记录。
  - 客户端端到端：大文档走压缩封装、服务端原样保存、拉回解压后与本机一致；基线过期如实得到冲突；会话失效不发请求；本人数据接口的 `owner_id` 守卫仍然生效。
  - 幂等重跑、回滚（四个函数与两张表都不在、调用报「函数不存在」、旧路径原样还在）与重新执行。
- 验证：把客户端修复临时撤回后重跑演练，第一次代记投递就报 `OWNER_MISMATCH`（证明演练确实能抓到这个缺陷），恢复后 `REHEARSAL PASSED`。受影响单测 4 个文件 48 个用例通过（`easy-account-auth` 新增 2 个用例：代记投递返回主人时照常接受、返回的主人不是请求里的那个时拒绝）。全量 `npx vitest run --maxWorkers=1`（992 个文件）：989 通过、2 跳过；11270 个用例通过、34 跳过。唯一的不通过不是断言失败：`src/App.workout-tabbar.test.jsx` 的 3 个用例全部通过，但用例结束后 React 才提示「挂起的资源没包在 act 里」，vitest 关闭 worker 时还有一条控制台消息没发完，整次运行以 `EnvironmentTeardownError` 退出（退出码 1）。把这刀的全部改动 stash 掉、并去掉根目录依赖后单独重跑该文件，错误同样出现，所以与本刀无关；已登记到 `docs/FOLLOW_UP_TASKS.md`。演示构建 `VITE_DEMO=1 vite build` 通过。
- 这一刀进行期间，另一条线把「云同步闭环加固」（`e872e7e`：会话失效与启动恢复失败都有确定出口）合进了底座。本刀变基到它之后重跑了受影响的 5 个文件 61 个用例与隔离演练（59 项全过）；`docs/EASY_PRO_TASKS.md` 的云同步一行按两边的事实合并，没有丢掉任何一边写下的内容。
- 已知缺口：两份契约仍未在生产执行（需所有者评审、备份、执行）；演练用的是嵌入式 PostgreSQL，不代表生产网关的行为——8MB 上限之前是否还有网关限制，要等执行后用一份接近上限的文档实测；回滚会丢掉部署后写入的文档与主人还没拉走的代记记录；搭子仍缺真实页面验收、我的组记完后的轮换钩子与 i18n。

### 阶段三：第三十刀 — 搭子按已部署接口显示两个方向；双人条展开时不再盖住训练页
- 背景：搭子这一块此前只有单测与构建。本机有 Chromium，于是按真实页面走一遍：正式构建 + `vite preview`，390×844，账户请求全部本地拦截（`easy-phone-auth` / `auth/v1/*` / `rest/v1/rpc/easy_v2_*` 回假数据，不碰生产），开双人训练 → 自由训练 → 选动作 → 记搭子的一组 → 立即投递 → 结束训练。验收前先只读核对了生产的真实接口（`pg_get_functiondef`）：`easy_v2_partners` 返回 `{ user_id, name, can_record_for, can_record_for_me }`；`easy_v2_partner_set` 只支持撤销（`p_allow = true` 直接抛 `use partner invite`）。对照出三处对不上：
  - `lib/easy-partner.js` 的 `normalizePartners` 只认 `allow` / `can_record`，读不到已部署的 `can_record_for` / `can_record_for_me` → 搭子卡片永远显示「不能代记」、「开始双人训练」永远不出现；「允许代记」按钮调 `p_allow = true`，服务端必然拒绝。两个方向（我可以帮他记 / 他可以帮我记）被一个标志混在一起。
  - 双人训练条展开后固定在窗口顶部，盖住了训练页顶部的「缩小 / 设备 / 训练选项 / 结束」——结束训练这个核心操作在双人模式下点不到。
  - `store/useDuo.js` 的 `recordPartnerSet` 参数名 `set` 盖住了 zustand 的写入函数，记搭子的一组会抛「set is not a function」。这一条是本轮验收先抓到的，另一条线随后在 `243ecc4` 里独立修掉并补了用例，本刀不再重复改。
- 做法：
  - `normalizePartners` 按已部署接口返回两个方向（`allow` = 我可以帮他代记，`allowForMe` = 他可以帮我代记），保留对 `allow` / `can_record` 旧形状的兼容。
  - 搭子卡片分行写清两个方向；只有「我可以帮他记」的那一位有「开始双人训练」；只有「他可以帮我记」的那一位有「撤销他的代记」（调 `p_allow = false`）；去掉必然被服务端拒绝的「允许代记」，并在说明里写清授权要走「邀请码 + 对方确认」。另一条线新加的 `views/EasyAccount.partner.test.jsx` 按新的文案与按钮更新，并补了「他可以帮我记」方向的用例。
  - 双人条（收起的小胶囊与展开的面板都算）实测自身高度写进 `--ep-duo-offset` 并给根元素加 `ep-duo-on`；`easy.css` 据此把 `#app` 的上内边距让出来，训练页顶部的按钮不再被盖住。
  - 顺带修掉 `EasyDuoBar` 里把空值占位写成破折号 `—` 的问题（项目约定是短横 `–`，`lib/empty-placeholder.test.js` 守着）。
- 验证：真实浏览器 22 项全过（无控制台错误；未部署接口的 404 是预期的）：搭子卡片两个方向与两个按钮各归其位、没有「允许代记」；双人条默认收起成小胶囊，收起与展开两种状态都不盖住训练页的按钮与输入框；写明轮到谁、按钮 ≥ 44px；没有动作时如实提示且按钮不可点；选了动作后记搭子的一组 → 「1 组代记还没送达」、搭子单独计时、自动轮换、换回搭子时显示上次代记；立即投递（服务端未部署）→ 如实显示「1 组代记保存在本机，等待联网或对方授权。」；自动轮换可切换、可主动退出双人；结束训练后双人条自动消失。截图 `docs/rebuild-evidence/easy-account-partner-directions-390.png`、`easy-duo-bar-offset-390.png`。受影响单测 5 个文件 30 个用例通过。全量 `npx vitest run --maxWorkers=1`：（999 个文件）：993 通过、2 跳过、4 个文件不通过（10 个用例），另有 1 个环境性错误。10 个失败都不是本刀引入的——它们来自另一条线刚合入的 `243ecc4` / `66e55c2`（变基前本会话的全量运行是 0 失败）：身体数据页 `Measurements.units` / `Measurements.unitless` 把数值渲染成了 `–`；设置搜索缺了隐私页的三行（登录与密码 / 小米健康授权 / 备份个人数据）；`update.test.js` 的两个补丁版本用例因为版本号改成了 `3.16.8-dev`（补丁位带 `-dev`，`Number()` 得 NaN）而失败。`App.workout-tabbar.test.jsx` 收尾时的环境性错误照旧（用例全过）。这些已登记到 `docs/FOLLOW_UP_TASKS.md`。
- 这一刀进行期间，另一条线先后合入 `243ecc4`（我的组记完也触发轮换、启动清掉过期会话）、`66e55c2`（账户同步与产品页面；`Workout.jsx` 重复导入 `useDuo` 让整条主线构建失败，他们随后在 `32c1c65` 里删掉）、`32c1c65`（修掉记录缺陷、双人条默认收起、他们自己的真实页面验收）。本刀变基到 `32c1c65`，重叠的部分（记录缺陷、重复导入、默认收起）以他们为准，只保留他们没碰的接口契约修正与展开态遮挡修正。
- 已知缺口：服务端代记契约仍未部署（待所有者）；搭子界面仍是中文硬编码；我自己这一侧的组触发 `noteMySet` 的表现还没有在浏览器里点到；1280×900 宽屏下的双人条没有验收。
- 复核记录（2026-12-13，第三十一刀）：第三十刀之后，本会话独立把主线上的 10 个失败用例清零（身体数据页默认指标、隐私与安全页的搜索索引与 26 个语言包、版本比较去掉预发布后缀），在自己的分支上跑出全量 999 个文件 0 失败；与此同时另一条线在 `6c2296d` 里落地了同样的三处（做法一致），随后又在 `6bc4bdb` 里补上第二十八刀留下的标签热区缺口（滚动标签条里的标签做成 44px 高，并把 `easy-tap-targets` 的用例改成「标签只补高度」）。本会话的分支因此作废、没有合入。本刀只补他们没碰的一处：`src/App.workout-tabbar.test.jsx` 单跑不复现、全量运行里仍会报的收尾错误（`EnvironmentTeardownError`：用例全过，但整次运行退出码 1）——`afterEach` 先等两拍让还在加载的懒加载视图落地，再卸载。
- 验证：该文件 3 个用例通过；4 个文件 94 个用例的批量运行退出码 0、不再出现。全量 `npx vitest run --maxWorkers=1`（999 个文件，在收尾补强之前跑的那一次）：997 通过、2 跳过；11299 个用例通过、34 跳过、0 失败，仍带 1 条来自这个文件的收尾错误；补强之后本轮没有再跑一次全量确认。
