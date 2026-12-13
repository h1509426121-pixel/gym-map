import { describe, expect, it } from 'vitest'
import { cleanExerciseName } from './exercise-name-clean.js'
import { EXDB } from './exercises.js'
import { _setLangState, exerciseNamePlain } from './i18n-core.js'
import zh from '../exercise-names/zh.js'

// 动作名称的显示清理：版本号、括号补充、视角词去掉，只留名称；数据里的原名不动。

describe('cleanExerciseName', () => {
  it('版本号去掉', () => {
    expect(cleanExerciseName('弹力带直腿硬拉 v. 2')).toBe('弹力带直腿硬拉')
    expect(cleanExerciseName('绳索后踢 v.3')).toBe('绳索后踢')
    expect(cleanExerciseName('glute ham raise v. 2')).toBe('glute ham raise')
    expect(cleanExerciseName('某个动作 版本 2')).toBe('某个动作')
  })

  it('括号里的补充去掉，半角全角都算', () => {
    expect(cleanExerciseName('杠杆仰卧推胸(挂片式)')).toBe('杠杆仰卧推胸')
    expect(cleanExerciseName('哑铃上斜飞鸟（掌心朝前）')).toBe('哑铃上斜飞鸟')
    expect(cleanExerciseName('卧推 (Bench Press)')).toBe('卧推')
    expect(cleanExerciseName('45度山羊挺身(手臂置于胸前)(侧面视角)')).toBe('45度山羊挺身')
  })

  it('视角词去掉，名称中间的意思不动', () => {
    expect(cleanExerciseName('杠铃全蹲(侧面视角)')).toBe('杠铃全蹲')
    expect(cleanExerciseName('站姿(姿势检查)侧面')).toBe('站姿')
    expect(cleanExerciseName('腿向侧面')).toBe('腿向侧面')
    expect(cleanExerciseName('正面平板支撑触脚尖')).toBe('正面平板支撑触脚尖')
  })

  it('名称里的中文、字母叫法与单位不动', () => {
    expect(cleanExerciseName('EZ杠铃站姿过头推举')).toBe('EZ杠铃站姿过头推举')
    expect(cleanExerciseName('弹力带V字起身')).toBe('弹力带V字起身')
    expect(cleanExerciseName('负重 20 kg 行走')).toBe('负重 20 kg 行走')
  })

  it('清理后什么都不剩时返回空串，调用方退回原名', () => {
    expect(cleanExerciseName('(v. 2)')).toBe('')
    expect(cleanExerciseName('')).toBe('')
    expect(cleanExerciseName(null)).toBe('')
  })
})

describe('清单里显示的动作名', () => {
  const ex = id => EXDB.find(e => e.id === id)

  it('中文名不带版本号、括号与视角词；原名不改', () => {
    _setLangState('zh', {}, null, zh)
    expect(exerciseNamePlain(ex('1010'))).toBe('弹力带直腿硬拉')
    expect(exerciseNamePlain(ex('1462'))).toBe('杠铃全蹲')
    expect(exerciseNamePlain(ex('1041'))).toBe('杠杆仰卧推胸')
    expect(exerciseNamePlain(ex('3674'))).toBe('站姿')
    expect(exerciseNamePlain(ex('4456'))).toBe('臀腿弯举')
    expect(exerciseNamePlain(ex('0316'))).toBe('哑铃上斜飞鸟')
    expect(ex('1010').n).toBe('band straight leg deadlift')
  })

  it('自己建的动作按原样显示', () => {
    _setLangState('zh', {}, null, zh)
    const own = { id: 'own-1', n: '我的卧推 (自定义) v. 2', custom: true }
    expect(exerciseNamePlain(own)).toBe('我的卧推 (自定义) v. 2')
  })
})
