# 后续任务（可直接执行）

本文件只放**下一棒**要做的事：每条都写清做什么、在哪个文件、怎么验证。
已经完成并合入主线的部分不在这里（见 `docs/EASY_PRO_TASKS.md`）。

## 必须由所有者先做（外部授权）

1. **部署代记投递契约**：`scripts/sql/easy_v2_partner_records.sql`
   - 演练库演练、冲突测试、回滚演练已完成（`node scripts/rehearse-staged-sql.mjs`，第二十九刀）；剩下管理员评审 → 独立备份 → 执行。
   - 授权按**已部署**的结构判断：`easy_private.partner_grants(subject_id, recorder_id)` + `easy_private.can_record`。
     文件开头的校验块会核对这两列与这个函数是否存在，没有就**直接报错**，不会按错的结构执行。
   - 回滚会丢掉主人还没拉走的代记记录，执行前先备份。
   - 未部署时：关系接口照常可用，代记记录只会留在本机待发箱（界面如实显示「还没送达」）。
2. **部署文档同步契约**：`scripts/sql/easy_v2_doc_sync.sql`（新数据云同步；未部署前新数据只在本机）。
   - 同样已完成隔离演练；执行后先推一份接近上限的文档，确认网关不会在 8MB 之前拒绝。回滚会丢掉部署后写入的文档。
3. **登记账户与健康数据集绑定**（`easy_private.health_device_access`），否则账户读不到设备数据。

## 普通模型可以接续的任务

1. **双人训练条的真实页面验收**（上一棒的环境没有可用的 Chromium，只做了单测与构建；本机有 Chromium，可直接做）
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
6. **`src/App.workout-tabbar.test.jsx` 收尾时的环境性错误**（2026-12-13 全量单测里出现，与第二十九刀的改动无关：把改动 stash 掉、去掉根目录依赖后同样出现）
   - 现象：3 个用例全部通过，但用例结束后 React 才报「A suspended resource finished loading inside a test, but the event was not wrapped in act(...)」，
     vitest 在关闭 worker 时正好有一条控制台消息没发完，于是整次运行以 `EnvironmentTeardownError` 退出（退出码 1）。
   - 另一条线同一份代码的全量运行是 0 失败，所以它跟机器状态 / 时序有关，不是断言失败。
   - 做法：在这个用例里等挂起的资源加载完再结束（`await act(...)`），或把它的控制台输出在收尾前清掉；改完用
     `npx vitest run src/App.workout-tabbar.test.jsx` 单跑确认退出码为 0。
7. **同步途中会话失效后的网络失败（待核实，2026-12-13 只读复核 `e872e7e`）**
   - 现状：`easy-account.js` 的 `recoverSession()` 在 `client.restore()` 抛错（网络失败也是抛错）时按「恢复不了」处理，
     立刻把账户副本存好并回到本机模式；而启动恢复（`restoreAccount`）遇网络失败会等 30 秒或联网时重试。两条路不一致。
   - 影响判断：数据不丢（账户副本先存好），但会话过期后恰好断网会被直接退回本机模式，需要重新登录。
   - 做法：确认这是不是有意的取舍；若不是，让 `recoverSession` 在网络失败时也走重试而不是回本机。不要在没有真实复现前改这段。

## 不要做的事

- 不要为了搭子引入共享账户、重复训练人档案或旧共享房间。
- 不要让代记走匿名接口或绕过服务端授权校验。
- 不要给搭子开放身体数据、健康数据、营养、设备数据的读取。
- 不要加聊天、排行榜、好友广场、多人社交。
- 不要在替代能力完成并验收前发布。
