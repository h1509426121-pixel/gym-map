// Staging integration module. Intentionally not loaded by the legacy build.
// Pass the locally bundled official supabase-js client, never a service-role key.
// Mount only after the protected v2 sync/data path replaces the shared passcode.
export const normalizePhone = value => {
  const phone=String(value??'').trim().replace(/[\s-]/g,'');
  const cn=phone.startsWith('+86')?phone.slice(3):phone;
  if(!/^1[3-9]\d{9}$/.test(cn)) throw new Error('请输入中国大陆手机号');
  return '+86'+cn;
};
export function createAccountService(client){
  const unwrap=({data,error})=>{if(error)throw error;return data;};
  const rpc=async(name,params={})=>unwrap(await client.rpc(name,params));
  let generation=0;
  async function me(){
    const request=++generation;
    const user=unwrap(await client.auth.getUser())?.user;
    if(!user)throw new Error('请先登录');
    const account=await rpc('easy_v2_me');
    if(request!==generation||!account||account.user_id!==user.id)
      throw new Error('账户尚未激活或已停用');
    return account;
  }
  return Object.freeze({
    requestCode:async phone=>unwrap(await client.auth.signInWithOtp({
      phone:normalizePhone(phone),options:{shouldCreateUser:false}
    })),
    verifyCode:async(phone,code)=>{
      if(!/^\d{6}$/.test(String(code)))throw new Error('请输入6位验证码');
      unwrap(await client.auth.verifyOtp({phone:normalizePhone(phone),token:String(code),type:'sms'}));
      try{return await me();}catch(error){generation++;await client.auth.signOut({scope:'local'});throw error;}
    },
    me,
    partners:()=>rpc('easy_v2_partners'),
    setPartner:(id,allow)=>rpc('easy_v2_partner_set',{p_partner:id,p_allow:allow===true}),
    adminUsers:()=>rpc('easy_v2_admin_users'),
    setActive:(id,active)=>rpc('easy_v2_admin_set_active',{p_user:id,p_active:active===true}),
    logout:async()=>{generation++;return unwrap(await client.auth.signOut({scope:'local'}));},
    subscribe:handler=>client.auth.onAuthStateChange((event)=>{generation++;handler(event);}).data.subscription,
  });
}

// Minimal account UI; isolated staging component. No access to legacy storage.
// The host must supply a secure teardown function (cache/draft purge) before
// logout, an MFA enrollment/challenge flow, and an owner-only invitation flow.
export function mountAccountPanel(root,service,{beforeLogout,ownerInvite,ownerStepUp,onAccount}={}){
  if(typeof beforeLogout!=='function')throw new Error('缺少账户退出清理接口');
  let epoch=0,busy=false,destroyed=false,lastSms=0;
  const make=(tag,text)=>{const el=root.ownerDocument.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
  const button=(label,fn)=>{const b=make('button',label);b.type='button';b.addEventListener('click',fn);return b;};
  const heading=label=>make('h2',label);
  const status=make('p');status.setAttribute('role','status');
  const showStatus=(message)=>{status.textContent=message;};
  async function run(fn){
    if(busy||destroyed)return;
    busy=true;
    try{await fn();}catch{if(!destroyed)showStatus('操作未完成，请检查账户状态、网络或安全验证后重试。');}
    finally{busy=false;}
  }
  function login(){
    ++epoch;
    const phone=make('input');phone.type='tel';phone.inputMode='tel';phone.autocomplete='tel';phone.placeholder='手机号码';phone.setAttribute('aria-label','手机号码');
    const otp=make('input');otp.inputMode='numeric';otp.autocomplete='one-time-code';otp.maxLength=6;otp.placeholder='6位验证码';otp.setAttribute('aria-label','验证码');
    const send=button('获取验证码',()=>run(async()=>{
      if(Date.now()-lastSms<60000){showStatus('请60秒后再获取验证码');return;}
      await service.requestCode(phone.value);lastSms=Date.now();showStatus('如号码已受邀，验证码将发送到手机。');
    }));
    const submit=button('登录',()=>run(async()=>{const account=await service.verifyCode(phone.value,otp.value);otp.value='';phone.value='';await renderAccount(account);}));
    root.replaceChildren(heading('Easy Pro'),phone,otp,send,submit,status);
  }
  async function renderAccount(account){
    const current=++epoch;
    const partners=await service.partners();
    const users=account.role==='owner'?await service.adminUsers():[];
    if(destroyed||epoch!==current)return;
    const sections=[heading('个人账户'),make('p',account.name),heading('训练伙伴')];
    for(const partner of partners){
      const row=make('div');row.append(make('span',partner.name+' · '+(partner.can_record_for?'可代记':'未开放代记')));
      if(partner.can_record_for_me)row.append(button('撤销代记授权',()=>run(async()=>{await service.setPartner(partner.user_id,false);await renderAccount(account);})));
      else row.append(button('允许代记',()=>run(async()=>{await service.setPartner(partner.user_id,true);await renderAccount(account);})));
      sections.push(row);
    }
    if(!partners.length)sections.push(make('p','暂无训练伙伴'));
    if(account.role==='owner'){
      sections.push(heading('管理员控制台'));
      if(typeof ownerInvite==='function')sections.push(button('邀请新用户',()=>run(()=>ownerInvite())));
      for(const user of users){
        const row=make('div');row.append(make('span',user.name+' · '+(user.phone_mask??'未绑定手机号')+' · '+(user.active?'正常':'停用')));
        if(user.role!=='owner'&&typeof ownerStepUp==='function'){
          row.append(button(user.active?'停用':'恢复',()=>run(async()=>{
            await ownerStepUp();await service.setActive(user.user_id,!user.active);await renderAccount(account);
          })));
        }
        sections.push(row);
      }
    }
    sections.push(button('退出账户',()=>run(async()=>{await beforeLogout(account.user_id);await service.logout();login();})),status);
    root.replaceChildren(...sections);
    if(typeof onAccount==='function')onAccount(account);
  }
  login();
  run(async()=>{let account;try{account=await service.me();}catch{return;}await renderAccount(account);});
  return {destroy(){destroyed=true;++epoch;root.replaceChildren();}};
}
