# Easy Pro 重建 · 已确认决策记录

确认时间：2026-12-12（由项目所有者在阶段一结束后确认，三项均采纳推荐方案）

## D1 动作图片/动画：**不随产品分发**

- 事实依据：openGym 的动作静帧与动画来自 Gym visual，授权仅限 openGym 使用，**不在 AGPL-3.0 之内**；仓库内 `catalogue/media` 与 `scripts/catalogue/stage-media.mjs` 的注释也写明该限制。
- 决定：新 Easy Pro **不打包、不分发**任何 Gym visual 媒体；动作展示以文字说明、肌群映射与人体模型为主，用户可上传自己的图片/视频。
- 已落地：底座快照 `app/` 已排除 `catalogue/media`（269 MB）。
- 后续要求：
  - 阶段三必须**真实页面验证**「无媒体」时动作卡片、动作详情、动作库列表的降级表现（底座 `Media.jsx` / `CustomMedia.jsx` 已有 `onError` 回退，但需要实测确认不是空白框）。
  - 构建与发布脚本不得调用 `scripts/catalogue/stage-media.mjs`、`media-hashes.mjs`、`check-media.mjs`（这些脚本依赖被排除的媒体目录）。
  - 若将来改变主意，必须先取得 gymvisual.com 的独立授权或严格满足「非商业分支原样保留并附声明」的条件，并重新评估许可证义务。

## D2 后端形态：**Supabase 单库 + openGym 同步引擎**

- 决定：
  - 数据库：沿用现有 Supabase Postgres，新增 `easy_v2_state(owner_id, rev, doc jsonb, updated_at)` + RLS（每账户一行文档）。
  - 同步引擎：采用 openGym 的「单文档 + revision + 字段级合并」（`lib/sync-merge.js`），服务端适配层实现 `GET /api/data`、`PUT /api/data`（`baseRev` 不符返回 409 + 当前文档）、`GET /api/data/rev`；媒体走 Supabase Storage。
  - 账户：沿用 Supabase Auth 与 Easy Pro 账户界面；前端以 Supabase JWT 作为 bearer token 接入 openGym 的 `setRemoteAuth`。
  - 健康：保留 `public.health_body_measurements` / `health_daily_summary` 与 Python 采集（`service_role` 写入）；读取从「单例 + 健康口令」改为账户绑定 RPC。
- 明确**不采用**：openGym 的 Node 服务、passkey、社区共享库、AI 教练、webhook、watch relay、MCP。
- 后续要求：
  - 在 openGym 合并之上补 Easy Pro 语义：无法证明无损时保留双方版本交用户处理、不得静默覆盖、冲突不得无限重试、跨设备回收站（恢复生成新 ID、不自动过期、永久删除需确认、删除不得复活）。
  - 切换窗口内旧客户端兼容方案必须先写清楚（旧表只读/可写、旧应用行为、兜底转换）。

## D3 仓库拓扑：**继续在 `gym-map` 独立分支内推进**

- 决定：新底座放在 `dev/easy-pro-rebuild` 分支的 `app/` 目录；旧 `main` / `gh-pages` 与 3.13.0 稳定版保持不动，随时可恢复。
- 已落地：分支已推送，提交 `4410f2a`（阶段一文档）、`b6216a9`（底座快照 + 阶段二记录）。
- 后续要求：
  - 不创建新仓库、不 fork、不改动 `.github/workflows/`（新底座 CI 需单独授权后设计）。
  - 迁移期保留旧应用源码作为参考与回滚路径；阶段五逐项证明后再淘汰。

## 仍然待办（非决策项，属设备/生产验收）

1. 真实小米账号授权与读取（凭据在私有仓库 `mi-health-sync` 的 GitHub Secrets；`pass token` 过期需人工重新授权）。
2. OPPO 真机：旧 APK 覆盖升级、离线启动、数据完整性、签名一致性。
3. 生产库执行任何迁移或读取路径切换（需管理员授权，先在副本演练）。
4. 旧 APK 签名密钥在新流水线中的使用（不得暴露密钥）。
