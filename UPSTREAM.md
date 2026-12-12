# 上游来源与导入边界（Easy Pro 重建底座）

本分支 `rebuild/opengym-base` 的代码树来自 openGym，Easy Pro 在其之上重建产品。
本文件记录**来源、版本、许可与排除项**，任何后续同步上游都必须先读这里。

## 来源

| 项目 | 值 |
|---|---|
| 上游仓库 | https://github.com/DuarteSantos8/openGym |
| 上游提交 | `97f0c91925106f505838e22e7cdc9ce49a323deb`（2026-11-30，v1.4.6） |
| 上游许可 | GNU AGPL v3.0（`LICENSE`），带 App Store 分发例外（`NOTICE.md`） |
| 导入方式 | `git clone --depth 1` 后按下方排除清单拷贝，**未保留上游 git 历史** |
| 导入日期 | 2026-12-12 |

## 许可结论（必须随产品保留）

- 本分支整体为 **AGPL-3.0-or-later**。分发、部署为网络服务或分发 APK/网页，都必须按 AGPL 提供对应源码并保留 `LICENSE` 与 `NOTICE.md`。
- 人体模型轮廓 `frontend/src/lib/body-paths.js` 派生自 **MuscleMap（MIT，© Melih Colpan）**，可继续使用，署名声明见 `NOTICE.md`。
- 动作文本：`textSource: "exercisedb"` 的 1,322 条来自 ExerciseDB v1（MIT，© Hasan Emir Yıldırım）；其余 4,310 条为 openGym 自写（AGPL）。
- 第三方库：`lean-qr`（MIT）、`jsQR`（Apache-2.0）、`@capacitor-mlkit/barcode-scanning`（Apache-2.0）、Garmin Connect IQ SDK（闭源，构建时拉取，不入库）。

## 已排除内容与理由

| 排除项 | 理由 |
|---|---|
| `catalogue/media/still/`、`catalogue/media/clip/`（216 MB） | Gym visual 授权仅限 openGym 使用，**第三方无权复用、提取或再分发**；Easy Pro 不得携带。`catalogue/media/NOTICE.md` 保留作为警示。 |
| `frontend/dist/`、`frontend/dist-demo/`、`node_modules/` | 构建产物与依赖，不入库。 |
| `.github/` | 上游 CI 会向 openGym 自己的 Pages / GHCR / GitLab 镜像发布，**绝不能带入 Easy Pro 仓库**；Easy Pro 需自建工作流。 |
| `.gitlab/`、`.gitlab-ci.yml`、`.coderabbit.yaml`、`renovate.json` | 上游镜像 CI 与机器人配置，与 Easy Pro 无关且有误发布风险。 |
| `web/`、`docker-compose.yml` | 自托管镜像会拷贝 `catalogue/media`，与上面的许可禁止冲突；Easy Pro 走 GitHub Pages + Supabase。 |
| `website/`、`assets/` | openGym 官网与宣传素材。 |
| `helm/`、`kubernetes/`、`cloudflare/`、`contrib/` | 上游部署选项，Easy Pro 不使用。 |

## 导入后的修正（2026-12-13）

首次导入（`3f28c2f`）实际仍带有 `.gitlab/`、`.gitlab-ci.yml`、`.coderabbit.yaml`、`renovate.json` 四个上游 CI / 机器人配置，与上表的排除声明不符。它们已从本分支删除：仓库内不再有任何上游 CI 配置，Easy Pro 的发布流程必须自行建立，**不会**再向上游的 GitLab、镜像或机器人触发任何任务。

## 仍然保留但**禁止执行**的脚本

- `scripts/catalogue/stage-media.mjs`：会把授权媒体拷进构建产物。Easy Pro 的任何构建都不得调用它（`frontend/package.json` 的 `build:mobile` 已在本分支改为不调用）。
- `scripts/android/build-release.sh`、`scripts/ios/finish-ipa.sh`：上游发布脚本，引用上游包名与签名流程，Easy Pro 必须改写后才能使用。

## 同步上游的做法

1. 在临时目录 `git clone` 上游，checkout 目标 tag。
2. 仅同步本文件未排除的路径；**永远不要**同步 `catalogue/media/still|clip`。
3. 同步后必须重跑 `frontend` 的 `npm test` 与 `npm run build`，并核对本分支的 Easy Pro 定制点清单（见 `docs/REBUILD_PLAN.md` 第 9 节）。
