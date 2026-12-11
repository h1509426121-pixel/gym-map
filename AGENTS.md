# Easy Pro 重建分支（rebuild/opengym-base）工作规则

本分支以 openGym v1.4.6 为底座重建 Easy Pro。**原 Easy Pro 仓库的 main / gh-pages 保持不动**，随时可回退。

## 许可与素材（不可协商）

1. 本分支整体为 **AGPL-3.0-or-later**。保留 `LICENSE`、`NOTICE.md`、`UPSTREAM.md`，任何分发都要能拿到源码。
2. **禁止**引入或构建 `catalogue/media/still`、`catalogue/media/clip`（Gym visual 专有授权，第三方无权复用）。禁止调用 `scripts/catalogue/stage-media.mjs`；`npm run build:mobile:upstream-media` 必须保持失败。
3. 人体轮廓 `frontend/src/lib/body-paths.js` 为 MIT（MuscleMap），保留署名。
4. 新增第三方依赖前必须核对许可（AGPL 兼容清单：MIT / Apache-2.0 / ISC / BSD 可用；GPL/AGPL 需评估；闭源素材禁止）。

## 数据与生产安全

1. 不修改原仓库 main、gh-pages、发布流程与生产 Supabase 结构。
2. 不删除、不改写历史数据；迁移只做「读旧 → 写新」，旧表保持可回滚。
3. 不打印、不提交任何密钥、签名材料、账户凭据；Android 签名沿用原密钥（GitHub 环境 secret），仓库内不得出现 keystore。
4. 未知值保持 null/缺省；零只在明确已知时写入；不得臆造健康数据或训练记录。

## 产品不变量（来自所有者）

1. 底部固定三个一级入口：**恢复 → 训练 → 数据**；设置为独立全屏页。禁止新旧导航并存。
2. 场馆地图必须支持 JSON 导入生成、SVG/图片底图、器械↔动作↔记录关联、编辑、导出、分享；不是静态图。
3. 训练计划导入必须先完整预览，并提供「新增 / 替换」两种真实可用操作；替换前保护旧计划；**绝不写历史训练记录**。
4. 人体模型用 openGym 矢量几何，正反面一致、肌群边界清楚、热区准确、恢复三态正确；改动必须做真实页面截图验收（至少三轮）。
5. 保留小米健康专项字段与来源标记；保留账户隔离与训练搭子；保留跨设备回收站（恢复生成新 ID、永久删除需确认、不自动过期）。
6. 冲突：能无损合并的自动处理；无法无损解决时**保留双方版本**交用户处理；不得静默覆盖；冲突不得无限自动重试。

## 开发纪律

1. 先读 `docs/REBUILD_PLAN.md` 与 `UPSTREAM.md`，再改代码。
2. 每项改动单独提交，提交信息写清范围与验证结果。
3. 阶段推进：先本地构建与测试，再提交；**未经授权不合并、不发布、不推送 main/gh-pages**。
4. 不用「测试通过」代替真机/真实功能验收；Android 覆盖升级必须 OPPO 真机验证。
5. 不重复做没有新增价值的全项目审计；已验证模块不重复开发。
