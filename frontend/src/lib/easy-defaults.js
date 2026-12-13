// Easy Pro 的构建级默认值：只影响「这台设备/这个构建」，不动任何已有档案的数据。
//
// 1. 语言：Easy Pro 是简体中文产品，没有选过语言的设备从简体中文开始；登录页与设置里的
//    语言选择仍然优先，选过之后这里不再覆盖。
// 2. 动作图片与动画：openGym 的动作媒体由 Gym visual 授权给 openGym，Easy Pro 无权携带，
//    本分支也不包含 catalogue/media。因此内置动作图一律不请求、不渲染（components/Media.jsx），
//    用户自己给动作上传的照片/视频不受影响。
//
// 「不要积分、排行榜、挑战、节日彩蛋」等模块与路由策略在 lib/easy-policy.js，由 main.jsx 应用。
import { langPick, rememberLangPick } from './default-lang.js'

/** This build ships no built-in exercise media (see the licence note above). */
export const EASY_EXERCISE_MEDIA = false

/** Easy Pro 只有一种界面语言：简体中文；动作名后面也不附英文原文。 */
export const EASY_LANG = 'zh'

/** 这台设备从没选过语言时，从简体中文开始。 */
export function applyEasyLanguageDefault() {
  try {
    if (!langPick()) rememberLangPick(EASY_LANG)
  } catch { /* 存储不可用时保持上游默认 */ }
}
