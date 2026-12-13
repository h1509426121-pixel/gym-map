// 动作名称的显示清理：把名称后面那些不说明「这是什么动作」的描述去掉，只留名称本身。
//
// 底座的动作名里带着三类对训练没用、只会把清单撑长的尾巴：
//   · 版本号 —— 「… v. 2」「… v.3」「版本 2」
//   · 括号里的补充 —— 「杠铃全蹲(侧面视角)」「杠杆仰卧推胸(挂片式)」「卧推 (Bench Press)」
//   · 视角词 —— 「… 侧面视角」「… 背面视角」
// 清理只动「显示」，数据里的原名一个字不改：搜索仍然认原名，动作详情、导出与备份也不受影响。
// 自己建的动作、以及给它起的别名按原样显示，不清理。
//
// 名称里本身的中文与单位（kg、cm、度）不动；EZ 杠、V 字这类已经是中文习惯叫法的字母也不动。

const PARENS = /[（(][^）)]*[）)]/g
const VERSION = /\s*\bv\.?\s*\d+\b/gi
const VERSION_CN = /\s*版本\s*\d+/g
const VIEW = /(正面|背面|侧面)\s*视角/g
const VIEW_TAIL = /\s*(正面|背面|侧面)\s*$/
const DANGLING = /^[\s\-–—·,，/]+|[\s\-–—·,，/]+$/g

/** 去掉版本号、括号补充与视角词后的名称；清理后什么都不剩时返回空串（调用方退回原名）。 */
export function cleanExerciseName(name) {
  let s = String(name ?? '')
  if (!s) return ''
  s = s.replace(VIEW, ' ')
  // 结尾的「侧面 / 背面 / 正面」只在原本带着括号补充时才是视角标注（「站姿(姿势检查)侧面」）；
  // 「腿向侧面」这种本身就是名称的一部分，不动。
  const annotated = PARENS.test(s)
  PARENS.lastIndex = 0
  s = s.replace(PARENS, ' ')
  s = s.replace(VERSION, ' ')
  s = s.replace(VERSION_CN, ' ')
  if (annotated) s = s.replace(VIEW_TAIL, ' ')
  s = s.replace(/\s+/g, ' ').replace(DANGLING, '')
  return s.trim()
}
