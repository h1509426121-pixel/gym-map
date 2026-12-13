import { describe, it, expect } from 'vitest'
import {
  legacyWeekStart, recentWindowStart, trainingTotals, recentProgress, growthSummary, growthEligible,
  legacyRecord, newRowRecord, comparableRecords, canonicalMove,
} from './easy-data-stats.js'

// 旧训练组（账户表里读出来的原始行）：字段与旧版一致。
const legacySet = (id, day, over = {}) => ({
  id, profileId: 'p1', day, movementId: 'preset:machine-reverse-fly', equipmentId: 'venue:aaaaaaaa:bbbbbbbb',
  mode: 'total', weight: 40, reps: 10, setType: 'work', perSide: false, name: '反向飞鸟', timed: false, ...over,
})
// 新版训练：条目里是 openGym 的行。
const workout = (d, entries) => ({ id: `w-${d}`, d, start: Date.parse(d + 'T12:00:00'), entries })
const entry = (id, sets, target = { mode: 'reps' }) => ({ id, target, sets })

describe('旧版周起始与窗口', () => {
  it('本周从周一开始（周日也算上一周的尾巴）', () => {
    expect(legacyWeekStart('2026-12-13')).toBe('2026-12-07')   // 周日
    expect(legacyWeekStart('2026-12-12')).toBe('2026-12-07')   // 周六
    expect(legacyWeekStart('2026-12-07')).toBe('2026-12-07')   // 周一
    expect(recentWindowStart('2026-12-13')).toBe('2026-11-14') // 近 30 天：往前 29 天
  })
})

describe('本周 / 累计统计', () => {
  it('组数按记录下来的每一组算，天数按训练日期去重', () => {
    const rows = [
      legacySet('a1', '2026-12-08'), legacySet('a2', '2026-12-08'),
      legacySet('a3', '2026-12-09'),
      legacySet('a4', '2026-12-01'),
    ]
    const totals = trainingTotals({ legacyRows: rows, today: '2026-12-13' })
    expect(totals.week).toEqual({ days: 2, sets: 3 })
    expect(totals.all).toEqual({ days: 3, sets: 4 })
  })

  it('缺组别标记、换算不出重量的旧记录照样计入记录组数', () => {
    const rows = [
      legacySet('a1', '2026-12-08', { setType: null, weight: null, reps: null }),
      legacySet('a2', '2026-12-08', { mode: 'plates', weight: null }),
      legacySet('a3', '2026-12-08', { setType: 'warmup' }),
    ]
    expect(trainingTotals({ legacyRows: rows, today: '2026-12-13' }).week.sets).toBe(3)
  })

  it('已记录其它运动的日子也算训练天数，但不算组数', () => {
    const totals = trainingTotals({
      legacyRows: [legacySet('a1', '2026-12-08')],
      sportDays: ['2026-12-09', '2026-12-01'],
      today: '2026-12-13',
    })
    expect(totals.week).toEqual({ days: 2, sets: 1 })
    expect(totals.all).toEqual({ days: 3, sets: 1 })
  })

  it('跨周：周一之前的记录不进本周；晚于今天的记录不进任何一项', () => {
    const rows = [
      legacySet('a1', '2026-12-06'), // 周日，上一周
      legacySet('a2', '2026-12-07'), // 周一
      legacySet('a3', '2026-12-20'), // 未来
    ]
    const totals = trainingTotals({ legacyRows: rows, today: '2026-12-13' })
    expect(totals.week).toEqual({ days: 1, sets: 1 })
    expect(totals.all).toEqual({ days: 2, sets: 2 })
  })

  it('旧组与新组并存：迁进新版的旧组按原始训练组 id（sid）去重，只算一次', () => {
    const rows = [legacySet('old-1', '2026-12-08'), legacySet('old-2', '2026-12-08')]
    const workouts = [workout('2026-12-08', [entry('0602', [
      { w: 40, r: 10, done: true, sid: 'old-1' },
      { w: 40, r: 10, done: true, sid: 'old-2' },
      { w: 45, r: 10, done: true },            // 新版里新记的一组
    ])])]
    const totals = trainingTotals({ legacyRows: rows, workouts, today: '2026-12-13' })
    expect(totals.all).toEqual({ days: 1, sets: 3 })
    expect(totals.week).toEqual({ days: 1, sets: 3 })
  })

  it('新版里没做完的行不算记录', () => {
    const workouts = [workout('2026-12-08', [entry('0602', [
      { w: 40, r: 10, done: true }, { w: 40, r: 10, done: false },
    ])])]
    expect(trainingTotals({ workouts, today: '2026-12-13' }).all.sets).toBe(1)
  })

  it('没有旧记录缓存（没登录）时只统计新版记录', () => {
    const workouts = [workout('2026-12-08', [entry('0602', [{ w: 40, r: 10, done: true }])])]
    expect(trainingTotals({ legacyRows: null, workouts, today: '2026-12-13' }).all).toEqual({ days: 1, sets: 1 })
  })
})

describe('近期进步（同条件比较）', () => {
  it('同动作、同器械、同计重方式：同次数比重量', () => {
    const rows = [
      legacySet('a1', '2026-12-01', { weight: 40, reps: 10 }),
      legacySet('a2', '2026-12-10', { weight: 50, reps: 10 }),
    ]
    const out = recentProgress({ legacyRows: rows, today: '2026-12-13' })
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('反向飞鸟')
    expect(out[0].text).toBe('+10 kg')
    expect(out[0].day).toBe('2026-12-10')
  })

  it('kg/侧、kg/只、助力与计时各自保留单位', () => {
    const rows = [
      legacySet('p1', '2026-12-01', { movementId: 'preset:smith-bench-press', mode: 'plates', weight: 20, reps: 8, name: '史密斯卧推' }),
      legacySet('p2', '2026-12-10', { movementId: 'preset:smith-bench-press', mode: 'plates', weight: 30, reps: 8, name: '史密斯卧推' }),
      legacySet('d1', '2026-12-01', { movementId: 'preset:hammer-curl', mode: 'dumbbell', weight: 10, reps: 10, name: '哑铃锤式弯举' }),
      legacySet('d2', '2026-12-10', { movementId: 'preset:hammer-curl', mode: 'dumbbell', weight: 12.5, reps: 10, name: '哑铃锤式弯举' }),
      legacySet('s1', '2026-12-01', { movementId: 'preset:assisted-pull-up', mode: 'assisted', weight: 30, reps: 8, name: '辅助引体向上' }),
      legacySet('s2', '2026-12-10', { movementId: 'preset:assisted-pull-up', mode: 'assisted', weight: 20, reps: 8, name: '辅助引体向上' }),
      legacySet('t1', '2026-12-01', { movementId: 'preset:plank', mode: 'body', equipmentId: null, weight: 0, reps: 60, timed: true, name: '平板支撑' }),
      legacySet('t2', '2026-12-10', { movementId: 'preset:plank', mode: 'body', equipmentId: null, weight: 0, reps: 90, timed: true, name: '平板支撑' }),
    ]
    const out = recentProgress({ legacyRows: rows, today: '2026-12-13', limit: 10 })
    const text = row => out.find(r => r.name === row)?.text
    expect(text('史密斯卧推')).toBe('+10 kg/侧')
    expect(text('哑铃锤式弯举')).toBe('+2.5 kg/只')
    expect(text('辅助引体向上')).toBe('−10 kg')      // 助力更少是进步
    expect(text('平板支撑')).toBe('+30 秒')
  })

  it('不同计重方式、不同器械、不同单侧标记不混在一起比较', () => {
    const rows = [
      legacySet('a1', '2026-12-01', { mode: 'total', weight: 40, reps: 10 }),
      legacySet('a2', '2026-12-10', { mode: 'plates', weight: 50, reps: 10 }),     // 计重方式不同
      legacySet('b1', '2026-12-01', { equipmentId: 'venue:cccccccc:dddddddd', weight: 40, reps: 10 }),
      legacySet('b2', '2026-12-10', { equipmentId: 'venue:cccccccc:dddddddd', weight: 45, reps: 10 }),
    ]
    const out = recentProgress({ legacyRows: rows, today: '2026-12-13' })
    expect(out).toHaveLength(1)
    expect(out[0].text).toBe('+5 kg')
  })

  it('没有足够证据的记录不参与进步：热身、待确认、缺器械归属、重量读不出来', () => {
    const base = { weight: 40, reps: 10 }
    const rows = [
      legacySet('w1', '2026-12-01', base), legacySet('w2', '2026-12-10', { ...base, weight: 50, setType: 'warmup' }),
      legacySet('n1', '2026-12-01', { ...base, note: '待确认' }), legacySet('n2', '2026-12-10', { ...base, weight: 50, note: '待确认' }),
      legacySet('e1', '2026-12-01', { ...base, equipmentId: null }), legacySet('e2', '2026-12-10', { ...base, weight: 50, equipmentId: null }),
      legacySet('u1', '2026-12-01', { ...base, mode: 'plates', weight: null }), legacySet('u2', '2026-12-10', { ...base, mode: 'plates', weight: null }),
    ]
    expect(recentProgress({ legacyRows: rows, today: '2026-12-13' })).toEqual([])
    // 基线本身是够证据的；不参与比较的是那些缺证据的行。
    expect(growthEligible(legacyRecord(rows[0], 'p1'))).toBe(true)
    for (const row of rows.slice(1)) expect(growthEligible(legacyRecord(row, 'p1'))).toBe(false)
  })

  it('无可比记录时一条都没有；只有一次记录也不算进步', () => {
    expect(recentProgress({ legacyRows: [], today: '2026-12-13' })).toEqual([])
    expect(recentProgress({ legacyRows: [legacySet('a1', '2026-12-10')], today: '2026-12-13' })).toEqual([])
  })

  it('窗口外的突破不算「近期」；基线可以来自窗口之前', () => {
    const rows = [
      legacySet('a0', '2026-10-01', { weight: 30, reps: 10 }),
      legacySet('a1', '2026-12-01', { weight: 40, reps: 10 }),
      legacySet('a2', '2026-12-10', { weight: 50, reps: 10 }),
    ]
    const out = recentProgress({ legacyRows: rows, today: '2026-12-13' })
    // 旧版口径：「从」是窗口内第一次突破之前的最好成绩（这里是 10 月的 30），不是上一次训练。
    expect(out).toHaveLength(1)
    expect(out[0].from).toBe(30)
    expect(out[0].to).toBe(50)
    expect(out[0].text).toBe('+20 kg')
  })

  it('最多三条，按发生日期从新到旧', () => {
    const rows = []
    for (const [i, name] of ['一', '二', '三', '四'].entries()) {
      rows.push(legacySet(`${i}-a`, '2026-12-01', { movementId: `m${i}`, name, weight: 10, reps: 10 }))
      rows.push(legacySet(`${i}-b`, `2026-12-${String(6 + i).padStart(2, '0')}`, { movementId: `m${i}`, name, weight: 20, reps: 10 }))
    }
    const out = recentProgress({ legacyRows: rows, today: '2026-12-13' })
    expect(out).toHaveLength(3)
    expect(out.map(r => r.day)).toEqual(['2026-12-09', '2026-12-08', '2026-12-07'])
  })
})

describe('新版记录与旧记录并在一起', () => {
  it('新版行按动作 + 计重方式 + 单侧 + 重量/次数比较（新版不记器械）', () => {
    const w = workout('2026-12-10', [entry('0602', [{ w: 50, r: 10, done: true }])])
    const record = newRowRecord(w, w.entries[0], w.entries[0].sets[0], 'p1')
    expect(record).toMatchObject({
      day: '2026-12-10', movementId: '0602', equipmentId: null, mode: 'total', setType: 'work', reps: 10, weight: 50,
    })
    expect(growthEligible(record)).toBe(true)
    // 旧记录仍然照旧版要求器械归属：认不出是哪个器械的旧组不参与比较。
    expect(growthEligible(legacyRecord(legacySet('a1', '2026-12-10', { equipmentId: null }), 'p1'))).toBe(false)
  })

  it('新版两条同条件的记录之间能比出进步', () => {
    const older = workout('2026-12-01', [entry('0602', [{ w: 40, r: 10, done: true }])])
    const newer = workout('2026-12-10', [entry('0602', [{ w: 45, r: 10, done: true }])])
    const out = recentProgress({ workouts: [older, newer], today: '2026-12-13', profileId: 'p1' })
    expect(out).toHaveLength(1)
    expect(out[0].text).toBe('+5 kg')
  })

  it('新版没做完、有氧 / 里程、左右不一致的单侧行没有足够证据', () => {
    const undone = workout('2026-12-10', [entry('0602', [{ w: 50, r: 10, done: false }])])
    expect(newRowRecord(undone, undone.entries[0], undone.entries[0].sets[0], 'p1')).toBeNull()
    const cardio = workout('2026-12-10', [entry('0602', [{ min: 20, speed: 8, done: true }], { mode: 'cardio' })])
    expect(newRowRecord(cardio, cardio.entries[0], cardio.entries[0].sets[0], 'p1')).toBeNull()
    const mixed = workout('2026-12-10', [entry('0602', [{
      done: true, sides: { L: { w: 10, r: 8, done: true }, R: { w: 12, r: 9, done: true } }, r: 17, w: 12,
    }], { mode: 'reps', side: true })])
    expect(newRowRecord(mixed, mixed.entries[0], mixed.entries[0].sets[0], 'p1')).toBeNull()
  })

  it('新版计时自重行（平板支撑）可以比时长', () => {
    const w = workout('2026-12-10', [entry('plank', [{ sec: 90, w: 0, done: true }], { mode: 'time', bodyweight: true })])
    const first = newRowRecord(w, w.entries[0], w.entries[0].sets[0], 'p1')
    expect(first.timed).toBe(true)
    expect(growthEligible(first, { timed: true })).toBe(true)
    const earlier = workout('2026-12-01', [entry('plank', [{ sec: 60, w: 0, done: true }], { mode: 'time', bodyweight: true })])
    const out = recentProgress({ workouts: [earlier, w], today: '2026-12-13', profileId: 'p1' })
    expect(out[0].text).toBe('+30 秒')
  })

  it('迁进新版的旧组以原始记录为准，不算两次', () => {
    const rows = [legacySet('old-1', '2026-12-08')]
    const workouts = [workout('2026-12-08', [entry('0602', [
      { w: 40, r: 10, done: true, sid: 'old-1' }, { w: 45, r: 10, done: true },
    ])])]
    const merged = comparableRecords({ legacyRows: rows, workouts, profileId: 'p1', today: '2026-12-13' })
    expect(merged).toHaveLength(2)
    expect(merged.filter(r => r.source === 'legacy')).toHaveLength(1)
    expect(merged.filter(r => r.source === 'new')).toHaveLength(1)
  })
})

describe('旧版 canonicalExercise', () => {
  it('器械动作的名字与内置预置动作相同时归到预置动作', () => {
    expect(canonicalMove('preset:machine-reverse-fly')).toBe('preset:machine-reverse-fly')
    // 认不出来的 id 原样返回。
    expect(canonicalMove('m-unknown')).toBe('m-unknown')
  })
})

describe('growthSummary 与旧版一致', () => {
  it('每天先取最好的一组，只有超过此前最好成绩的才计入', () => {
    const rows = [
      legacyRecord(legacySet('a1', '2026-12-01', { weight: 40, reps: 10 }), 'p1'),
      legacyRecord(legacySet('a2', '2026-12-01', { weight: 45, reps: 10 }), 'p1'),
      legacyRecord(legacySet('a3', '2026-12-05', { weight: 44, reps: 10 }), 'p1'),
      legacyRecord(legacySet('a4', '2026-12-10', { weight: 50, reps: 10 }), 'p1'),
    ]
    const out = growthSummary(rows, { start: '2026-11-14', end: '2026-12-13', isTimed: () => false })
    expect(out).toHaveLength(1)
    expect(out[0].from).toBe(45)
    expect(out[0].to).toBe(50)
  })
})
