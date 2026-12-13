// 数据首页读「这个账户有权限查看的原始旧训练组」：先给缓存里已经读到的，再在后台更新。
//
// 复用 lib/easy-account.js 按账户隔离的旧记录缓存（easy_account_legacy_sets_v1:<账户>）：
//   · 已登录且有缓存 → 立刻显示缓存，同时在后台重新读一遍；
//   · 已登录、还没有缓存（第一次读）→ loading 为真：页面显示读取状态，不把「没读到」当成 0 天 / 0 组；
//   · 换号或退出 → 结果按账户核对，旧账户的响应不会写进来（不串号）；
//   · 读取失败 → error 为真，页面照实说没读到，可以重试。
// 没登录（本机模式）不读账户旧记录：rows 为 null，页面只统计这台设备上的新版记录。

import { useEffect, useMemo, useState } from 'react'
import { getEasyAccount } from './easy-account-singleton.js'
import { useEasyAccountStatus } from './easy-account-status.js'

export function useEasyLegacySets() {
  const { account, owner } = useEasyAccountStatus()
  const facade = getEasyAccount()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const cached = useMemo(() => (account ? facade.cachedLegacySnapshot() : null), [account, facade, owner])
  useEffect(() => {
    if (!account) { setResult(null); return }
    let disposed = false
    facade.readLegacySnapshot({ force: attempt > 0 }).then(snapshot => {
      if (!disposed && facade.status().account === account) setResult({ account, attempt, snapshot })
    }).catch(() => {
      if (!disposed && facade.status().account === account) setResult({ account, attempt, error: true })
    })
    return () => { disposed = true }
  }, [account, attempt, facade])
  // 只有「同一次账户 + 同一次尝试」的结果才算数：换号、退出都不会把上一个账户的记录带过来。
  const current = account && result?.account === account && result?.attempt === attempt ? result : null
  const snapshot = current?.snapshot ?? cached ?? null
  return {
    rows: snapshot?.rows ?? null,
    sportDays: snapshot?.sportDays ?? [],
    // 第一次读：账户已登录、既没有缓存、这次读取也还没回来。
    loading: !!account && !current && !cached,
    error: !!current?.error,
    retry: () => setAttempt(n => n + 1),
  }
}
