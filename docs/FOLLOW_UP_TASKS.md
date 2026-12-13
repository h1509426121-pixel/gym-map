# 后续任务（可直接执行）

本文件只放**下一棒**要做的事：每条都写清做什么、在哪个文件、怎么验证。
已经完成并合入主线的部分不在这里（见 `docs/EASY_PRO_TASKS.md`）。

## 必须由所有者先做（外部授权）

1. **部署代记投递契约**：`scripts/sql/easy_v2_partner_records.sql`
   - 前置：管理员评审 → 独立备份 → 演练库演练 → 冲突测试 → 回滚演练。
   - 文件开头的校验块会检查 `easy_private.partner_grants` 是否有 `owner_id / partner_id / allow` 三列；
     没有就**直接报错**，不会按错的结构执行。执行前请先核对这张表的真实列名与语义。
   - 未部署时：关系接口照常可用，代记记录只会留在本机待发箱（界面如实显示「还没送达」）。
2. **部署文档同步契约**：`scripts/sql/easy_v2_doc_sync.sql`（新数据云同步；未部署前新数据只在本机）。
3. **登记账户与健康数据集绑定**（`easy_private.health_device_access`），否则账户读不到设备数据。

## 普通模型可以接续的任务

1. **双人训练条的真实页面验收**（本环境没有可用的 Chromium，只做了单测与构建）
   - 代码：`frontend/src/components/EasyDuoBar.jsx`（挂载点 `frontend/src/App.jsx` 里 `duoOn && <EasyDuoBar />`）。
   - 做法：演示构建，390×844 与 1280×900，开双人训练 → 记录搭子的一组 → 看轮换与两个独立的休息计时 →
     结束训练后确认自动退出双人模式；截图存 `docs/rebuild-evidence/`。
   - 验收：无控制台错误、无横向溢出、触控目标 ≥ 44px、不遮挡训练页的记组按钮。
2. **我自己的组记完时也触发轮换与计时**
   - 现状：只有搭子的组会走 `useDuo.getState().noteMySet()` 之外的路（搭子的组在双人条里记）；
     我自己的组仍走现有训练流程，**还没有**接上「记完 → 给我计时 → 自动轮换」。
   - 位置：`frontend/src/store/useDuo.js` 的 `noteMySet`；调用点应在训练页「记完一组」之后
     （`frontend/src/views/Workout.jsx` 里组完成 / 休息开始的路径，或 store 里对应的动作）。
   - 约束：只在双人会话开启时调用；不影响个人训练。
3. **搭子相关界面的多语言**
   - `frontend/src/views/EasyAccount.jsx`（搭子卡片）与 `frontend/src/components/EasyDuoBar.jsx` 目前是中文硬编码；
     要进 26 个语言包时走 `scripts/check-locales` 的同一套键。
4. **主人一侧并入后的呈现**
   - 现在别人代记的记录会并成一次名为「双人训练」的训练（`mergePartnerRecords`），每组带 `pid`（记录 id）与 `by`（代记人）。
   - 待产品确认：主人自己同一天也练了同名动作时，是保留两条独立训练，还是合并成一条（当前是两条，互不覆盖）。
5. **按数字账号直接邀请**
   - 现状：复用已部署的邀请码流程（`easy_v2_partner_invite` / `easy_v2_partner_accept`），邀请码在两个账户之间传递。
   - 若产品坚持「输入对方数字账号直接邀请」，需要新的服务端接口（账号 → user_id 的解析在 Edge Function 的 HMAC 映射里），
     属 staged 变更，不要在客户端绕过去。

## 不要做的事

- 不要为了搭子引入共享账户、重复训练人档案或旧共享房间。
- 不要让代记走匿名接口或绕过服务端授权校验。
- 不要给搭子开放身体数据、健康数据、营养、设备数据的读取。
- 不要加聊天、排行榜、好友广场、多人社交。
- 不要在替代能力完成并验收前发布。
