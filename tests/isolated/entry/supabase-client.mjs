// Real authentication path. Requires the official supabase-js SDK to be vendored
// locally; the release must never load it from a public CDN.
export async function createSupabaseService(){
  let createClient;
  try{({createClient}=await import('/dist/vendor/supabase-js.mjs'));}
  catch{throw new Error('尚未本地打包 supabase-js，无法使用真实认证');}
  const url=localStorage.getItem('easy-pro-supabase-url');
  const key=localStorage.getItem('easy-pro-supabase-publishable-key');
  if(!url||!key)throw new Error('缺少 Supabase 地址或公开密钥');
  const {createAccountService}=await import('/src/account/account-service.mjs');
  return createAccountService(createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true}}));
}
