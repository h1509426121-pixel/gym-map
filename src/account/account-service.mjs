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
  if(status===404||/requested function was not found/i.test(text))return '账户服务未部署（激活接口缺失），请联系管理员。';
  if(/edge function|non-2xx/i.test(text))return '账户服务暂时不可用，请稍后重试或联系管理员。';
  if(/fetch|network|abort/i.test(text))return '网络连接失败，本机数据未受影响，请稍后重试。';
  if(/phone.*(valid|format)|invalid.*phone/i.test(text))return '手机号格式不正确。';
  if(/[\u4e00-\u9fff]/.test(message))return message;
  return '操作失败，请稍后重试或联系管理员。';
}
// The current free database quota is a configurable planning limit, not a bill.
export function capacityStatus(bytes,limitBytes=500000000){
  if(typeof bytes!=='number'||!Number.isSafeInteger(bytes)||bytes<0||!Number.isSafeInteger(limitBytes)||limitBytes<=0)throw new Error('容量数据无效');
  const fraction=bytes/limitBytes;
  return {usedMB:bytes/1000000,percent:fraction*100,level:fraction>=0.8?'critical':fraction>=0.6?'warning':'normal'};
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
    login:async(phone,password)=>{
      if(typeof password!=='string'||!password)throw new Error('请输入密码');
      const started=++epoch;
      unwrap(await client.auth.signInWithPassword({phone:normalizePhone(phone),password}));
      return meAt(started);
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
// Isolated screen: never displays training data. Do not mount until the host
// enforces cache isolation, confirmed-session guard and server activation.
export function mountAccountPanel(root,service,{beforeLogout,onAccount,ownerInvite,ownerStepUp}={}){
  if(typeof beforeLogout!=='function'||typeof onAccount!=='function')throw new Error('缺少账户生命周期接口');
  let epoch=0,busy=false,destroyed=false;
  const make=(tag,text)=>{const el=root.ownerDocument.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
  const button=(label,fn)=>{const b=make('button',label);b.type='button';b.addEventListener('click',fn);return b;};
  const heading=label=>make('h2',label);
  const status=make('p');status.setAttribute('role','status');
  const message=text=>{if(!destroyed)status.textContent=text;};
  const replace=(...nodes)=>{if(!destroyed)root.replaceChildren(...nodes,status);};
  const run=async fn=>{
    if(busy||destroyed)return;
    busy=true;root.setAttribute('aria-busy','true');message('处理中…');
    try{await fn();}catch{message('操作未完成，请检查网络、账户或安全验证后重试。');}
    finally{busy=false;root.removeAttribute('aria-busy');}
  };
  function login(){
    ++epoch;message('');
    const form=make('form');
    const phone=make('input');phone.type='tel';phone.inputMode='tel';phone.autocomplete='username';phone.name='username';phone.placeholder='手机号码';phone.setAttribute('aria-label','手机号码');phone.required=true;
    const password=make('input');password.type='password';password.autocomplete='current-password';password.name='password';password.placeholder='个人密码';password.setAttribute('aria-label','个人密码');password.required=true;
    const toggle=button('显示密码',()=>{password.type=password.type==='password'?'text':'password';toggle.textContent=password.type==='password'?'显示密码':'隐藏密码';});
    const submit=make('button','登录');submit.type='submit';
    form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;submit.disabled=true;
      run(async()=>{const account=await service.login(phone.value,password.value);password.value='';await enter(account);}).finally(()=>{password.value='';submit.disabled=false;});
    });
    form.append(phone,password,toggle,submit);
    replace(heading('Easy Pro'),form,make('p','自动保持登录 · 忘记密码请联系管理员'));
  }
  function activation(account){
    ++epoch;message('');
    const form=make('form');
    const pw=make('input');pw.type='password';pw.autocomplete='new-password';pw.required=true;pw.minLength=12;pw.setAttribute('aria-label','新密码');pw.placeholder='设置个人密码';
    const confirm=make('input');confirm.type='password';confirm.autocomplete='new-password';confirm.required=true;confirm.setAttribute('aria-label','确认新密码');confirm.placeholder='确认密码';
    const submit=make('button','设置密码');submit.type='submit';
    form.addEventListener('submit',e=>{e.preventDefault();if(busy)return;
      if(pw.value!==confirm.value){message('两次密码不一致');return;}
      try{validateNewPassword(pw.value);}catch(error){message(error.message);return;}
      run(async()=>{await beforeLogout(account.user_id);await service.activate(pw.value);pw.value=confirm.value='';login();message('密码已设置，请使用新密码登录。');});
    });
    form.append(pw,confirm,submit);
    replace(heading('首次激活'),make('p','设置只有你知道的密码后才能进入个人空间。'),form);
  }
  async function enter(account){
    if(destroyed)return;
    if(account.must_change_password===true){
      if(account.activation_expired===true){
        ++epoch;replace(heading('激活凭证已过期'),make('p','请联系管理员获取新凭证。'),button('退出账户',()=>run(async()=>{await beforeLogout(account.user_id);await service.logout();login();})));return;
      }
      activation(account);return;
    }
    // Do not expose the host when the schema is old or the flag is absent.
    if(account.must_change_password!==false)throw new Error('账户状态不完整');
    const current=++epoch;
    const partners=await service.partners();
    let users=[];
    if(destroyed||current!==epoch)return;
    const sections=[heading('个人账户'),make('p',account.name),heading('训练伙伴')];
    const inviteBox=make('div');
    sections.push(button('生成代记邀请',()=>run(async()=>{
      const token=await service.createPartnerInvite();
      inviteBox.replaceChildren(make('p','仅通过可信私聊发送此一次性邀请，10分钟内有效。'),make('code',token),button('撤销邀请',()=>run(async()=>{await service.cancelPartnerInvite();inviteBox.replaceChildren();message('邀请已撤销。');})));message('');
    })),inviteBox);
    const token=make('input');token.placeholder='输入伙伴邀请';token.autocomplete='off';token.setAttribute('aria-label','伙伴邀请');
    sections.push(token,button('接受代记邀请',()=>run(async()=>{await service.acceptPartnerInvite(token.value);token.value='';await enter(account);})));
    for(const partner of partners){
      const row=make('div');row.append(make('span',partner.name+' · '+(partner.can_record_for?'可代记':'未开放代记')));
      if(partner.can_record_for_me)row.append(button('撤销对方代记权限',()=>run(async()=>{await service.setPartner(partner.user_id,false);await enter(account);})));
      sections.push(row);
    }
    if(!partners.length)sections.push(make('p','暂无训练伙伴'));
    if(account.role==='owner'&&typeof ownerStepUp==='function'){
      const admin=make('div');
      sections.push(button('管理员控制台',()=>run(async()=>{
        await ownerStepUp();users=await service.adminUsers();
        if(destroyed||current!==epoch)return;
        const rows=[heading('用户管理')];
        if(typeof ownerInvite==='function')rows.push(button('新增用户',()=>run(ownerInvite)));
        for(const user of users){
          const row=make('div');row.append(make('span',user.name+' · '+(user.phone_mask??'未绑定手机号')+' · '+(user.active?'正常':'停用')));
          if(user.role!=='owner')row.append(button(user.active?'停用':'恢复',()=>run(async()=>{
            await ownerStepUp();await service.setActive(user.user_id,!user.active);await enter(account);
          })));
          rows.push(row);
        }
        const maintenance=make('div');
        rows.push(heading('系统维护'),button('查看数据库状态',()=>run(async()=>{
          await ownerStepUp();
          const health=await service.adminHealth();
          if(destroyed||current!==epoch)return;
          const cap=capacityStatus(health.database_bytes);
          const quotaLabel={normal:'容量充足',warning:'接近规划容量，建议检查',critical:'需要处理容量'}[cap.level];
          maintenance.replaceChildren(
            make('p','数据库 '+cap.usedMB.toFixed(2)+' MB · 500 MB 免费版规划额度 · '+cap.percent.toFixed(1)+'%'),
            make('p',quotaLabel),
            make('p','迁移快照：'+health.migration_snapshot_rows+' 条（同库快照，不是异地备份）'),
            make('p',health.legacy_access_still_granted?'旧共享入口仍开放：尚未完成账户切换。':'旧共享接口匿名执行权限已关闭；仍需验证其他入口。'),
            make('p','独立账户：'+health.accounts+'，已激活：'+health.active_accounts)
          );
          message('');
        })),maintenance);
        admin.replaceChildren(...rows);message('');
      })),admin);
    }
    sections.push(button('退出账户',()=>run(async()=>{await beforeLogout(account.user_id);await service.logout();login();})));
    replace(...sections);message('');await onAccount(account);
  }
  async function boot(){
    ++epoch;replace(heading('Easy Pro'),make('p','正在恢复账户…'));
    try{const account=await service.restore();if(destroyed)return;if(account)await enter(account);else login();}
    catch{replace(heading('暂时无法验证账户'),button('重试',()=>run(boot)));message('不会清除本机记录。');}
  }
  run(boot);
  return {destroy(){destroyed=true;++epoch;root.replaceChildren();}};
}
