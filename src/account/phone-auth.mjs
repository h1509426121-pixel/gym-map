// easy-phone-auth: server-side account number → internal login identity mapping.
//
// What the person types is a memorable numeric account identifier ("数字账号"), not a
// verified phone line. It is used only for identification and sign-in, never as contact
// info or a recovery credential. The Auth provider underneath is the already-enabled
// email+password provider. The internal email address is derived server-side with an
// HMAC key that never reaches the client, so an account number alone cannot be used to
// enumerate or impersonate an account:
//   email = 'p' + hex(hmac_sha256(PHONE_AUTH_HMAC_KEY, accountNumber)) + '@' + domain
//
// resolve never checks existence: it answers the same derived address for a number
// that has an account and one that does not, and sign-in then fails uniformly with
// GoTrue's invalid_credentials. register treats "new" and "already registered" the
// same way too, and is idempotent: a retried registration re-runs finalize, which
// fills any missing account/profile row without ever touching an existing password.
//
// Every caller-supplied role, user id or metadata field is ignored. The handler only
// forwards the normalized account number and the password to the injected adapters.
const fail=(code,status=400)=>Object.assign(new Error(code),{code,status});

export const PHONE_AUTH_CODES=Object.freeze({
  INVALID_REQUEST:'INVALID_REQUEST',
  WEAK_PASSWORD:'WEAK_PASSWORD',
  REGISTER_FAILED:'REGISTER_FAILED',
  FINALIZE_FAILED:'FINALIZE_FAILED',
});

// The account-number format rule: exactly 11 digits, spaces and hyphens ignored.
// No prefix, carrier, ownership or "real phone" checks — it is an account id, not a
// phone line. The name keeps the historical field name for compatibility only.
export function normalizePhone(value){
  const account=String(value??'').trim().replace(/[\s-]/g,'');
  if(!/^\d{11}$/.test(account))throw fail(PHONE_AUTH_CODES.INVALID_REQUEST);
  return account;
}

// Registration needs at least this many characters; sign-in is never checked here,
// so an existing account with a shorter password keeps working.
export const MIN_PHONE_PASSWORD_LENGTH=8;
export function validatePhonePassword(value){
  if(typeof value!=='string'||value.length===0)
    throw fail(PHONE_AUTH_CODES.WEAK_PASSWORD);
  if(Array.from(value).length<MIN_PHONE_PASSWORD_LENGTH)
    throw fail(PHONE_AUTH_CODES.WEAK_PASSWORD);
  return value;
}

const toHex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');

// Deterministic per (secret, phone): changing the key changes every address, so the
// key must never be rotated casually — it is part of the deployed identity mapping.
export async function derivePhoneEmail(secret,phone,domain='phone.easypro.local'){
  if(typeof secret!=='string'||!secret)throw fail(PHONE_AUTH_CODES.INVALID_REQUEST,500);
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(normalizePhone(phone)));
  return 'p'+toHex(signature)+'@'+domain;
}

const registeredAlready=error=>{
  const text=String(error?.message??'');
  const code=String(error?.error_code??'');
  return /already\s+been\s+registered|already\s+registered|already\s+exists/i.test(text)||code==='email_exists';
};

export function createPhoneAuthHandler({deriveEmail,createUser,finalize}){
  if(typeof deriveEmail!=='function'||typeof createUser!=='function'||typeof finalize!=='function')
    throw fail(PHONE_AUTH_CODES.INVALID_REQUEST,500);

  return async function handle(request){
    const body=request?.body??{};
    const action=typeof body.action==='string'?body.action:'';

    if(action==='resolve'){
      let phone;
      try{phone=normalizePhone(body.phone);}
      catch(error){return {ok:false,status:error.status??400,code:error.code};}
      try{return {ok:true,status:200,email:await deriveEmail(phone)};}
      catch{return {ok:false,status:500,code:PHONE_AUTH_CODES.INVALID_REQUEST};}
    }

    if(action==='register'){
      let phone,password;
      try{
        phone=normalizePhone(body.phone);
        password=validatePhonePassword(body.password);
      }catch(error){return {ok:false,status:error.status??400,code:error.code};}

      let email;
      try{email=await deriveEmail(phone);}
      catch{return {ok:false,status:500,code:PHONE_AUTH_CODES.REGISTER_FAILED};}

      // Enumeration safety: an existing number is answered exactly like a new one.
      // Never overwrite an existing password here.
      try{await createUser({email,phone,password});}
      catch(error){
        if(!registeredAlready(error))return {ok:false,status:502,code:PHONE_AUTH_CODES.REGISTER_FAILED};
      }
      try{await finalize({email,phone});}
      catch{return {ok:false,status:502,code:PHONE_AUTH_CODES.FINALIZE_FAILED};}
      return {ok:true,status:200};
    }

    return {ok:false,status:400,code:PHONE_AUTH_CODES.INVALID_REQUEST};
  };
}
