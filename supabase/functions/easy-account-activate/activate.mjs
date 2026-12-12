// easy-account-activate: privileged server workflow for first-password activation.
// The caller identity always comes from the verified session, never from the body.
// The database gate (easy_v2_activation_begin/finish) stays authoritative and
// fail-closed: a partial run leaves the account unactivated and blocks retries
// until an operator recovers the job.
//
// No service credential, temporary password or access token is accepted from the
// client, returned to the client, or written to any log or error message.
const fail=(code,status=400)=>Object.assign(new Error(code),{code,status});

export const ACTIVATION_CODES=Object.freeze({
  INVALID_REQUEST:'INVALID_REQUEST',
  UNAUTHENTICATED:'UNAUTHENTICATED',
  WEAK_PASSWORD:'WEAK_PASSWORD',
  ACTIVATION_NOT_ALLOWED:'ACTIVATION_NOT_ALLOWED',
  RECENT_SESSION_REQUIRED:'RECENT_SESSION_REQUIRED',
  PASSWORD_NOT_PROVISIONED:'PASSWORD_NOT_PROVISIONED',
  RECOVERY_REQUIRED:'RECOVERY_REQUIRED',
  JOB_EXPIRED:'JOB_EXPIRED',
  PASSWORD_NOT_CHANGED:'PASSWORD_NOT_CHANGED',
  ACTIVATION_FAILED:'ACTIVATION_FAILED',
});

// A new password needs at least this many characters. Only this privileged workflow and
// registration are gated; signing in with an existing password is never affected.
export const MIN_ACTIVATION_PASSWORD_LENGTH=8;
export function validateActivationPassword(value){
  if(typeof value!=='string')throw fail(ACTIVATION_CODES.INVALID_REQUEST);
  if(Array.from(value).length<MIN_ACTIVATION_PASSWORD_LENGTH)throw fail(ACTIVATION_CODES.WEAK_PASSWORD);
  return value;
}

const rpcCode=error=>{
  const message=String(error?.message??'');
  for(const code of ['ACTIVATION_NOT_ALLOWED','RECENT_SESSION_REQUIRED','PASSWORD_NOT_PROVISIONED','PASSWORD_NOT_CHANGED','ACTIVATION_JOB_EXPIRED'])
    if(message.includes(code))return code;
  if(message.includes('ACTIVATION_IN_PROGRESS_OR_RECOVERY_REQUIRED'))return ACTIVATION_CODES.RECOVERY_REQUIRED;
  return ACTIVATION_CODES.ACTIVATION_FAILED;
};

// recoverable: the user can retry after a plain client action.
// Everything else needs an operator, because the gate refuses further attempts.
const RECOVERABLE=new Set([ACTIVATION_CODES.RECENT_SESSION_REQUIRED,ACTIVATION_CODES.WEAK_PASSWORD,ACTIVATION_CODES.INVALID_REQUEST]);

export function createActivationHandler({admin,authenticate}){
  if(!admin||typeof admin.begin!=='function'||typeof admin.finish!=='function'||typeof admin.setPassword!=='function')
    throw fail(ACTIVATION_CODES.ACTIVATION_FAILED,500);
  if(typeof authenticate!=='function')throw fail(ACTIVATION_CODES.ACTIVATION_FAILED,500);

  return async function activate(request){
    let caller;
    try{caller=await authenticate(request);}
    catch{return {ok:false,status:401,code:ACTIVATION_CODES.UNAUTHENTICATED,recoverable:true};}
    if(!caller||typeof caller.userId!=='string'||typeof caller.sessionId!=='string')
      return {ok:false,status:401,code:ACTIVATION_CODES.UNAUTHENTICATED,recoverable:true};

    let password;
    try{password=validateActivationPassword(request?.body?.password);}
    catch(error){return {ok:false,status:error.status??400,code:error.code,recoverable:true};}

    // Owner and job identity are server-derived; a client-supplied owner is ignored.
    let job;
    try{job=await admin.begin({userId:caller.userId,sessionId:caller.sessionId});}
    catch(error){
      const code=rpcCode(error);
      return {ok:false,status:403,code,recoverable:RECOVERABLE.has(code)};
    }
    if(typeof job!=='string'||!job)return {ok:false,status:500,code:ACTIVATION_CODES.ACTIVATION_FAILED,recoverable:false};

    try{await admin.setPassword({userId:caller.userId,password});}
    catch{return {ok:false,status:500,code:ACTIVATION_CODES.RECOVERY_REQUIRED,recoverable:false};}

    try{await admin.finish({userId:caller.userId,jobId:job});}
    catch(error){
      const code=rpcCode(error);
      // The password already changed, so the job must be recovered by an operator.
      return {ok:false,status:403,code:code===ACTIVATION_CODES.ACTIVATION_FAILED?ACTIVATION_CODES.RECOVERY_REQUIRED:code,recoverable:false};
    }
    // The gate revoked every session; the client must sign in again with the new password.
    return {ok:true,status:200,reauthenticate:true};
  };
}
