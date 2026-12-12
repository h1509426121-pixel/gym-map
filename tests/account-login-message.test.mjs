import test from 'node:test';
import assert from 'node:assert/strict';
import {loginMessage} from '../src/account/account-service.mjs';

test('a disabled phone provider is named as the administrator action that fixes it',()=>{
  assert.match(loginMessage({code:'phone_provider_disabled',message:'Phone logins are disabled'}),/手机号登录尚未开通.*Phone 提供方/);
  assert.match(loginMessage({message:'Phone signups are disabled'}),/手机号登录尚未开通/);
  assert.match(loginMessage({code:'email_provider_disabled',message:'Email logins are disabled'}),/邮箱登录尚未开通/);
});

test('ordinary sign-in failures stay short and actionable',()=>{
  assert.equal(loginMessage({code:'invalid_credentials',message:'Invalid login credentials'}),'手机号或密码不正确。');
  assert.equal(loginMessage({code:'over_request_rate_limit',message:'Too many requests'}),'登录尝试过于频繁，请稍后再试。');
  assert.equal(loginMessage({code:'phone_not_confirmed',message:'Phone not confirmed'}),'该手机号尚未完成验证，请联系管理员确认账户。');
  assert.equal(loginMessage({code:'session_expired',message:'JWT expired'}),'登录状态已过期，请重新登录。');
  assert.equal(loginMessage({code:'LOGIN_TIMEOUT',message:'登录超时'}),'网络较慢，登录超时，请重试。');
  assert.equal(loginMessage({message:'Failed to fetch'}),'网络连接失败，本机数据未受影响，请稍后重试。');
  assert.equal(loginMessage({message:'请输入中国大陆手机号'}),'请输入中国大陆手机号');
});

test('a missing activation service and an unavailable one are told apart',()=>{
  assert.equal(loginMessage({context:{status:404},message:'Edge Function returned a non-2xx status code'}),'账户服务未部署（手机号账户接口缺失），请联系管理员。');
  assert.equal(loginMessage({context:{status:500},message:'Edge Function returned a non-2xx status code'}),'账户服务暂时不可用，请稍后重试或联系管理员。');
});

test('phone registration outcomes keep their actionable Chinese text',()=>{
  assert.equal(loginMessage({code:'NOT_CONFIGURED',message:'Account service not configured'}),'账户服务未配置，请联系管理员。');
  assert.equal(loginMessage({code:'FINALIZE_FAILED',message:'finalize failed'}),'注册暂时未完成，请稍后重试。');
  assert.equal(loginMessage({code:'WEAK_PASSWORD',message:'weak password'}),'密码至少12个字符，且不超过72字节。');
});

test('an unrecognized English message never reaches the person signing in',()=>{
  assert.equal(loginMessage({message:'Something went wrong'}),'操作失败，请稍后重试或联系管理员。');
  assert.equal(loginMessage(new Error('boom')),'操作失败，请稍后重试或联系管理员。');
  assert.equal(loginMessage({message:'账户未激活或已停用'}),'账户未激活或已停用');
});
