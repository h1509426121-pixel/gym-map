# openGym 底座来源与差异记录（vendored base）

本目录是 Easy Pro 新底座的**初始快照**，来自 openGym 上游，未做任何源码修改。

| 项 | 值 |
|---|---|
| 上游仓库 | https://github.com/DuarteSantos8/openGym |
| 上游提交 | `97f0c91925106f505838e22e7cdc9ce49a323deb`（tag `v1.4.6`，2026-11-30 13:51 +0100） |
| 快照时间 | 2026-12-12 |
| 上游许可证 | **GNU AGPL v3.0**（`LICENSE`），第三方声明见 `NOTICE.md` |
| 本目录许可证 | 与上游一致（AGPL-3.0-or-later）；Easy Pro 自有代码并入后整体仍为 AGPL-3.0 |

## 已包含

- `frontend/`：React 19 + Vite + Zustand + Capacitor 应用全部源码、测试、`android/` 与 `ios/` 原生壳（含 Health Connect / Apple Health / 手表 / 小组件插件）
- `catalogue/exercises`、`catalogue/i18n`、`catalogue/browse`、`catalogue/README.md`：动作数据库与翻译（**不含媒体**）
- `scripts/`：构建与发布辅助脚本（含 `scripts/catalogue/*`）
- `api/coach/core/`：仅前端 `lib/coach-local.js` 在构建期直接 import 的那部分（见下方「后续移除」）
- `routines/`、`package.json`、`package-lock.json`、`CHANGELOG.md`、`README.md`、`CLAUDE.md`、`CONTRIBUTING.md`、`CLA.md`、`SECURITY.md`、`ROADMAP.md`
- 许可证与声明：`LICENSE`、`NOTICE.md`

## 有意排除（及原因）

| 排除项 | 原因 |
|---|---|
| `catalogue/media/`（6554 webp + 6554 mp4，269 MB） | **Gym visual 授权仅限 openGym 使用**，不在 AGPL 内；是否随 Easy Pro 分发属待决策项，默认不分发 |
| `api/`（除 `api/coach/core`） | 新架构不采用 openGym 的 Node 服务（账户、同步存储、社区、教练、webhook、watch relay 均不引入） |
| `web/`、`docker-compose.yml`、`.env.example` | 同上，避免出现第二条部署路径 |
| `.github/`、`.gitlab*`、`.coderabbit.yaml`、`.dockerignore` | 不改动本仓库的 CI/发布配置；新底座的 CI 另行设计并需授权 |
| `website/`、`docs/`、`mcp/`、`helm/`、`kubernetes/`、`cloudflare/`、`fastlane/`、`watch-zepp/`、`assets/`、`contrib/` | 与新底座运行无关，减少维护面 |

## 后续移除（阶段三）

- `api/coach/core/` 与前端 `lib/coach-local.js` 等 AI 教练相关模块：产品定位不包含 AI 教练；移除后需同步删除 `lib/coach-parity.test.js` 等对拍测试。
- 社区共享库（`/api/shared` 相关前端代码）、赛季主题、排行榜/挑战等与 Easy Pro 定位无关的模块。

## 与上游同步

- 上游为主动维护的高频项目（2026-12-11 仍有推送，开放 PR 至 #1971）。本目录是**分叉快照**，不自动跟随上游。
- 需要吸收上游修复时：以 `git remote add upstream https://github.com/DuarteSantos8/openGym` 拉取，再**人工挑选**提交；本目录已改动的文件（导航、设计 token、同步冲突层、回收站、小米健康、本机多人、搭子、场馆地图、计划导入）需要人工合并。
- 上游同步语义的任何变化（`lib/sync-merge.js` / `api/sync-stamps.js`）必须与本仓库的冲突层一起评审。

## 许可证义务提示

- 本目录及其派生作品须以 AGPL-3.0 发布，保留 `LICENSE` 与 `NOTICE.md`。
- 动作媒体若将来纳入，必须先取得 gymvisual.com 的独立授权，或严格满足「非商业分支原样保留并附声明」的条件。
- 人体轮廓几何来自 MuscleMap（MIT），`NOTICE.md` 已保留其声明。
