/* How a page arrives, like Settings on the iPhone: going one level deeper (a settings page from
   Settings) slides it in from the right, going back up slides the parent in from the left, and
   everything else (tabs, a fresh load) keeps the soft fade. Read at mount, from the path it
   replaces.

   The first-level pages (恢复 / 今日训练 / 周计划 / 数据) never animate in: they are already
   mounted beside each other (App.jsx Stations) and only shown or hidden, so there is nothing to
   fade from, and a full-screen fade-in on every tab switch only made the page look slower. */
import { isStationPath } from './easy-nav.js'

export function pageMotion(from, to, navType) {
  if (isStationPath(to)) return 'none'
  // The tabs are the top level: Home is '/', not the parent of every other tab.
  if (!from || from === to || from === '/' || to === '/') return 'fade'
  const deeper = to.startsWith(from.endsWith('/') ? from : from + '/')
  const upper = from.startsWith(to.endsWith('/') ? to : to + '/')
  if (deeper && navType !== 'POP') return 'push'
  if (upper && navType === 'POP') return 'pop'
  return 'fade'
}
