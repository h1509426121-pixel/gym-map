import { useEffect, useMemo, useState } from 'react'
import { getEasyAccount } from './easy-account-singleton.js'
import { useEasyAccountStatus } from './easy-account-status.js'
import { readRecovery } from './easy-recovery-read.js'

export function useEasyRecovery(S) {
  const { account, owner } = useEasyAccountStatus()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const facade = getEasyAccount()
  const cached = useMemo(() => account ? facade.cachedLegacySets() : facade.previewLegacyRecovery(), [account, facade, owner])
  useEffect(() => {
    if (!account) { setResult(null); return }
    let disposed = false
    facade.readLegacySets({ force: attempt > 0 }).then(rows => {
      if (!disposed && facade.status().account === account) setResult({ account, attempt, rows })
    }).catch(() => {
      if (!disposed && facade.status().account === account) setResult({ account, attempt, error: true })
    })
    return () => { disposed = true }
  }, [account, attempt, facade])
  const current = account && result?.account === account && result?.attempt === attempt ? result : null
  const rows = current?.rows ?? cached ?? undefined
  const view = useMemo(() => readRecovery(S, Date.now(), rows), [S, rows])
  return {
    ...view,
    legacyLoading: !!account && !current && !cached,
    legacyError: !!current?.error,
    retryLegacy: () => setAttempt(n => n + 1),
  }
}
