# Easy Pro 账户与隐私升级：发布门禁

状态：开发分支，不能合并或部署。当前项目旧 RPC 和数据库真实结构尚未读取；旧共享口令已在公开源码出现，应由项目管理员立即限制旧接口、轮换凭据。只删前端口令无法撤销访问。必要时先暂停云端同步并保留本地队列，不清除应用数据。

## 已准备的代码
- supabase/staging/account-foundation.sql：隔离账户、单所有者角色、单向训练代记授权、操作审计、停用/恢复、脱敏用户清单。默认禁止直接表访问。没有自动执行迁移，不会修改原表。管理员不获得私人记录权限。
- supabase/functions/send-sms/index.ts：验证 Supabase Standard Webhooks 签名，使用阿里云 PNVS 下发 Supabase 生成的 6 位验证码，失败不放行。不记录手机号、验证码、凭据。需要真实 Deno SDK 兼容性和短信实测。
- staging/account-v2.mjs：短信登录与现有会话恢复、账户/伙伴与所有者界面组件。仅受邀已创建用户登录，未加载到正式构建。真实邀请、二次认证、缓存清理需要主程序接入。不要单独将此组件当成隐私保护。

## 必须先取得的后台能力
1. 连接项目所有者的 Supabase 管理权限。只读检查旧表、行级安全、RPC 定义、执行授权、现有数据类型、tombstone、序列和队列协议。完整备份并在隔离环境验证恢复。不要读取或复制私人记录到公开 GitHub。
2. 用户在阿里云号码认证控制台完成实名、开通短信认证、选择赠送签名与匹配模板、设置用量限制。通过最小权限 RAM 用户授权 dypns:SendSmsVerifyCode；仅把 AccessKey 存在 Supabase Edge secrets。禁止把密钥写入代码、GitHub、前端或聊天。
3. 以官方管理 API 预创建受邀手机号身份，关闭公开注册；人工核对真实手机号对应旧档案 ID。仅服务端可写 accounts、legacy_profile_id、role；不要自动根据姓名绑定。所有者预置一次，不能由客户端提权。确认手机号并非共享或回收号码。
4. 配置 SEND_SMS_HOOK_SECRET、ALIYUN_ACCESS_KEY_ID、ALIYUN_ACCESS_KEY_SECRET、ALIYUN_PNVS_SIGN、ALIYUN_PNVS_TEMPLATE（使用 code/min 参数的模板）、可选 ALIYUN_PNVS_SCHEME。Supabase Auth 设置 6 位、300 秒，限流、验证码防滥用；仅签名校验成功的 hook 可下发。部署 hook 时关闭网关 JWT 校验，hook 本身严格验签。开启前实测运营商送达、错误与超时。
5. 所有者控制台敏感操作必须 AAL2；先启用并测试 Supabase TOTP MFA 及恢复流程，不能以界面弹窗代替服务端权限。邀请和会话撤销由验证 JWT、活动所有者身份及 AAL2 的受保护 Edge Function 执行（待实现）。
 
## 与现有程序的接入（须在了解实际 schema 后实现）
- 现有 src/journal.js 的 gym_pull/gym_push、snapshotItems、diffSnapshots、mergeRemoteResult 是单共享空间。保留版本、队列和冲突保护原则，新增仅 JWT 的 v2 接口；服务端根据 auth.uid() 与确认过的映射推导 owner_id，不信任 payload.profileId。删除操作按已有记录查归属，不从客户端接受 owner_id。拒绝未知 kind/entryType；所有数据默认私人。自定义 movement、plan、body、nutrition、backup、tombstone 等分别校验。
- 自己的数据可读写；伙伴仅可读当天训练所需最小字段、在 Asia/Shanghai 当日新增明确结构的训练组，禁止改历史、删除、导出及读取其他类型。服务端检查双方活动状态和实时授权，记录 actor/subject；严禁通用 payload 透传到伙伴接口。
- 独立 per-user 本地存储、IndexedDB、草稿、备份、outbox、锁、游标及恢复数据；旧缓存不能直接复用。历史本地数据在验证归属前保持隔离，只从服务端核对后的本人档案导入；保留未同步记录，不自动跨账户上传。退出/换号/停用/授权撤销清除相应可读缓存和 UI；离线时不能承诺远端撤回已缓存内容，伙伴模式仅在线。每次请求携带当前 token；跨标签会话切换要失效旧请求。应用代码缓存与私人接口响应严格分离。
- src/record-core.js 记录 actor/subject；measurements.js、plans.js、营养及数据页保持本人视图；右上角仅切换训练对象。app-settings.js 挂载个人账户、训练伙伴、隐私数据、仅所有者可见的控制台；底部导航不变。通过本地打包的官方 supabase-js 接入，不依赖公共 CDN。账号切换及更新不能覆盖旧的本地备份。
- 管理员控制台：用户邀请/停用/恢复、会话撤销、脱敏错误与同步状态、备份/迁移状态、版本和健康检查。所有管理员 API 独立鉴权；不允许导出其他用户私人数据；日志不含健康内容或手机号明文。数据库所有者仍有基础设施权限，不宣称端到端加密。

## 切换门禁（任何一项失败不发布）
- 两个受邀测试账户：未登录、陌生 UUID、普通用户提权、停用后旧 JWT、撤销后的伙伴请求、直接访问表、旧 RPC 必须拒绝越权。
- 伙伴只允许当天指定训练数据，伪造日期/owner/entryType、覆盖或删除、读取身体/饮食/备份必须拒绝。
- 完整核对原有数据数量、ID、内容哈希、删除标记、待同步队列；无法判定归属的记录隔离并人工确认。迁移不得覆盖或删除源数据。
- OTP 真实送达、超时、重发、错误码、限额、MFA、会话刷新、新设备、退出、断网、两人同步、后台恢复、旧版阻断。
- 管理员界面停用/恢复和邀请经服务端校验；真实设备验证缓存、Service Worker、升级与线上版本。
- 正式切换时先使旧匿名/共享口令 RPC 失效并检查其它旧访问路径，绝不允许回滚为公开共享权限；需要回滚时只能使用符合新权限的兼容版本或停止云端同步。

## 文档
https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
https://supabase.com/docs/guides/auth/auth-hooks
https://help.aliyun.com/zh/pnvs/use-cases/sms-verify-for-individual-developers
https://help.aliyun.com/zh/pnvs/developer-reference/api-dypnsapi-2017-05-25-sendsmsverifycode
