// What Easy Pro ships — one place, so every surface asks the same question.
//
// openGym is a toolbox: whole feature areas can be switched on and off, and the upstream build
// ships streaks, challenges, a year recap and webhook / MCP integrations. Easy Pro is a fixed
// product (恢复 → 训练 → 数据) and the owner has ruled out points, leaderboards and challenges, so
// none of those belong in it. The AI coach, the community library and the seasonal themes are not
// in this build at all any more: their modules, screens and code are gone, and what a profile
// still carries of them (S.coach, S.advent, S.prizes, S.seasonal, S.modules.coach …) is kept as
// it is and never read by a screen.
//
// `setUnavailableModules` is openGym's own switch for "this build does not have that module at
// all" (lib/modules.js), so every `isOn(S, id)` in the app answers false for these ids — in every
// profile, whatever S.modules says — and Settings → Modules stops offering them. A profile that
// had them on keeps its data, and a later build that wants one back only has to take it off this
// list.

import { setUnavailableModules } from './modules.js'
import { setUpstreamServer } from './api.js'

export const EASY_OFF_MODULES = Object.freeze(['motivation', 'integrations'])

// Screens that are not part of Easy Pro's product and have no entry anywhere in it: the instance
// admin dashboard, the trainer dashboard (Easy Pro has 训练搭子 instead), the assistant connector
// and the MCP consent screen. Their routes fall through to the catch-all redirect (App.jsx).
export const EASY_OFF_ROUTES = Object.freeze(['/admin', '/trainer', '/assistants', '/connect'])

// Settings pages Easy Pro does not serve. `integrations` is off as a module, but its settings page
// carries no `mod` of its own, so the module switch alone leaves it on the root and in the search:
// it offers Apple Health / Health Connect / Garmin / webhooks / MCP — none of which Easy Pro has.
// What is useful there (CSV export, importing from another app) is already in 数据与备份.
export const EASY_OFF_PAGES = Object.freeze(['integrations'])

// Pages that only go away with the policy itself (applyEasyPolicy), because what they need is
// switched off there: `zepp` pairs a watch through the upstream server (lib/watch-relay.js), and
// `setUpstreamServer(false)` below makes that server unreachable, so the page could only ever
// tell people to connect to a server Easy Pro does not have. Easy Pro's own device page is
// 健康设备 (/xiaomi). Without the policy the base keeps both pages, as upstream ships them.
export const EASY_POLICY_OFF_PAGES = Object.freeze(['zepp'])

/** Whether a path is one Easy Pro does not serve. */
export const easyRouteOff = pathname => {
  const p = String(pathname || '')
  return EASY_OFF_ROUTES.some(route => p === route || p.startsWith(route + '/'))
}

/** Applies the policy. Idempotent, so it is safe to call from a module scope. */
export let easyPolicyActive = false
export function applyEasyPolicy() {
  easyPolicyActive = true
  setUnavailableModules([...EASY_OFF_MODULES])
  // 账户只有一套：统一账户（lib/easy-account-*.js）。上游的自托管服务器、通行密钥、设备配对与
  // 它的同步链路不属于 Easy Pro，任何调用都在发出请求之前被拒绝（lib/api.js）。
  setUpstreamServer(false)
}
