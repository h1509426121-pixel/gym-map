// Staging only: mount after the authenticated sync migration and release gate.
// The host owns account-scoped local storage, MFA challenge and session lifecycle.
export const normalizePhone = value => {
  const phone=String(value??'').trim().replace(/[\s-]/g,'');
  const cn=phone.startsWith('+86')?phone.slice(3):phone;
  if(!/^1[3-9]\d{9}$/.test(cn)) throw new Error('请输入中国大陆手机号');
  return '+86'+cn;
};
export function validateNewPassword(value){
  if(typeof value!=='string'||Array.from(value).length<12||new TextEncoder().encode(value).length>72)
    throw new Error('密码至少12个字符，且不超过72字节');
  return value;
}
// One place that turns an authentication or account-service failure into actionable Chinese text.
// Provider and deployment problems are named, because they are what an administrator has to fix;
// an unrecognized English message never reaches the person trying to sign in.
export function loginMessage(error){
  const code=String(error?.code??error?.error_code??'');
  const message=String(error?.message??'');
  const text=code+' '+message;
  const status=Number(error?.context?.status??error?.status??0);
  if(code==='LOGIN_TIMEOUT'||/timeout|timed out/i.test(text))return '网络较慢，登录超时，请重试。';
  if(/phone_provider_disabled|phone logins are disabled|phone signups are disabled/i.test(text))return '手机号登录尚未开通：需要管理员在 Supabase 认证设置中启用 Phone 提供方。';
  if(/email_provider_disabled|email logins are disabled|email signups are disabled/i.test(text))return '邮箱登录尚未开通，请联系管理员。';
  if(/over_request_rate_limit|too many requests|rate limit/i.test(text))return '登录尝试过于频繁，请稍后再试。';
  if(/phone_not_confirmed|phone not confirmed/i.test(text))return '该手机号尚未完成验证，请联系管理员确认账户。';
  if(/email_not_confirmed/i.test(text))return '该邮箱尚未完成验证，请联系管理员。';
  if(/invalid_credentials|invalid login credentials|user_not_found/i.test(text))return '手机号或密码不正确。';
  if(/session_expired|refresh_token_not_found|bad_jwt|jwt expired/i.test(text))return '登录状态已过期，请重新登录。';
  if(code==='NOT_CONFIGURED'||/account service not configured/i.test(text))return '账户服务未配置，请联系管理员。';
  if(code==='FINALIZE_FAILED')return '注册暂时未完成，请稍后重试。';
  if(code==='WEAK_PASSWORD')return '密码至少12个字符，且不超过72字节。';
  if(status===404||/requested function was not found/i.test(text))return '账户服务未部署（手机号账户接口缺失），请联系管理员。';
  if(/edge function|non-2xx/i.test(text))return '账户服务暂时不可用，请稍后重试或联系管理员。';
  if(/fetch|network|abort/i.test(text))return '网络连接失败，本机数据未受影响，请稍后重试。';
  if(/phone.*(valid|format)|invalid.*phone/i.test(text))return '手机号格式不正确。';
  if(/[\u4e00-\u9fff]/.test(message))return message;
  return '操作失败，请稍后重试或联系管理员。';
}
export function createAccountService(client){
  const unwrap=({data,error})=>{if(error)throw error;return data;};
  const rpc=async(name,params={})=>unwrap(await client.rpc(name,params));
  let epoch=0;
  // The epoch must be captured before the first await of an operation, otherwise a
  // concurrent login or sign-out that already advanced it cannot invalidate this
  // operation and a superseded identity could still be published.
  async function meAt(started){
    const user=unwrap(await client.auth.getUser())?.user;
    if(!user)throw new Error('请先登录');
    const account=await rpc('easy_v2_me');
    if(started!==epoch)throw new Error('身份已变化，请重试');
    if(!account||account.user_id!==user.id)throw new Error('账户未激活或已停用');
    return account;
  }
  const me=()=>meAt(epoch);
  async function restore(){
    const started=epoch;
    // A failed network request must not be treated as a logged-out device.
    const session=unwrap(await client.auth.getSession())?.session;
    if(!session)return null;
    return meAt(started);
  }
  return Object.freeze({
    // The person types a phone number; the account exists as a server-derived email
    // identity. Email sign-in stays available unchanged for pre-existing accounts.
    login:async(phone,password)=>{
      if(typeof password!=='string'||!password)throw new Error('请输入密码');
      const started=++epoch;
      const value=String(phone??'').trim();
      let email;
      if(value.includes('@'))email=value.toLowerCase();
      else{
        const resolved=unwrap(await client.functions.invoke('easy-phone-auth',{body:{action:'resolve',phone:normalizePhone(value)}}));
        email=typeof resolved?.email==='string'&&resolved.email?resolved.email:'';
        if(!email)throw Object.assign(new Error('账户服务未配置，请联系管理员。'),{code:'NOT_CONFIGURED'});
      }
      unwrap(await client.auth.signInWithPassword({email,password}));
      return meAt(started);
    },
    // Registration is a server workflow: the phone is mapped server-side and a
    // confirmed identity is created; the caller never supplies role, id or metadata.
    register:async(phone,password)=>{
      validateNewPassword(password);
      const result=unwrap(await client.functions.invoke('easy-phone-auth',{body:{action:'register',phone:normalizePhone(phone),password}}));
      if(!result?.ok){
        const code=String(result?.code??'');
        if(code==='FINALIZE_FAILED')throw Object.assign(new Error('注册暂时未完成，请稍后重试。'),{code});
        if(code==='WEAK_PASSWORD')throw Object.assign(new Error('密码至少12个字符，且不超过72字节。'),{code});
        if(code==='NOT_CONFIGURED')throw Object.assign(new Error('账户服务未配置，请联系管理员。'),{code});
        throw new Error('注册失败，请稍后重试或联系管理员。');
      }
    },
    restore,me,
    changePassword:async password=>{
      validateNewPassword(password);
      unwrap(await client.auth.updateUser({password}));
    },
    // Activation is a privileged server workflow, not a client-side flag.
    // The server must verify the current session, change the password with
    // Auth, revoke older sessions and clear the mandatory-change gate.
    activate:async(password)=>{
      validateNewPassword(password);
      unwrap(await client.functions.invoke('easy-account-activate',{body:{password}}));
      epoch++;
      unwrap(await client.auth.signOut({scope:'local'}));
    },
    partners:()=>rpc('easy_v2_partners'),
    createPartnerInvite:()=>rpc('easy_v2_partner_invite'),
    cancelPartnerInvite:()=>rpc('easy_v2_partner_cancel'),
    acceptPartnerInvite:token=>rpc('easy_v2_partner_accept',{p_token:String(token).trim()}),
    setPartner:(id,allow)=>{
      if(typeof allow!=='boolean')throw new Error('无效授权');
      return rpc('easy_v2_partner_set',{p_partner:id,p_allow:allow});
    },
    adminUsers:()=>rpc('easy_v2_admin_users'),
    adminHealth:()=>rpc('easy_v2_admin_health'),
    setActive:(id,active)=>{
      if(typeof active!=='boolean')throw new Error('无效账户状态');
      return rpc('easy_v2_admin_set_active',{p_user:id,p_active:active});
    },
    logout:async()=>{epoch++;return unwrap(await client.auth.signOut({scope:'local'}));},
    // Refresh must not interrupt an in-flight account read. Identity changes
    // are handled by the host; no async Auth calls inside the Auth callback.
    subscribe:handler=>client.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT')epoch++;
      handler(event,session?.user?.id??null,session?.expires_at??null);
    }).data.subscription,
  });
}
