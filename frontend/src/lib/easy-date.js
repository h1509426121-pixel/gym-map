// 中文日期：一级页面顶部那一行「12月13日 · 周日」，以及二级页面里的「12月13日」。
//
// 全部按本地时区的中午读，避免夏令时与时区把日期挪走一天。

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const pad = n => String(n).padStart(2, '0')
const atNoon = iso => new Date(String(iso) + 'T12:00:00')

/** '2026-12-13' → '12月13日' */
export const cnDate = iso => {
  const d = atNoon(iso)
  return Number.isNaN(d.getTime()) ? '' : `${d.getMonth() + 1}月${d.getDate()}日`
}

/** '2026-12-13' → '12月13日 · 周日' */
export const cnDateWeek = iso => {
  const d = atNoon(iso)
  return Number.isNaN(d.getTime()) ? '' : `${cnDate(iso)} · ${WEEK[d.getDay()]}`
}

/** 一个时刻（毫秒）→ 'HH:mm'；读不出来就是空串。 */
export const cnClock = ms => {
  const d = new Date(Number(ms) || 0)
  return Number(ms) > 0 && !Number.isNaN(d.getTime()) ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : ''
}

/** 一个时刻（毫秒）→ '12月13日 11:38'；读不出来就是空串。 */
export const cnDateTime = ms => {
  const d = new Date(Number(ms) || 0)
  if (!(Number(ms) > 0) || Number.isNaN(d.getTime())) return ''
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
