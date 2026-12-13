# 后续任务（可直接执行）

本文件只放**下一棒**要做的事：每条都写清做什么、在哪个文件、怎么验证。
已经完成并合入主线的部分不在这里（见 `docs/EASY_PRO_TASKS.md`）。

## 必须由所有者先做（外部授权）

0. **先做生产数据库的独立备份**（三份契约部署前的共同前置）：`SUPABASE_DB_URL='postgresql://postgres:<密码>@db.<ref>.supabase.co:5432/postgres' node ops/prod-backup.mjs --out "$HOME/easy-pro-backup-$(date +%Y%m%d-%H%M)"`
   - 工具与自验证结果见 `docs/PROD_BACKUP.md`；备份目录必须在仓库之外，脚本会拒绝仓库内的路径与连接池地址。
   - 跑完看 `verify.json`：四份文件、SHA-256、清单、恢复进隔离 PostgreSQL 后逐表一致。
   - **整集群恢复没有验证过**（`auth` / `storage` / 扩展）：如果部署前要做这一步，需要一个 Supabase 隔离项目。
   - 复查 `manifest.json` 的行数（尤其 `public.gym_items` 339 行、账户数）与预期一致，再进入部署。
1. **部署代记投递契约**：`scripts/sql/easy_v2_partner_records.sql`
   - 隔离演练 110 项全过（2026-12-13，含并发与游标）；剩下管理员评审 → 独立备份 → 执行。
   - 授权按**已部署**的结构判断：`easy_private.partner_grants(subject_id, recorder_id)` + `easy_private.can_record`。
     文件开头的校验块会核对这两列与这个函数是否存在，没有就**直接报错**，不会按错的结构执行。
   - **本轮改过投递函数**：投递前按 `user_id` 顺序锁住主人与代记人的账户行并复查授权。评审时请确认这把锁与
     `easy_v2_doc_push`（只锁自己）、`easy_v2_partner_set`（锁自己）、邀请 / 确认 / 解除绑定（按 `user_id` 顺序锁两个）
     的加锁顺序一致——按 `user_id` 排序不会死锁；如需更保守，可让 `easy_v2_partner_set` 也按同样顺序锁两个账户。
   - 回滚会丢掉主人还没拉走的代记记录，执行前先备份。
   - 未部署时：关系接口照常可用，代记记录只会留在本机待发箱（界面如实显示「还没送达」）。
2. **部署文档同步契约**：`scripts/sql/easy_v2_doc_sync.sql`（新数据云同步；未部署前新数据只在本机）。
   - 同样已完成隔离演练；执行后先推一份接近上限的文档，确认网关不会在 8MB 之前拒绝。回滚会丢掉部署后写入的文档。
3. **登记账户与健康数据集绑定**（`easy_private.health_device_access`），否则账户读不到设备数据。
4. **决定邀请枚举面怎么办**：按账号邀请仍然能被用来判断「某个数字账号有没有注册」（`easy-phone-auth` 已部署，
   它只对真实账号有结果）。本轮已经去掉返回体里的显示名、加上 24 小时 10 条与对方 5 条待确认的限额，
   但「存在 / 不存在」这个差别没有消除。要不要彻底关掉属产品取舍。

## 普通模型可以接续的任务

1. **双人训练条的真实页面验收**（已完成：另一条线在 `32c1c65` 做了一份，本会话在第三十刀做了一份）
   - 做法：正式构建 + `vite preview`，390×844，账户请求全部本地拦截（`easy-phone-auth` / `auth/v1/*` / `rest/v1/rpc/easy_v2_*` 回假数据，不碰生产）；
     开双人训练 → 自由训练 → 选动作 → 记搭子的一组 → 立即投递 → 结束训练。
   - 结果（第三十刀）：22 项全过——搭子卡片按已部署接口的两个方向显示、双人条收起与展开都不盖住训练页的按钮、没有动作时如实提示且按钮不可点、
     待发箱 / 单独计时 / 轮换 / 上次代记、服务端没部署时如实说「保存在本机」、结束训练自动退出、无控制台错误。
     截图 `docs/rebuild-evidence/easy-account-partner-directions-390.png`、`easy-duo-bar-offset-390.png`（另一条线的截图是 `easy-{entry,duo-bar,duo-bar-recorded}-390.png`）。
     验收脚本在系统临时目录（`gen4-duo.mjs`），没有入库。
   - 仍然不算「真实账户验收」：账号请求是本地拦截的假数据。两个真实账户之间的代记与授权仍待所有者验证。
2. **我自己的组记完时也触发轮换与计时**（已接上，并已页面验收）
   - 调用点：`frontend/src/views/Workout.jsx` 里「这一组是新进度」之后（`useDuo.getState().noteMySet({ restSec })`）。
   - 约束：只有双人会话开启时才有作用；个人训练不受影响（`noteMySet` 内部先看会话）。
   - 页面验收（2026-12-13，390×844，账户请求本地拦截）：在训练页点组行上的「第 N 组完成」（`.setrow .chk`）→ 双人条立刻显示「我 休息 90s · 玉 可以练」并轮换到「现在轮到 玉」，搭子的重量 / 次数输入出现；无控制台错误。
3. **搭子相关界面的多语言**
   - `frontend/src/views/EasyAccount.jsx`（搭子卡片）与 `frontend/src/components/EasyDuoBar.jsx` 目前是中文硬编码；
     要进 26 个语言包时走 `scripts/check-locales` 的同一套键。
   - 本轮已经照这套做法把隐私与安全页的四个键补进全部 26 个语言包（可作样板）。
4. **主人一侧并入后的呈现**
   - 现在别人代记的记录会并成一次名为「双人训练」的训练（`mergePartnerRecords`），每组带 `pid`（记录 id）与 `by`（代记人）。
   - 待产品确认：主人自己同一天也练了同名动作时，是保留两条独立训练，还是合并成一条（当前是两条，互不覆盖）。
5. **按数字账号直接邀请**（已写成 staged 契约，**未部署**）
   - 契约：`scripts/sql/easy_v2_partner_link.sql`（按账号邀请 + 一次解除绑定），客户端 `lib/easy-partner.js`、`store/useDuo.js`、
     账户页界面都已接上；隔离演练三份契约共 103 项全过。
   - 账号 → 登录邮箱由已部署的 `easy-phone-auth` 解析（HMAC 映射），服务端按邮箱找对方，不把邮箱返回给任何人；
     对方确认后写入与已部署 accept 完全相同的一行授权。
   - 剩下的是所有者评审、备份、执行，以及真实账户下的页面验收（见 `docs/EASY_PRO_TASKS.md` §7 第 9 条）。
6. **`src/App.workout-tabbar.test.jsx` 收尾时的环境性错误**（已修，第三十一刀）
   - 现象：3 个用例全部通过，但用例结束后 React 才报「A suspended resource finished loading inside a test, but the event was not wrapped in act(...)」，
     vitest 在关闭 worker 时正好有一条控制台消息没发完，于是整次运行以 `EnvironmentTeardownError` 退出（退出码 1）。
   - 单跑不复现，全量运行里会出现。做法：`afterEach` 先 `await act(async () => {})` 让还在加载的懒加载视图落地，再卸载。
7. **同步途中会话失效后的网络失败（已核对，2026-12-13 第二轮逐行复核 `easy-account.js`）**
   - 现状：`recoverSession()` 在 `client.restore()` 抛网络类错误（`NETWORK` / status 0 / 429 / 5xx）时 `stopSync()` 并
     `scheduleRestoreRetry(recoverSession)`，**不会**立刻回本机；只有恢复出的账户不匹配、一分钟内反复失效或持久化失败才
     `backToLocal()`。启动恢复 `restoreAccount()` 走同一条重试路。两条路一致，这一项关掉。
8. **底座 `66e55c2` 带来的失败用例**（2026-12-13 全量单测实测；全部来自上一轮的两个提交）
   - **设置搜索缺了隐私页的三行**（`src/views/settings-pages.test.jsx` 6 个）：**本轮已修**——三行进了搜索索引，
     四个语言键补进全部 26 个语言包，该文件 50/50 通过。
   - **身体数据页把数值渲染成了 `–`**（`src/views/Measurements.units.test.jsx` 1 个、`Measurements.unitless.test.jsx` 1 个）：
     期望 `40.5 %` / `8`，实际是 `–`。**本轮已修**——默认指标改成体重后，`available` 的第一项是合成的 `bodyweight`，
     原来的 `field` 取到了它，`measurementSeries` 于是读不到任何值；现在按 key 精确取字段，自定义测量值恢复显示。
   - **更新检测的两个补丁版本用例**（`src/lib/update.test.js` 2 个）：**本轮已修**——`compareSemver` 原来只去掉构建元数据（`+…`），
     预发布后缀（`-dev`）会把补丁位读成 NaN（当作 0）；现在两边都先去掉预发布后缀再比数字，版本号可以继续带 `-dev`。
     用例里两处「按运行版本取数字」和「标签原样回显」的期望同步改成按标签自身的数字算，56/56 通过。
9. **设置首页的回归用例要跟着改**（本轮新增）
   - `views/settings-pages.test.jsx` 里新增了「Easy Pro 设置首页」用例；Easy Pro 的根分类在 `views/settings-pages.js`
     的 `EASY_ROOT_GROUPS`，改分类时连同这条用例一起改。

## 不要做的事

- 不要为了搭子引入共享账户、重复训练人档案或旧共享房间。
- 不要让代记走匿名接口或绕过服务端授权校验。
- 不要给搭子开放身体数据、健康数据、营养、设备数据的读取。
- 不要加聊天、排行榜、好友广场、多人社交。
- 不要在替代能力完成并验收前发布。
