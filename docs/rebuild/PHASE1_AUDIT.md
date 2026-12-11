# Easy Pro 重建 · 阶段一：源码审计与重建方案

- 记录时间：2026-12-12（本次实际执行，非历史报告）
- 分支：`dev/easy-pro-rebuild`（基于 `origin/main` = `444c689`，PR #127 合并后的 3.13.0）
- 红线遵守：未修改 `main` / `gh-pages`；未触碰生产 Supabase；未暴露任何密钥；未合并或发布任何内容
- 在途事实：PR #128（3.14.0 小米健康链路）保持开放、**不合并不发布**，作为旧版稳定基线的最后补丁

---

## 0. 结论（先看这里）

1. **底座可用**：openGym v1.4.6 在本机完成 `npm ci`（257 包）与 `vite build`（✓ 8.95s，dist 44 MB），API 依赖安装成功；它已是 React 19 + Vite + Zustand + Capacitor 的成熟工程，不是玩具项目。
2. **许可证**：openGym 为 **AGPL-3.0-or-later**。以它为底座的新 Easy Pro 必须是 AGPL-3.0，公开仓库即满足源码提供义务；**动作图片/动画（Gym visual）不在 AGPL 内**，仅授权 openGym 使用，非商业分支可原样保留并附声明，其他情况需自行购买授权 —— 这是必须由你决定的第一项。
3. **后端建议**：保留现有 Supabase 单库，把 openGym 的「单文档 + revision + 字段级合并」同步引擎落到 Postgres（每个账户一行 JSONB 文档 + RLS），**不引入 openGym 的 Node 服务、passkey、社区库、AI 教练**。理由见 §4。
4. **小米健康真实链路已查明**：生产链路是私有仓库 `mi-health-sync`（Python + 第三方 MIT 库 `mi-fitness-mcp`）→ Supabase `public.health_body_measurements` / `health_daily_summary` → 前端用**独立健康口令**调用 `public.health_read`。**没有设备绑定/解绑**；授权过期 = 小米 pass token 失效需人工重新授权。仓库内 `scripts/sql/easy_v2_health*.sql` 是**未部署**的提案。
5. **Android**：现有 APK 是 Cordova 13 壳，包名 `io.github.h1509426121pixel.easypro`，**直接加载 `https://h1509426121-pixel.github.io/gym-map/`**，本地数据保存在该 origin 的 WebView localStorage。任何原生换壳都必须保住这个 origin，否则旧数据不可见 —— 这是「旧 APK 无损覆盖升级」的最大风险点。
6. **三项需要你决策**（§8）：动作媒体授权、后端形态、仓库拓扑；**设备验收项**：OPPO 真机、真实小米授权、生产库迁移授权。

---

## 1. 两个项目的实测状态

### 1.1 openGym（`DuarteSantos8/openGym`）

| 项 | 实测值 |
|---|---|
| 默认分支 main HEAD | `97f0c919`「v1.4.6: build 83 (iOS) and versionCode 57 (Android)…」2026-11-30 13:51 +0100；tag `v1.4.6` 指向同一提交 |
| 仓库 | 26318★ / 3605 fork / 585 open issues / `pushed_at` 2026-12-11T19:22:58Z / 语言 JavaScript / 体积 417 MB |
| 开放 PR | 至 #1971（2026-12-11），大量 `*-146` 工作分支（android-146、brand-146、core-146、bugs-146…） |
| 许可证 | `AGPL-3.0-or-later`（frontend/api package.json 一致） |
| 前端 | React 19.3.1、Vite 8.3.4、Zustand 5.0.15、React Router 7.18.4、Capacitor 8.5.3、TypeScript 7.0.2、Vitest 4.1.12、Leaflet 1.9.4；2463 文件，`src` 56 MB |
| 后端 | `api/` 纯 `node:http`，仅 3 个依赖（`@simplewebauthn/server`、`undici`、`web-push`），264 文件 |
| 动作库 | `catalogue/`：6577 JSON + 6554 webp + 6554 mp4（269 MB）；README 称 5600+ 动作、26 种语言 |
| 本机验证 | `npm ci` 257 包 ✓；`npm run build` ✓ 8.95s，dist 44 MB；`api` `npm ci` 146 包 ✓ |

**架构（读 `docs/ARCHITECTURE.md` 与源码确认）**

- 一个 React 应用同时跑在浏览器/PWA、Android、iPhone（Capacitor）与演示站；手机可完全无服务器运行。
- 状态：`store/useStore.js`（2378 行）持有整个 profile 文档 `S`，写 `localStorage['gym_state_v1']`，手机端再镜像到文件；`store/useUI.js` 存不跨刷新的 UI 状态。
- 同步：每个 profile 一个 JSON 文档 + 服务端 revision。`PUT /api/data` 带 `baseRev`，过期即 **409 + 当前文档**，客户端用 `lib/sync-merge.js` 合并后重试。合并规则：按 id 并集；条目内按各自时间戳取最后修改的字段；`workouts`/`routines`/`customEx` 同 id 取 `_ts` 较新者整体胜出；`bodyweight`/`measurements` 按天并集取较晚编辑。服务端 `api/sync-stamps.js` 为「不盖章的写入者」补同样规则，并有 `lib/sync-stamps-parity.test.js` 对拍。
- 离线：`gym_dirty` 标记欠服务端；未送达的改动在断线/登出时不丢弃（`gym_stash` + 手机 `opengym-stash.json`）；换账户时把本机副本另存（`useStore.kept-copy.test.jsx`）。
- 账户：passkey（WebAuthn）为主，可选密码、OIDC；手机用一次性码配对（`device-link`）；支持访客（`ALLOW_GUEST`）、邀请制、管理员面板、API token、删除账户。服务端数据：`db.json`（用户/passkey/邀请/推送）+ 每用户 `state-<uid>.json`，写入先临时文件再 rename（`durable.js`）。
- 健康：Android `HealthConnectPlugin.java` / iOS `AppleHealthPlugin.swift`；写出训练，读回每组心率、称重、**身体成分（`BODY_KINDS = fat/lean/bone/water/bmr`）**、体征、运动；默认关闭，状态存设备本地 `opengym-health.json`。
- 人体模型：`lib/body-paths.js`（MuscleMap 几何，男/女 × 正/背，约 90 KB 动态加载）+ `components/BodyMap.jsx`（5 级色阶、每块肌肉一个可访问按钮）+ `views/Muscles.jsx`（容量/恢复/未练三模式）。
- 场馆：每个场馆独立的器械档案（杠铃片/哑铃/杆/配重栈）+ `components/GymMap.jsx`（**Leaflet 地理围栏地图，不是场馆平面图**）+ 进场提醒 + 会员卡/NFC 签到。
- 计划：按星期排期、轮换、超级组/热身/递减/休息暂停、计时与有氧、减载、进阶规则（线性/Greyskull/双重/三重/加时）、1RM、结构平衡、起步计划、计划分享链接与社区共享库（逐项同意后导入）。
- 模块开关：Effort、Plates、Strength levels、Form videos、Watch、Gym check-in、Body、Health、Motivation、AI Coach、Integrations、Seasonal themes。
- 导入导出：FitNotes / Strong / Hevy / Anneal / Apple Health 体重；导出 JSON + CSV；WebDAV 备份。
- 手表：Apple Watch、Wear OS（beta）、**Zepp OS（Amazfit，经用户自己的 openGym 服务器通信）**、Garmin。

**视觉现状（对 Easy Pro 的 Apple 方向是好消息）**：`src/index.css`（4895 行）已是 iOS 化 token：深色为默认，`--bg #000` / `--surface #1c1c1e` / `--surface-2 #2c2c2e`，iOS 系统色板（`#0a84ff`/`#30d158`/`#ff453a`…），圆角 8/12/16/22，`--pad 16`，0.5px 发丝线，动效 140–220ms，字阶即 iPhone 文本样式。**需要改的主要是默认主题（明/暗）、品牌强调色与导航结构，而不是重写设计系统。**

### 1.2 Easy Pro（`h1509426121-pixel/gym-map`）

| 项 | 实测值 |
|---|---|
| main | `444c689`（PR #127 合并，版本 3.13.0） |
| 开放 PR | **#128**（本次创建，3.14.0 小米健康链路；`isolated-database` 通过，`regression` 当时运行中）；#126/#124/#121/#118 `CONFLICTING`；#115/#113/#112/#111 `UNKNOWN`；另有 #106 及更早的旧 PR |
| 技术栈 | 原生 HTML/CSS/JS，`build.mjs` 按 `/* MARKER */` 拼装 → `dist/index.html` + `dist/version.json`（sha256）；GitHub Pages；Service Worker 自动更新；Supabase（Auth + Postgres + RPC `easy_v2_pull/push/health_read/legacy_upgrade/purge`） |
| 本地存储键 | `gym-map-training-v1`（profiles/sets/movements，schema 1）、`gym-map-measurements-v1`、`gym-map-health-local-v1`（含作用域前缀）、`gym-map-sync-queue-v1` / `-seq-v1` / `-connected-v1`、`easy-pro-account-scope:<owner>:<key>`、`easy-pro-account-v2:<owner>`、各类草稿/快照/设备备份/墓碑键 |
| SQL 提案（未部署） | `scripts/sql/easy_v2_health.sql`、`easy_v2_legacy_upgrade.sql`、`easy_v2_recycle_bin.sql`、`xiaomi_health_cron.sql` |
| 许可证 | 仓库根**无 LICENSE 文件**（默认保留所有权利，权利人即仓库所有者）；`licenses/MuscleMapJS`（MIT）、`licenses/lucide.txt` |

### 1.3 小米健康真实链路（私有仓库 `mi-health-sync`，HEAD `3025b3b`）

- 文件：`scripts/mi_health_sync.py`（724 行）、`supabase/health_schema.sql`（244 行）、`requirements-health.txt`、`mi-health-sync-执行清单.md`。
- 依赖：`httpx`、`openpyxl`、`tzdata`、**`mi-fitness-mcp @ git+https://github.com/This-weiyuqing/mi-fitness-health.git@640a5638…`（MIT，1★，2026-10-27 最后推送）**。
- 凭据（GitHub Actions Secrets）：`SUPABASE_URL`、`SUPABASE_SERVICE_ROLE_KEY`、`HEALTH_OWNER_ID`、`MI_FITNESS_USER_ID`、`MI_FITNESS_PASS_TOKEN`、`MI_FITNESS_REGION=cn`。
- 写入表：
  - `public.health_body_measurements`：`weight_kg`、`bmi`、`body_fat_pct`、`muscle_rate_pct`、`muscle_mass_kg`、**`skeletal_muscle_mass_kg`**、`water_pct`、`protein_rate_pct`、`bone_mass_kg`、**`fat_mass_kg`**、`fat_free_mass_kg`、`protein_mass_kg`、**`visceral_fat_level`**、`basal_metabolism_kcal`、`body_age_years`、`body_score`、`whr`；`source` / `source_record_id` / `device` / `time_precision(exact|date_only)`；`unique(owner_id, measured_at)`。
  - `public.health_daily_summary`：步数、距离、热量、心率（均/最低/最高/静息）、睡眠分期、血氧、压力、训练次数/时长/热量/距离、PAI、训练负荷、HRV、活力分；`unique(owner_id, summary_date)`。
  - `public.health_sync_logs`：运行状态与行数。
- 权限：三张表 RLS 全开且**无客户端策略**，表权限对 anon/authenticated 全部撤销，仅 `service_role`（Actions）可写。
- 读取：口令闸门 `public.health_read(p_health_password, p_from, p_to, p_limit)`；口令 ≥24 位、bcrypt、8 次失败锁 15 分钟；`health_private.health_access_control` 为**单例**，即「一个人」的健康数据，与训练账户体系分离。
- 数据规则（执行清单）：按测量时间去重、保留映射字段最多的一条；无精确时间的历史行按当日零点保存并标 `date_only`；`muscle_rate→muscle_rate_pct`（仅 1–100）、`muscle_mass→muscle_mass_kg`、`skeletal_muscle_mass→skeletal_muscle_mass_kg`；BMI 为 0 视为缺失；每日汇总只存聚合值且用非空字段合并；云端按 30 天分段、缺段按日重试。

**由此得出的硬结论**：小米健康「真实授权」= 小米云端账号 + pass token；**当前不存在设备绑定/解绑与授权过期的自动处理**；openGym 的 Health Connect 读回只覆盖 `fat/lean/bone/water/bmr`，**没有骨骼肌、内脏脂肪、脂肪量、BMI**，因此不能因为底座有 Health Connect 就认为小米健康已兼容。

### 1.4 Android 原生壳（同一仓库的 `easy-pro-android` 分支）

- `android-app/config.xml`：widget id `io.github.h1509426121pixel.easypro`，version `3.1.3`，`android-versionCode 30103`；`<content src="https://h1509426121-pixel.github.io/gym-map/" />`；`allow-navigation` 限定该路径；minSdk 24 / targetSdk 35。
- `android-app/MainActivity.java`（140 行）：仅在受信任 HTTPS origin 上加载；离线时回落到内置 `www/bootstrap/index.html`；**注释明确「No bridge」——没有任何健康桥接**。
- 构建：`.github/workflows/android-release.yml` 用 `cordova@13.0.0` + `cordova platform add android@14.0.1`，先出未签名 APK 并校验，再在受保护环境 `android-signing` 用既有 PKCS12 密钥（alias `easypro`）签名。

**关键推论**：现有 APK 的本地数据位于 `https://h1509426121-pixel.github.io` 这个 origin 的 WebView 存储里；壳本身只是「加载远端网页 + 离线兜底页」。这既解释了「网页更新无需重装 APK」，也决定了换壳时的数据可见性风险。

---

## 2. 许可证与第三方素材

| 对象 | 授权 | 对新 Easy Pro 的义务 |
|---|---|---|
| openGym 代码 | AGPL-3.0-or-later | 派生作品整体须以 AGPL-3.0 发布；保留版权与许可证声明；公开仓库即满足源码提供；网络服务形态（§13）同样要求提供源码 |
| openGym `NOTICE.md` 应用商店例外 | AGPL §7 附加许可 | 仅针对「openGym 移动应用」的应用商店分发渠道，且源码须保持公开。Easy Pro 走 APK 直发 + GitHub Pages，**不依赖该例外**；若将来上架应用商店需重新评估 |
| 人体轮廓几何 | MuscleMap（MIT，Melih Colpan） | 保留 MIT 声明；openGym 已把子分组（upper-abs、lower-chest 等）丢弃，只按整块肌肉着色 |
| 动作图片/动画 | © Aliaksandr Makatserchyk / **Gym visual** | **不在 AGPL 内**：仅授权 openGym 使用；仓库与自建服务器只放 180px，更大尺寸只在应用包内；**非商业分支可原样保留并附声明，其他情况须自行向 gymvisual.com 购买授权** |
| 旧 Easy Pro 自有代码 | 无 LICENSE（权利人为仓库所有者） | 你可以自行决定并入 AGPL 作品 |
| `mi-fitness-mcp` | MIT | 保留 MIT 声明；固定 commit `640a5638…` |
| openGym 贡献者 CLA | 贡献者保留版权，授予 openGym 再许可权 | 我们向上游回贡时需签 CLA；不影响下游 fork |

---

## 3. 功能映射（继承 / 迁移 / 重建 / 淘汰）

| 能力 | 处置 | 依据与说明 |
|---|---|---|
| 动作库（5600+ 动作、名称/说明/肌群/器械） | **直接继承** | `catalogue/` + 生成到 `frontend/src/{instr,exercise-names,exercise-desc}`；媒体受 Gym visual 限制（§8 决策） |
| 训练记录与每组数据、组间休息、计时、负重换算 | **直接继承** | `views/Workout.jsx`、`lib/` 纯函数 + 单测 |
| 上次训练自动带出、PR 检测、进阶规则、减载 | **直接继承** | `lib/progression*`、`lib/history.js` 等 |
| 训练计划、周期化、轮换、起步计划 | **直接继承** | `views/Plan.jsx`、`lib/routines.js`、`lib/rotation.js` |
| 肌群容量/恢复/未练分析、人体模型正背面 | **继承 + 视觉精修** | `BodyMap.jsx` + `body-paths.js`；按方案 A 做边界/比例/热区统一与真实页面检查 |
| 训练历史、趋势、1RM、结构平衡、热力图 | **直接继承** | `views/History.jsx`、`views/Stats*` |
| 离线使用、文件镜像、断线不丢数据 | **直接继承** | `gym_state_v1` + 手机文件镜像 + `gym_stash` |
| 备份/导出/导入（JSON、CSV、FitNotes/Strong/Hevy） | **直接继承** | 另需保留旧 Easy Pro 备份的读取能力 |
| 多设备同步与字段级合并 | **继承 + 语义加严** | openGym 为「按字段最后写入胜出」，与 Easy Pro 规则冲突，须加冲突层（§4.3） |
| 账户与登录 | **重建（保留 Easy Pro 界面与语义）** | 保留 Supabase Auth 与「一账户一人、严格隔离」；不采用 passkey/社区/教练 |
| 本机多人轮流记录 | **新建** | openGym 访客模式只有单一本地 profile |
| 云端训练搭子（双向） | **新建** | openGym 的 trainer/coach 与社区共享库都不是「朋友之间双向搭子」 |
| 场馆地图（方案 B：JSON 导入自动生成、图片/SVG 底图、器械位置/编号/动作/记录关联、可编辑） | **新建** | openGym 只有地理围栏地图；可复用其「每场馆器械档案」与旧 Easy Pro 的 `equipment.json` / `floorplan.svg` 资产 |
| 训练计划导入（方案 A：预览 → 新增/替换，保护既有记录） | **新建** | openGym 有计划分享链接与社区导入，但没有「预览后新增或替换」的语义 |
| 小米健康（体重/体脂/骨骼肌/脂肪量/BMI/内脏脂肪等 + 来源/设备/时间/时区） | **迁移 + 重建读取** | 保留 Python 采集与 Postgres 表；读取改为账户绑定；界面新建小米专属身体成分视图 |
| 跨设备回收站（删除/恢复同步、恢复生成新 ID、不自动过期、永久删除需确认、删除不复活） | **新建** | openGym 是「删除即删除」的墓碑语义，没有回收站 |
| 冲突处理（无损自动合并；否则保留双方版本交用户；不静默覆盖；不无限重试） | **新建（在 openGym 合并之上）** | 旧 Easy Pro 已有 `mergeThreeWay` / `conflictReconcile` / `base_payload` / `conflictResolved` 守卫可移植 |
| 三入口导航（恢复 → 训练 → 数据） | **重建** | openGym 现有 TabBar 为 Home/Plan/Stats/Library + 中央开始键 |
| 统一设计系统（Apple Fitness / Health 方向） | **改造 token** | openGym 已是 iOS 化 token；改默认明暗、品牌色、组件密度与图标规范 |
| 营养健康辅助、数据诊断、备份 | **保留（精简）** | openGym 有 nutrition 姊妹模块与诊断；按「不发展成庞大营养平台」裁剪 |
| 训练成功反馈 | **保留** | 不引入积分/排行榜（openGym 的 Motivation 模块默认关闭即可） |
| AI 教练、社区共享库、网页钩子、MCP、赛季主题 | **不采用** | 与产品定位无关，且增加维护面 |
| 旧原生 JS 应用、旧双导航/六入口、旧构建与旧测试 | **安全淘汰** | 需在迁移完成后逐项证明无功能/数据/兼容依赖（§7 阶段五） |

---

## 4. 统一架构方案

### 4.1 备选方案对比（按你要求逐项比较）

| 维度 | A. 全盘采用 openGym 后端（Node + JSON 文件 + passkey） | **B. openGym 前端/引擎 + 现有 Supabase 单库（推荐）** |
|---|---|---|
| 数据库 | 每用户一个 JSON 文件，需自建服务器 | 现有 Postgres，`easy_v2_state(owner_id, rev, doc jsonb, updated_at)` + RLS |
| 同步引擎 | openGym 原生（客户端合并 + 服务端补章） | **同一套**客户端合并引擎；服务端只做 revision 校验与存储（全部客户端都盖章，无需补章） |
| 账户 | passkey/密码/OIDC，需重建登录与迁移 | **沿用 Supabase Auth 与现有账户**，Easy Pro 账户界面保留 |
| 本地优先/离线 | 支持 | 支持（同一 `gym_state_v1` + 文件镜像） |
| 多设备账户隔离 | 按 uid 分文件 | 按 `owner_id` + RLS，隔离可由数据库强制 |
| 部署成本 | 需长期运行 Node 服务（VPS/隧道），有可用性与备份责任 | 静态 Pages + 托管 Postgres，**零新增运维** |
| 健康数据 | 需把 Python 采集改写到 Node 或再加一层 | **现有 Python 采集与表原样保留**，只改读取为账户绑定 |
| 新旧客户端兼容 | 旧客户端继续写 Supabase，数据分裂，必须硬切 | 旧表可保持只读/可写并存，切流窗口可控 |
| 维护风险 | 与上游同步语义天然一致 | 需实现 `/api/data` 契约的薄适配层（GET/PUT + 409），上游同步语义变更需人工跟进 |

### 4.2 推荐方案（B）落地形态

- **前端**：openGym React 应用（vendored，AGPL），改造成 Easy Pro 品牌、三入口导航与 Apple 方向设计 token。
- **同步**：保留 openGym 的「单文档 + revision + 字段级合并」；服务端适配层实现 `GET /api/data`、`PUT /api/data`（`baseRev` 不符返回 409 + 当前文档）、`GET /api/data/rev`，媒体走 Supabase Storage。**不实现** passkey、社区、教练、webhook、watch relay。
- **账户**：Supabase Auth；前端把 Supabase JWT 作为 bearer token 交给 openGym 的 `setRemoteAuth`（其手机配对模式本来就支持 bearer）。
- **健康**：Postgres 健康表保留（设备来源、高频、带 provenance，不进同步文档）；读取从「单例 + 健康口令」改为「账户绑定 RPC（`auth.uid()`）」，采集仍由 Python 以 `service_role` 写入；前端在身体数据页合并展示手动记录与设备记录，并显示来源、设备、测量时间、时区与 `time_precision`。
- **本机多人**：在 openGym 之上加本地多 profile 层（每人独立文档与草稿，不登录），账户模式仍是一账户一人。

### 4.3 必须在 openGym 合并之上补的 Easy Pro 语义

1. **无损才自动合并**：同 id 两侧都改且无法证明无损时（典型：两侧都编辑了同一次训练），不得按 `_ts` 静默取一侧；改为保留双方版本（败方生成新 ID 并记录冲突），交用户处理。
2. **不静默覆盖**：合并结果必须可证明包含双方全部改动（沿用旧 `mergeThreeWay` 的「两侧同键不同值即返回 null」原则）。
3. **不无限重试**：冲突记录落库后不再以原 ID 重新入队（沿用 `conflictResolved` 守卫），结算后立即触发一次同步。
4. **回收站**：删除 = 墓碑 + payload 同步到所有设备；任意设备可查看/恢复；**恢复生成新 ID**；不自动过期；永久删除需用户主动确认；删除传播不得让已删记录复活（沿用旧 `easy_v2_recycle_bin.sql` 与缓存内 `s.recycle` 语义）。

---

## 5. 数据迁移方案

**原则**：先在生产数据副本演练，核对数量、字段、日期与校验值，再切换；旧表与旧应用在切换后保持可读，作为回滚路径。

| 源 | 目标 | 关键点 |
|---|---|---|
| `gym-map-training-v1`（profiles / sets / movements，schema 1） | openGym 文档 `workouts` / `routines` / `customEx` / 场馆器械 | 保留 set ID 与归属人；`equipmentId` → 场馆器械或自定义动作；RIR/次数/重量/单位原样；删除行 → 回收站；草稿（`easy-pro-*-drafts-v1`）不丢 |
| `gym-map-measurements-v1` | 文档 `bodyweight` + `measurements` | openGym 按天存储，需保留原时间戳与来源；小米字段（骨骼肌/内脏脂肪等）**不塞进文档**，留在健康表 |
| `gym-map-sync-queue-v1` / `-seq-v1` | 切换前重放为文档变更 | **离线未同步队列必须先清空或转写**，否则会丢数据 |
| `easy-pro-account-v2:<owner>`（rows / pending / conflicts / recycle） | 文档 + 冲突记录 + 回收站 | 保留不可变 ID；冲突记录原样迁移 |
| Supabase 行（`easy_v2_*`） | 每 owner 一行 JSONB 文档 | 生成数量/字段/日期/校验值对照报告 |
| `public.health_body_measurements` / `health_daily_summary` | **原地保留** | 只改读取路径与归属绑定；`source` / `device` / `measured_at` / `time_precision` 不变 |
| 旧设备备份文件 | 新应用可导入 | 保留旧备份格式读取器（「旧备份恢复能力」） |

**演练产物**：转换工具（独立命令行）、干跑报告（每 owner 的记录数、日期范围、ID 映射、字段级差异、sha256）、回滚脚本。**未经授权不执行任何生产库变更。**

---

## 6. Android 兼容与升级路径

1. **第一步（零原生风险）**：不动 APK。新应用发布到同一个 Pages 地址，旧 APK 用户直接获得新应用；新应用在首次运行时把 schema 1 的 localStorage **就地**迁移为新文档（同一 origin，存储可见）。
2. **第二步（原生换壳，后置）**：Capacitor 壳，保持包名 `io.github.h1509426121pixel.easypro`、同一签名密钥、`versionCode` 单调递增；**必须让 WebView origin 仍为 `https://h1509426121-pixel.github.io`**（Capacitor 的 `server.androidScheme` + `server.hostname`），否则旧 localStorage 不可见；或在原生层做一次性导出/导入迁移。旧壳注册的 Service Worker 需在新壳内注销。
3. **Cordova → Capacitor 的本地数据影响**：同一包名即同一应用数据目录；风险集中在 origin 与 WebView 存储实现差异，必须真机验证。
4. **验收**：OPPO 真机覆盖升级（旧 APK 不卸载直接升级）、离线启动、数据完整性、签名一致性。**本环境无法执行，必须列为设备验收项。**

---

## 7. 阶段计划

- **阶段二（建立独立新底座）**：在 `dev/easy-pro-rebuild` 上 vendored openGym 源码（**不含 Gym visual 媒体**），完成原始构建、单元测试与本地运行；记录上游 commit 与差异。
- **阶段三（重建产品）**：三入口导航、产品页面、Apple 方向设计系统、训练动线、场馆地图 B、计划导入 A、人体模型 A、本机多人、搭子。
- **阶段四（数据与底层迁移）**：迁移工具与演练、账户隔离、同步冲突层、回收站、小米健康读取与来源展示、离线与备份。
- **阶段五（全面验收）**：桌面/移动端、OPPO 真机、旧 APK 覆盖升级、数据迁移核对、账户隔离、同步冲突、回归；随后逐项淘汰旧代码并给出证明。

---

## 8. 阻塞与需要你决策的事项

1. **动作图片/动画授权**（阻塞动作媒体）：① 以「非商业分支」原样保留 180px 并附声明；② 自行向 gymvisual.com 购买授权；③ 不随产品分发动画（只保留文字、肌群与人体模型，用户可自传媒体）。**默认按 ③ 推进**，因为它不依赖任何外部授权。
2. **后端形态**：确认推荐方案 B（Supabase 单库 + openGym 同步引擎），或改为方案 A（openGym Node 服务）。
3. **仓库拓扑**：① 在 `gym-map` 的独立分支内 vendored openGym 源码（推荐，保留旧 main 稳定可恢复）；② 新建独立仓库/fork（便于跟踪上游，但属于对外发布动作，需你授权）。
4. **设备与生产验收（代码无法覆盖）**：真实小米账号授权与读取、OPPO 真机覆盖升级、生产库执行迁移（需管理员授权）、旧 APK 签名密钥在新流水线中的使用。

---

## 9. 本阶段实际执行记录

| 动作 | 结果 |
|---|---|
| `git clone --depth 50 https://github.com/DuarteSantos8/openGym` | 成功（22960 文件），HEAD `97f0c919` |
| 读取 `README.md` / `docs/ARCHITECTURE.md` / `docs/MODULES.md` / `docs/ZEPP_OS.md` / `NOTICE.md` / `LICENSE` | 完成 |
| 读取 `frontend/package.json`、`api/package.json`、`catalogue/` 结构、`frontend/src`（lib/store/views/components）、`lib/sync-merge.js`、`lib/health-read.js`、`lib/measurements.js`、`lib/health-sync.js`、`components/{BodyMap,GymMap,ImportChoices,TabBar}.jsx`、`store/useStore.js`（键与同步标记）、`index.css`（设计 token） | 完成 |
| `frontend: npm ci` | 257 包，成功 |
| `frontend: npm run build` | ✓ built in 8.95s，dist 44 MB |
| `frontend: vitest run` | 已启动（结果见本文件末尾追加） |
| `api: npm ci` | 146 包，成功 |
| `git clone` 私有仓库 `mi-health-sync`（只读审计） | 成功，HEAD `3025b3b`；读取 `health_schema.sql` 全文与执行清单 |
| 第三方依赖许可核查 | `This-weiyuqing/mi-fitness-health` = MIT |
| 旧仓库核对：`origin/main`、开放 PR、`PROJECT_MAP.md`、`src/record-core.js`、`src/app-settings.js` 存储键、`scripts/sql/*`、`licenses/`、`.github/workflows/android-release.yml`、`origin/easy-pro-android:android-app/{config.xml,MainActivity.java}` | 完成 |
| 建立独立分支 | `dev/easy-pro-rebuild`（基于 `origin/main` `444c689`），工作树 `/tmp/easy-pro-rebuild` |

**未执行（受红线或环境限制）**：任何生产 Supabase 变更、任何 `main`/`gh-pages` 写入、任何签名密钥操作、任何真机验证、任何合并或发布。
