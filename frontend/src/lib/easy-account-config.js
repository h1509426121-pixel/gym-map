// Easy Pro 统一账户：现有 Supabase 项目的地址与公开密钥。
//
// 沿用现有项目（不新建数据库）。这里只有 publishable（公开）密钥：它不能单独读写任何账户数据，
// 每个请求都必须带上用户自己登录后的令牌；仓库里没有任何服务端密钥。

export const SUPABASE_URL = 'https://imamiqvdqyhhxbzabnao.supabase.co'
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_fHXqlbBUM2WFbl2mHdja6w_AqmoT0bW'

// 登录会话（令牌）只存在这台设备上，不进同步文档、不进备份。
export const ACCOUNT_SESSION_KEY = 'easy_account_session_v1'
