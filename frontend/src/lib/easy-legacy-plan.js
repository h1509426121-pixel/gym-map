// 旧版 Easy Pro（src/plans.js）的周计划模板与计算规则 —— 只在迁移时用来还原「旧模板」。
//
// 旧版不把模板写进备份：getWeekPlan(profile, customDays, { date }) 每次都按训练人的模板
// （he / yu / balanced / blank）现算一周，再让已保存的个人覆盖（customDays）盖在对应星期上。
// 所以一份没有显式 backup.plans 的旧备份，迁出来仍然应该有那四天训练。
//
// 这里逐条照搬旧版的模板数据与计算顺序，不做发挥：
//   · 模板键：profile.planTemplate 明确写了才算确认；否则只认旧版按名字认的两位（玉 → yu、何 → he）。
//     旧版对其他名字会落到 balanced——那是默认值而不是选择，这里不猜，标为待确认。
//   · 日期：jointWeekStart（2026-12-08）起，搭子（he / yu）的周二、四、五换成确认过的合练周。
//   · 个人覆盖（customDays）最后盖上去，并按旧版的方式补齐字段。

const cloneDay = item => ({ ...item, moves: (item.moves ?? []).map(move => ({ ...move })) })
const cloneDays = days => Object.fromEntries(Object.entries(days).map(([key, item]) => [key, cloneDay(item)]))
const targetSets = move => {
  const n = move?.targetSets
  if (Number.isInteger(n) && n > 0 && n <= 99) return n
  const m = String(move?.target ?? '').match(/^(\d+)\s*组/)
  return m && Number(m[1]) > 0 && Number(m[1]) <= 99 ? Number(m[1]) : null
}
const formatTarget = move => {
  const n = targetSets(move)
  const s = String(move?.target ?? '')
  return n == null ? s : /^\d+\s*组/.test(s) ? s.replace(/^\d+\s*组/, n + ' 组') : n + ' 组' + (s ? ' · ' + s : '')
}

const templates = {
  he: {
    days: {
      1: {
        title: '下肢A：臀腿＋核心',
        category: '腿',
        note: '周一下肢共同轮换前 3 项，随后独立练提踵与平板支撑（共 9 正式组）。',
        moves: [
          { id: 'preset:leg-press', name: '倒蹬', target: '2 组 × 10–12 次', group: 'shared' },
          { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', target: '2 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-16', name: '器械臀桥', target: '2 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-12', name: '提踵', target: '2 组 × 12–15 次', group: 'solo' },
          { id: 'preset:plank', name: '平板支撑', target: '1 组 × 30–45 秒', group: 'solo' },
        ],
        isFreeDay: false,
      },
      2: {
        title: '上肢A：胸部＋背部',
        category: '胸',
        note: '推拉协同（卧推可按目标稳步进阶），组间轮换高位下拉与胸托划船，最后补 1 组器械夹胸（共 9 组）。',
        moves: [
          { id: 'preset:bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次（保留约 3 次余力）', group: 'shared' },
          { id: 'preset:lat-pulldown', name: '高位下拉', target: '3 组 × 10–12 次', group: 'shared' },
          { id: 'preset:chest-supported-row', name: '胸托划船', target: '2 组 × 10–12 次', group: 'shared' },
          { id: 'preset:pec-deck-fly', name: '器械夹胸', target: '1 组 × 12–15 次', group: 'solo' },
        ],
        isFreeDay: false,
      },
      3: {
        title: '周三自由日（不设计划）',
        category: '休息',
        note: '今天不排固定任务，歇着、散步或随便动动都行；要记录用下面的入口。',
        moves: [],
        isFreeDay: true,
      },
      4: {
        title: '下肢B：臀腿后链＋核心',
        category: '腿',
        note: '同周一间隔 72 小时再次刺激下肢后链与臀部，收尾提踵与鸟狗式稳固核心与腰部（共 9 组）。',
        moves: [
          { id: 'preset:leg-press', name: '倒蹬', target: '2 组 × 10–12 次', group: 'shared' },
          { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', target: '2 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-16', name: '器械臀桥', target: '2 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-12', name: '提踵', target: '1 组 × 12–15 次', group: 'solo' },
          { id: 'preset:bird-dog', name: '鸟狗式', target: '2 组 × 每侧 10 次', group: 'solo' },
        ],
        isFreeDay: false,
      },
      5: {
        title: '上肢B：胸背＋肩部＋手臂',
        category: '胸',
        note: '周二胸背隔 72 小时迎第二次卧推，轮换绳索划船与侧平举，收尾补后束与锤式弯举（共 9 组）。',
        moves: [
          { id: 'preset:bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次', group: 'shared' },
          { id: 'preset:seated-cable-row', name: '坐姿绳索划船', target: '2 组 × 10–12 次', group: 'shared' },
          { id: 'preset:cable-lateral-raise', name: '绳索侧平举', target: '2 组 × 12–15 次', group: 'shared' },
          { id: 'preset:machine-reverse-fly', name: '反向飞鸟', target: '1 组 × 12–15 次', group: 'solo' },
          { id: 'preset:hammer-curl', name: '哑铃锤式弯举', target: '1 组 × 10–12 次', group: 'solo' },
        ],
        isFreeDay: false,
      },
      6: {
        title: '周末自由日（不设计划）',
        category: '休息',
        note: '今天不排项目，歇着、加练或随便动动都行；要记录用下面三个入口。',
        moves: [],
        isFreeDay: true,
      },
      7: {
        title: '周末自由日（不设计划）',
        category: '休息',
        note: '今天不排项目，歇着、加练或随便动动都行；要记录用下面三个入口。',
        moves: [],
        isFreeDay: true,
      },
    },
  },
  balanced: {
    days: {
      1: {
        title: '下肢A：臀腿＋核心',
        category: '腿',
        note: '',
        moves: [
          { id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10–12 次', group: 'shared' },
          { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', target: '3 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-16', name: '器械臀桥', target: '3 组 × 10–15 次', group: 'shared' },
          { id: 'preset:core-training', name: '核心训练', target: '3 组 × 10–15 次', group: 'shared' },
        ],
        isFreeDay: false,
      },
      2: {
        title: '上肢A：胸部＋背部',
        category: '胸',
        note: '',
        moves: [
          { id: 'preset:bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次', group: 'shared', altId: 'preset:machine-chest-press', altName: '坐姿器械推胸' },
          { id: 'preset:lat-pulldown', name: '高位下拉', target: '3 组 × 10–12 次', group: 'shared' },
          { id: 'preset:chest-supported-row', name: '胸托划船', target: '3 组 × 10–12 次', group: 'shared' },
        ],
        isFreeDay: false,
      },
      3: { title: '自由安排', category: '休息', note: '', moves: [], isFreeDay: true },
      4: {
        title: '下肢B：臀腿后链＋核心',
        category: '腿',
        note: '',
        moves: [
          { id: 'preset:leg-press', name: '倒蹬', target: '3 组 × 10–12 次', group: 'shared' },
          { id: 'preset:seated-leg-curl', name: '坐姿腿弯举', target: '3 组 × 10–15 次', group: 'shared' },
          { id: 'equipment:eq-16', name: '器械臀桥', target: '3 组 × 10–15 次', group: 'shared' },
          { id: 'preset:core-training', name: '核心训练', target: '3 组 × 10–15 次', group: 'shared' },
        ],
        isFreeDay: false,
      },
      5: {
        title: '上肢B：胸背＋肩部＋手臂',
        category: '肩',
        note: '',
        moves: [
          { id: 'preset:bench-press', name: '平板杠铃卧推', target: '3 组 × 8–12 次', group: 'shared', altId: 'preset:machine-chest-press', altName: '坐姿器械推胸' },
          { id: 'preset:seated-cable-row', name: '坐姿绳索划船', target: '3 组 × 10–12 次', group: 'shared' },
          { id: 'preset:cable-lateral-raise', name: '绳索侧平举', target: '3 组 × 12–15 次', group: 'shared' },
          { id: 'preset:machine-reverse-fly', name: '反向飞鸟', target: '3 组 × 12–15 次', group: 'shared' },
        ],
        isFreeDay: false,
      },
      6: { title: '自由安排', category: '休息', note: '', moves: [], isFreeDay: true },
      7: { title: '自由安排', category: '休息', note: '', moves: [], isFreeDay: true },
    },
  },
  blank: {
    days: Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map(w => [w, {
      title: '自由安排',
      category: '休息',
      note: '',
      moves: [],
      isFreeDay: true,
    }])),
  },
}

const specialGroupMoves = new Set(['preset:plank', 'preset:bird-dog', 'preset:dead-bug'])
// Owner-confirmed joint training baseline starting Dec 8.
const jointWeekStart = '2026-12-08'
const jointMove = (id, name, pointId, sets, reps) => ({ id, name, pointId, targetSets: sets, target: sets + ' 组 × ' + reps + ' 次', group: 'shared' })
const jointBench = () => ({ ...jointMove('preset:bench-press', '平板杠铃卧推', 'eq-29', 4, '8–12'), altId: 'preset:machine-chest-press', altName: '坐姿器械推胸' })
function confirmedJointWeek() {
  const note = ''
  return {
    2: { title: '上肢A：胸背', category: '胸', note, isFreeDay: false, moves: [
      jointBench(),
      jointMove('preset:lat-pulldown', '高位下拉', 'eq-03a-2', 4, '10–12'),
      jointMove('preset:chest-supported-row', '胸托划船', 'eq-42', 3, '10–12'),
      jointMove('preset:pec-deck-fly', '器械夹胸', 'eq-05', 3, '12–15'),
    ] },
    4: { title: '下肢B：臀腿', category: '腿', note, isFreeDay: false, moves: [
      jointMove('equipment:eq-37', '哈克深蹲', 'eq-37', 4, '8–12'),
      jointMove('preset:seated-leg-curl', '坐姿腿弯举', 'eq-15', 4, '10–12'),
      jointMove('equipment:eq-16', '器械臀桥', 'eq-16', 4, '10–12'),
      jointMove('preset:hip-abduction', '坐姿髋外展', 'eq-21', 3, '12–15'),
    ] },
    5: { title: '上肢B：胸背肩', category: '胸', note, isFreeDay: false, moves: [
      jointBench(),
      jointMove('preset:seated-cable-row', '坐姿绳索划船', 'eq-03b', 4, '10–12'),
      jointMove('preset:machine-lateral-raise', '器械侧平举', 'eq-06', 3, '12–15'),
      jointMove('preset:machine-reverse-fly', '反向飞鸟', 'eq-05', 3, '12–15'),
    ] },
  }
}

function sanitizeOverride(override, fallback) {
  const free = override.isFreeDay !== undefined ? Boolean(override.isFreeDay)
    : (override.category === '休息' && !(override.moves?.length))
  return {
    title: String(override.title ?? fallback.title),
    category: String(override.category ?? fallback.category),
    note: String(override.note ?? ''),
    moves: Array.isArray(override.moves) ? override.moves.map(m => ({ ...m })) : fallback.moves.map(m => ({ ...m })),
    isFreeDay: free,
  }
}

/**
 * 旧版认这个训练人用哪个模板。返回 { key, source }；认不出来返回 null（待确认，不猜）。
 * source: 'planTemplate'（训练人自己选了模板）| 'name'（旧版按名字认的搭子）。
 */
export function legacyTemplateKey(profile) {
  if (['he', 'yu', 'balanced', 'blank'].includes(profile?.planTemplate)) return { key: profile.planTemplate, source: 'planTemplate' }
  const name = String(profile?.name ?? '').trim()
  if (name.includes('玉')) return { key: 'yu', source: 'name' }
  if (name.includes('何')) return { key: 'he', source: 'name' }
  return null
}

/**
 * 旧版 getWeekPlan 的有效一周。`customDays` 是已保存的个人覆盖（星期 1–7 → 一天的安排）。
 * `date`（'YYYY-MM-DD'）决定搭子是否已经换成合练周。返回 { key, source, confirmed, days }：
 * 模板认不出来时 confirmed 为 false、days 为空——这时只用显式保存过的覆盖，不替训练人补模板。
 */
export function legacyWeekPlan(profile, customDays, { date = '' } = {}) {
  const tpl = legacyTemplateKey(profile)
  if (!tpl) return { key: null, source: null, confirmed: false, days: {} }
  const { key } = tpl
  const isPair = key === 'he' || key === 'yu'
  const days = cloneDays((isPair ? templates.he : templates[key]).days)
  if (isPair) {
    for (const day of Object.values(days)) { day.moves = day.moves.map(move => ({ ...move, group: 'shared' })); day.note = '' }
    if (key === 'yu') {
      const day = days[4]
      day.moves = day.moves.map(move => move.id === 'equipment:eq-12'
        ? { id: 'preset:hip-abduction', name: '坐姿髋外展', target: '1 组 × 12–15 次', group: 'solo' }
        : move)
      day.note = '将提踵换为坐姿髋外展'
    }
    for (const w of [2, 5]) days[w].moves = days[w].moves.map(move => move.id === 'preset:bench-press'
      ? { ...move, altId: 'preset:machine-chest-press', altName: '器械推胸' }
      : move)
  } else if (key === 'balanced') {
    for (const day of Object.values(days)) { day.moves = day.moves.map(move => ({ ...move, group: 'shared' })); day.note = '' }
  }
  // 当前这一轮模板（非 legacyDefaults）：常规动作 3 组，特殊动作保留原目标。
  for (const day of Object.values(days)) {
    day.moves = day.moves.map(move => specialGroupMoves.has(move.id) ? move : { ...move, targetSets: 3, target: formatTarget({ ...move, targetSets: 3 }) })
  }
  if (date >= jointWeekStart && isPair) Object.assign(days, confirmedJointWeek())
  if (customDays && typeof customDays === 'object') {
    for (let w = 1; w <= 7; w++) {
      const override = customDays[String(w)] ?? customDays[w]
      if (override && typeof override === 'object') days[w] = sanitizeOverride(override, days[w])
    }
  }
  // 旧版对已有的覆盖只做这两处升级，不改其它动作与目标。
  for (const day of Object.values(days)) {
    day.note = String(day.note ?? '').replaceAll('俯卧腿弯举', '坐姿腿弯举')
    day.moves = day.moves.map(move => {
      const next = { ...move, targetSets: targetSets(move) }
      if (next.id === 'equipment:eq-41' || next.name === '俯卧腿弯举' || next.name === '俯卧腿弯举机') {
        next.id = 'preset:seated-leg-curl'
        next.name = '坐姿腿弯举'
        delete next.pointId
      }
      if (next.altId === 'equipment:eq-41' || next.altName === '俯卧腿弯举') {
        next.altId = 'preset:seated-leg-curl'
        next.altName = '坐姿腿弯举'
      }
      return next
    })
  }
  return { key, source: tpl.source, confirmed: true, days }
}
