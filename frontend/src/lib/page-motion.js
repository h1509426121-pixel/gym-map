/* How a page arrives, like Settings on the iPhone: going one level deeper (a settings page from
   Settings) slides it in from the right, going back up slides the parent in from the left, and
   everything else (siblings, a fresh load, a page reached by going back) keeps the soft fade.
   Read at mount, from the path it replaces.

   "One level deeper" comes from the navigation model (lib/easy-nav.js), not from the URL: the
   feature pages (小米健康, 训练偏好, 数据与同步, 器械地图, 账户 …) are second-level pages whatever
   their path looks like, and a URL prefix cannot say that.

   The first-level pages (恢复 / 今日训练 / 周计划 / 数据) never animate in: they are already
   mounted beside each other (App.jsx Stations) and only shown or hidden, so there is nothing to
   fade from, and a full-screen fade-in on every tab switch only made the page look slower. */
import { isStationPath, levelOf } from './easy-nav.js'

export function pageMotion(from, to, navType) {
  if (isStationPath(to)) return 'none'
  const here = levelOf(from), there = levelOf(to)
  if (here == null || there == null || from === to) return 'fade'
  if (there > here && navType !== 'POP') return 'push'
  if (there < here && navType === 'POP') return 'pop'
  return 'fade'
}
