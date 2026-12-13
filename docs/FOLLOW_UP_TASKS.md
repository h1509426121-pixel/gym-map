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

1. **双人训练条的真实页面验收**（已完成：另一条线在 `32c1c65` 做了一份，本会话在第三十刀做了一份）
   - 做法：正式构建 + `vite preview`，390×844，账户请求全部本地拦截（`easy-phone-auth` / `auth/v1/*` / `rest/v1/rpc/easy_v2_*` 回假数据，不碰生产）；
     开双人训练 → 自由训练 → 选动作 → 记搭子的一组 → 立即投递 → 结束训练。
   - 结果（第三十刀）：22 项全过——搭子卡片按已部署接口的两个方向显示、双人条收起与展开都不盖住训练页的按钮、没有动作时如实提示且按钮不可点、
     待发箱 / 单独计时 / 轮换 / 上次代记、服务端没部署时如实说「保存在本机」、结束训练自动退出、无控制台错误。
     截图 `docs/rebuild-evidence/easy-account-partner-directions-390.png`、`easy-duo-bar-offset-390.png`（另一条线的截图是 `easy-{entry,duo-bar,duo-bar-recorded}-390.png`）。
     验收脚本在系统临时目录（`gen4-duo.mjs`），没有入库。
2. **我自己的组记完时也触发轮换与计时**（已接上）
   - 调用点：`frontend/src/views/Workout.jsx` 里「这一组是新进度」之后（`useDuo.getState().noteMySet({ restSec })`）。
   - 约束：只有双人会话开启时才有作用；个人训练不受影响（`noteMySet` 内部先看会话）。
   - 待真实页面验收：第三十刀只点到了**搭子一侧**的记组与轮换；我自己这一侧的组在浏览器里触发 `noteMySet` 的表现还没有点到。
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
8. **底座 `66e55c2` 带来的 10 个失败用例**（2026-12-13 全量单测实测；变基前是 0 失败，全部来自另一条线刚合入的两个提交，本刀没有动这些文件）
   - **身体数据页把数值渲染成了 `–`**（`src/views/Measurements.units.test.jsx` 1 个、`Measurements.unitless.test.jsx` 1 个）：
     期望 `40.5 %` / `8`，实际是 `–`。`66e55c2` 改了 `Measurements.jsx` 与 `lib/weigh-ins.js`。这是用户能直接看到的问题，优先处理：
     先在真实页面上确认自定义测量值是否真的显示不出来，再决定是修 `Measurements.jsx` 还是更新用例。
   - **设置搜索缺了隐私页的三行**（`src/views/settings-pages.test.jsx` 6 个）：`privacy: 登录与密码`、`privacy: 小米健康授权`、`privacy: 备份个人数据`
     不在搜索索引里。`66e55c2` 改了 `views/settings-pages.js` 与 `views/Settings.jsx`。
   - **更新检测的两个补丁版本用例**（`src/lib/update.test.js` 2 个）：`frontend/package.json` 的版本号改成了 `3.16.8-dev`，
     用例用 `__APP_VERSION__.split('+')[0].split('.').map(Number)` 取补丁位，`Number('8-dev')` 是 NaN，补丁版本比较因此失真。
     做法：版本号保留 `-dev` 的话，让 `compareSemver` 与用例都按 semver 规则先去掉预发布后缀再比数字。

## 不要做的事

- 不要为了搭子引入共享账户、重复训练人档案或旧共享房间。
- 不要让代记走匿名接口或绕过服务端授权校验。
- 不要给搭子开放身体数据、健康数据、营养、设备数据的读取。
- 不要加聊天、排行榜、好友广场、多人社交。
- 不要在替代能力完成并验收前发布。
