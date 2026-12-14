# Easy Pro 原生能力与自研能力映射表

> 专项：全局底层归一化与 openGym 原生能力复用。基线：`origin/rebuild/opengym-base` 3.16.35（`2bd157e7`，含 PR #249）。
> 方法：三份只读审计（原生能力映射、训练操作重复逻辑、交互基础设施复用），逐项追踪实际调用链，不按文件名判断。
> 归类：① 原生已有可直接复用；② 原生已有，需配置或轻量扩展；③ 自研与原生重复，需合并；④ 原生没有，必须保留的特色能力。

## 一、结论摘要

- 训练记录、休息计时、弹窗、确认、提示、错误边界、Service Worker 与媒体缓存**已经是原生实现**，Easy Pro 只传参数（①）。
- 记组界面在 PR #249 之后已统一为原生记录块（`views/Workout.jsx` 的 `ActiveWorkout` 嵌在记组弹层里）；本专项第一批清掉剩余的重复输入控件与死代码。
- 仍需合并的重复：动作选择器（原生 `ExercisePicker` 仍服务更换 / 合并 / 导入 / 地图关联）、图表（`Sparkline` / `WeightChart` 对 `LineChart`）、自写行（`.ep-ex-row`、训练首页动作行）、设置根页三套。
- 仍需轻量扩展：键盘抬升（`useSheetKeyboard` 未接入任何 Easy 弹层）、返回键（6 个页面 `onBack` 不给 `backTo`，边缘滑动返回失效）、数字解析与错误通道统一。
- 必须保留的特色：统一数字账户与账户隔离、Supabase 文档同步、本机模式、历史数据迁移、健身搭子、小米健康、手动健康与营养、回收站与冲突处理、器械地图、恢复估算（④）。

## 二、映射表

### 训练记录

| 自研 | 做什么 | 原生对应 | 差异 | 归类 | 处理 |
| --- | --- | --- | --- | --- | --- |
| `components/EasySetPanel.jsx` | 单动作记录弹层：正在练 / 计划预览 / 轮到搭子三种样子 | `views/Workout.jsx` `ActiveWorkout`（embedded） | 正在练已是原生记录块；搭子那一格原先用自研 `NumField` | ③ | 第一批：`NumField` 换成 `ui.NumberField` |
| `lib/easy-quick-record.js` `toggleRow` | 从计划预览点下第一组：建会话、勾选、决定休息 | `Workout.jsx` `checkedToggle` | 首次勾选仍走自研；原生独有高水位防重放、末组不计时、超级组轮次、完成面板 | ③ | 第二批：抽公共勾选核心，差异用选项表达 |
| `lib/easy-quick-record.js` `setRowField / addRow / removeRow / addWarmup` | 改重量次数、加组、删组、加热身 | `Workout.jsx` `setField / addSet / removeSetAt / addWarmup` | PR #249 后已无调用方（仅测试引用） | ③ | 第一批：删除 |
| `components/Nfc.jsx` `addExerciseToSession` | 把动作加进进行中的训练 | `Workout.jsx` 内联「添加动作」 | 同一逻辑放在组件文件里，被 lib 引用 | ③ | 第一批：迁到 `lib/session-add.js`，三方共用 |
| `lib/easy-quick-record.js` `startToday / addToToday / recordFromMap / moveTodayEntry / finishAndSave` | 训练首页自己的事：开始今天这堂、加动作、地图记录、拖动排序、结束并保存 | `sheets.jsx` `beginWorkout / finishWorkoutNow / startBuiltSession` | 复用原生保存路径；`quiet`、不问体重 | ① / ④ | 保留（薄封装） |

### 动作选择与动作库

| 自研 | 做什么 | 原生对应 | 差异 | 归类 | 处理 |
| --- | --- | --- | --- | --- | --- |
| `components/EasyExercisePicker.jsx` + `lib/easy-exercise-list.js` + `EasyExerciseRow` / `EasyExerciseFilters` | 统一选择器：常用 / 最近 / 全部 / 按肌群 / 地图 / 筛选 | `sheets.jsx` `ExercisePicker`、`components/MuscleExplorer.jsx` | 原生选择器仍在更换动作、合并动作、导入映射、地图关联动作里用；两套并存 | ③ | 第三批：剩余用途迁到统一选择器后删除原生选择器（同肌群替代、备份动作、模糊搜索不丢） |
| `components/EasyExerciseRow.jsx` | 手写 `lrow` + 主按钮（`.ep-ex-row` / `.ep-ex-main`） | `ui.Row` | 一对并排按钮，不是「整行可点 + 覆盖层」 | ② | 第四批：改用共享行的样式与可访问性约定 |
| `.ep-picker-list`（选择器 / 地图 / 动作库 6 处） | 列表容器的类名 | — | 任何 CSS 都没有定义 | ③ | 第一批：删除引用 |

### 页面、导航与交互基础设施

| 自研 | 做什么 | 原生对应 | 差异 | 归类 | 处理 |
| --- | --- | --- | --- | --- | --- |
| `views/EasySettingsRoot.jsx:36-37` | 手写 `.sp-nav` / `.sp-back` | `components/SpNav.jsx` | `data-back` 写死或缺失 | ② | 第四批：改用 SpNav |
| `components/EasyTabBar.jsx` | 三入口底栏 | `components/TabBar.jsx`（五入口 + 开始按钮） | 原生 TabBar 在本构建无任何非测试引用 | ③ | 第五批：删除原生 TabBar 及其测试 |
| `components/EasyTrainingSwitch.jsx` / `lib/easy-swipe-stations.js` / `lib/easy-nav.js` | 今日 ↔ 周计划切换与左右滑动 | `App.jsx` 路由与 `lib/page-motion.js` | 动效与导航在 App 层统一 | ① / ④ | 保留 |
| 6 个页面 `onBack` 不给 `backTo` | 返回键 | `SpNav` 的 `data-back` | 无 `data-back` → 边缘滑动返回失效 | ② | 第四批：统一给 `backTo` 或 `data-back` |
| `lib/back.js` `decideBack` | 根页判定 | — | 漏了 `/plan` | ② | 第一批：改问 `isStationPath`（已改） |
| `EasyHealth.jsx:173`、`EasyGymMap.jsx:199` `scrollIntoView` | 滚动到某处 | 框架的滚动恢复 | 与「只滚容器」不一致 | ② | 第四批 |
| Easy 弹层未接 `useSheetKeyboard` | 键盘抬升 | `lib/use-sheet-keyboard.js`（原生弹层 21 处在用） | 含输入框的选择器 / 记组面板 / 地图面板可能被键盘遮挡 | ② | 第五批（需真机或模拟键盘回归） |

### 表单、图表与反馈

| 自研 | 做什么 | 原生对应 | 差异 | 归类 | 处理 |
| --- | --- | --- | --- | --- | --- |
| `EasyAnalysis.jsx` `Sparkline`、`EasyDataBody.jsx` `WeightChart`、`.ep-bars` | 趋势小图与柱状 | `components/LineChart.jsx`、`StatBars.jsx` | 自研图无悬停、坐标轴、目标线 | ③ | 第四批：改用 LineChart（保留 Easy 的数据口径） |
| 4 处 `TextField type="number"`（`EasyHealth`、`EasyMigrate`、`EasyDuoBar` ×2） | 数字输入 | `ui.NumberField` | 浏览器数字框，无本地化与粘贴识别 | ③ | 第四批 |
| 7 处各写各的数字解析 | 校验 | `lib/format.js` `canonicalNumber / cleanNum` | 错误通道混用 toast / `role="alert"` / `role="status"` | ② | 第五批 |
| `views/EasyHistory.jsx` 读旧记录 | 加载与失败提示 | 原生加载 / 错误态 | 没有加载中与失败提示 | ② | 第五批 |
| `easy.css:320-341` 覆盖 `.seg / .btn.xs / .helpbtn / .chips` | 触控热区 | `index.css` | 合并时须回归 44px 目标 | ② | 第四批 |

### 状态、同步与账户

| 自研 | 做什么 | 原生对应 | 差异 | 归类 | 处理 |
| --- | --- | --- | --- | --- | --- |
| `lib/easy-account*.js`、`lib/easy-partner*.js`、`lib/easy-xiaomi*.js`、`lib/easy-recover.js`、`lib/easy-corrections.js`、`lib/easy-account-tabs.js` | 统一数字账户、Supabase 文档同步、搭子、小米健康、回收站与冲突、本机档案 | 上游服务器同步（`easy-policy` 整体关闭） | 合并仍用原生 `mergeStates`；Easy 的表已登记进原生 `STAMPED_MAPS` | ④（复用 ①） | 保留；`useStore` 反向依赖其中三个模块，不得当孤岛 |
| `lib/easy-policy.js` | 关闭上游模块、路由与服务器调用 | `lib/modules.js` `setUnavailableModules` | 产品策略 | ④ | 保留 |
| 设置体系三套根 | `EasySettingsRoot`（无搜索）、`settings-pages.js` `ROOT_GROUPS`、`Settings.jsx` `SettingsRoot`；`EasyTrainingPrefs` 另有平行 `ROWS` | `Settings` + `settings-pages` | Easy Pro 只渲染第一套 | ③ | 第五批：纯设置项纳入 settings-pages，Easy 根页保留 |

### 确认无调用方的代码（第一批之后仍待清理）

- `components/TabBar.jsx`（仅测试引用）、`lib/easy-summary.js` 与 `lib/easy-surface.js` / `lib/easy-analytics.js` / `lib/easy-today.js` 里审计标出的无调用函数段、`lib/per-set.js`（仅 `Stats.jsx` 用）。

## 三、调用链警告（合并时必须保留的行为）

1. `store/useStore.js` 直接 import `easy-recover / easy-account-tabs / easy-corrections`；`update()` 每次都跑 `stampTrash`、写盘前读身份闸。
2. 历史兼容不能动：`finish-workout.js` 的 `finishedRow` / 字段白名单 / `sessionEnd`；`workout-model` 的 phase 双读与 sides 聚合；`cascadeWeight` 的 `opts.prev`；span 规则；`backfill` 与 `warmup-ramp` 口径；`ex-unit` 只在边界换算；「没有内容不保存」。
3. 今日训练的体验必须保持：不确认、不弹面板、无动作级菜单、不自动导航、无丢弃与补记。
4. `easy.css` 覆盖原生控件热区，改动后回归 44px 触控目标。
5. `views/Recovery.jsx` 文件名是原生的，内容是 Easy 的恢复首页，不要按文件名误判。

## 四、分批实施

| 批次 | 内容 | 状态 |
| --- | --- | --- |
| A1 | 训练操作底层剩余重复：`NumField` → `NumberField`、`addExerciseToSession` 迁到 `lib/session-add.js`、删除 `easy-quick-record` 死代码、删除 `ep-picker-list` | 本批 |
| A2 | 勾选与休息决策抽公共核心（`toggleRow` 与原生 `checkedToggle` 共用，差异用选项） | 待做 |
| A3 | 动作选择器归一：原生 `ExercisePicker` 的剩余用途迁到统一选择器后删除 | 待做 |
| A4 | 页面与控件归一：SpNav、返回键、滚动、LineChart、`TextField type="number"`、共享行 | 待做 |
| A5 | 反馈与设置归一：数字解析与错误通道、加载 / 失败提示、键盘抬升、设置体系、清理无调用代码 | 待做 |
