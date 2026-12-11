# Easy Pro 重建 · 阶段二：建立独立新底座（进行中）

- 分支：`dev/easy-pro-rebuild`（基于 `origin/main` `444c689`；旧 `main` / `gh-pages` 未改动）
- 底座目录：`app/`（openGym `v1.4.6` 快照，来源与排除清单见 `app/UPSTREAM.md`）
- 红线遵守：未改动 `.github/workflows/`、未合并、未发布、未触碰生产 Supabase、未触碰签名密钥

## 1. 本阶段已完成

| 动作 | 结果 |
|---|---|
| 建立独立分支与工作树 | `dev/easy-pro-rebuild` @ `/tmp/easy-pro-rebuild` |
| 落盘阶段一审计与方案 | `docs/rebuild/PHASE1_AUDIT.md`（提交 `4410f2a`） |
| vendored openGym 底座到 `app/` | 121 MB（`frontend` 66 MB、`catalogue` JSON 54 MB、`scripts` 676 KB、`api/coach/core` 976 KB）；**不含** `catalogue/media`、openGym 的 `api/` 服务端、其 CI/部署文件、`website`、`docs`、`mcp`、`helm`、`kubernetes`、`watch-zepp` |
| 保留许可证与声明 | `app/LICENSE`（AGPL-3.0）、`app/NOTICE.md`（含 MuscleMap MIT 与 Gym visual 声明）原样保留 |
| 底座依赖安装 | `app/frontend: npm ci` → 257 包，成功 |
| 底座生产构建 | `npm run build` → **✓ built in 6.00s**，`dist` 44 MB |
| 底座真实运行 | `vite preview` 本地服务：`/` HTTP 200（12816 B）、主包 `/assets/index-*.js` HTTP 200（612686 B）、`/manifest.webmanifest` HTTP 200；验证后已停止服务 |
| 上游全量单测（克隆副本中） | `vitest run`：**961/962 个测试文件通过，10895 通过 / 5 失败**，耗时 794 s。失败全部在 `src/views/settings-pages.test.jsx`（“the search lands on a row › … every row on a page is in the search”，5 个变体）。**本次未修改任何 openGym 源码**，该失败是上游基线现状，需在阶段二收尾时定位（环境相关或上游真实缺陷） |

## 2. 与上游的差异（当前）

- 仅新增 `app/UPSTREAM.md`（来源、排除项、许可证义务、同步策略）；**未修改任何 openGym 源码**。
- 未引入任何旧 Easy Pro 代码；旧应用（`src/`、`dist/`、`tests/`、`ops/`）在本分支上保持原样，作为迁移期参考与回滚路径。

## 3. 阶段二剩余事项

1. 定位 `src/views/settings-pages.test.jsx` 的 5 个失败（设置搜索「每页每一行都在搜索结果中」）：确认是本机环境（时区/语言/无头浏览器）导致，还是上游真实缺陷；若是后者，决定是吸收上游修复还是在新底座中改写该行为。
2. 底座瘦身（阶段三开始时执行，并各自单独提交）：
   - 移除 AI 教练（`api/coach/core` + `lib/coach-local.js` 等）与其对拍测试；
   - 移除社区共享库、赛季主题、排行榜/挑战等与 Easy Pro 定位无关的模块；
   - 关闭/移除 openGym 部署相关脚本引用。
3. 应用身份：包名、显示名、图标、默认语言与主题需按 Easy Pro 决定（包名与签名见阶段一 §6，**保持 `io.github.h1509426121pixel.easypro` 与既有签名密钥**）。
4. 三项决策已于 2026-12-12 确认并记录在 `docs/rebuild/DECISIONS.md`：动作媒体**不随产品分发**、后端采用 **Supabase 单库 + openGym 同步引擎**、仓库拓扑**继续在 `gym-map` 独立分支内推进**。

## 4. 本阶段未执行

- 未合并、未发布、未创建 PR、未改动 `main` / `gh-pages` / `.github/workflows/`；
- 未执行任何生产数据库变更、签名操作或真机验证。
