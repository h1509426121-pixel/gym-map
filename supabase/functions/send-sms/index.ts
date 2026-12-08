// STAGING: deploy only after staging tests, secret configuration and allowlist.
// This hook receives Supabase-generated OTPs. Supabase performs verification.
import { Webhook } from "npm:standardwebhooks@1.0.0";
import DypnsClient, { SendSmsVerifyCodeRequest } from "npm:@alicloud/dypnsapi20170525@2.0.0";

const response = (status: number, message?: string) => new Response(
  JSON.stringify(message ? {error:{http_code:status,message}} : {}),
  {status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}}
);
function required(key: string): string {
  const value=Deno.env.get(key);
  if(!value) throw new Error("missing configuration");
  return value;
}
Deno.serve(async (req) => {
  if(req.method!=="POST") return response(405,"Method not allowed");
  let raw: string;
  try {
    raw=await req.text();
    if(new TextEncoder().encode(raw).length>20480) return response(413,"Payload too large");
  } catch { return response(400,"Invalid payload"); }
  let payload: {user?:{phone?:string};sms?:{otp?:string}};
  try {
    const secret=required("SEND_SMS_HOOK_SECRET").replace(/^v1,whsec_/,"");
    payload=new Webhook(secret).verify(raw,Object.fromEntries(req.headers)) as typeof payload;
  } catch { return response(401,"Invalid hook signature"); }
  const phone=String(payload?.user?.phone??"").replace(/^\+/,"");
  const otp=String(payload?.sms?.otp??"");
  if(!/^861[3-9]\d{9}$/.test(phone)||!/^\d{6}$/.test(otp)) return response(400,"Unsupported phone or OTP");
  try {
    // Use only an approved PNVS gift signature/template pair with code/min variables.
    // Do not log the request, phone, OTP, provider response, or credentials.
    const config={
      accessKeyId:required("ALIYUN_ACCESS_KEY_ID"),
      accessKeySecret:required("ALIYUN_ACCESS_KEY_SECRET"),
      endpoint:"dypnsapi.aliyuncs.com",
      connectTimeout:1200,
      readTimeout:2500,
    };
    const client=new DypnsClient(config as ConstructorParameters<typeof DypnsClient>[0]);
    const scheme=Deno.env.get("ALIYUN_PNVS_SCHEME");
    const result=await client.sendSmsVerifyCode(new SendSmsVerifyCodeRequest({
      phoneNumber:phone.slice(2),countryCode:"86",
      signName:required("ALIYUN_PNVS_SIGN"),
      templateCode:required("ALIYUN_PNVS_TEMPLATE"),
      templateParam:JSON.stringify({code:otp,min:"5"}),
      codeLength:6,validTime:300,interval:60,duplicatePolicy:1,returnVerifyCode:false,
      ...(scheme?{schemeName:scheme}:{})
    }));
    if(result.body?.code!=="OK"||result.body?.success!==true) return response(502,"SMS provider rejected the request");
    return response(200);
  } catch { return response(502,"SMS delivery unavailable"); }
});
