// Pages off a tab put the round back button beside a 34 px title, and the title sits the same
// 12 px from it on every one of them (#704, #764). Each page lays its header out inline, so this
// reads the source: the block right after the chevron is the title, at marginInlineStart 12,
// with no font size of its own.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PAGES = ['Admin', 'CheckIn', 'CoachSetup', 'Muscles', 'ProgressPhotos', 'StructuralBalance']

const titleAfterBack = name => {
  const src = readFileSync(fileURLToPath(new URL(`./${name}.jsx`, import.meta.url)), 'utf8')
  const at = src.indexOf('<Icon name="chevronLeft" /></button>')
  expect(at, `${name} has a back chevron`).toBeGreaterThan(-1)
  return src.slice(at, src.indexOf('</h1>', at))
}

describe('the title beside a page back button', () => {
  for (const name of PAGES) {
    it(`${name}: 12 px from the button, at the shared title size`, () => {
      const head = titleAfterBack(name)
      expect(head).toMatch(/<div style=\{\{ flex: 1, marginInlineStart: 12 \}\}>/)
      expect(head).not.toMatch(/marginLeft/)
      expect(head).not.toMatch(/<h1 style=\{\{[^}]*fontSize/)
    })
  }
})

// Every second-level page goes through the one shared nav (components/SpNav.jsx): a back button
// with data-back (the edge swipe presses it), a centred title and optional actions. Settings'
// own sub-pages and the upstream pages that hang under 数据 / 训练 use the same one.
describe('the shared second-level nav', () => {
  const PAGES = ['EasyAnalysis', 'EasyBackup', 'EasySync', 'EasyXiaomi', 'EasyXiaomiDevice', 'EasyHealth', 'EasyMigrate', 'EasyRecover',
    'EasyRecoveryMuscle', 'EasyRecoveryMuscles', 'EasyRecoveryAbout', 'EasyTrainingPrefs', 'EasyGymMap', 'EasyAccount',
    'EasyProfiles', 'EasyHistory', 'EasyDataBody', 'Library', 'Stats', 'Measurements', 'Plan', 'RoutineEdit']
  for (const name of PAGES) {
    it(`${name}: uses components/SpNav.jsx`, () => {
      const src = readFileSync(fileURLToPath(new URL(`./${name}.jsx`, import.meta.url)), 'utf8')
      expect(src).toContain("import SpNav from '../components/SpNav.jsx'")
      expect(src).toContain('<SpNav')
    })
  }
  it('Settings uses it for its own sub-pages too', () => {
    const src = readFileSync(fileURLToPath(new URL('./Settings.jsx', import.meta.url)), 'utf8')
    expect(src).toContain("import SpNav from '../components/SpNav.jsx'")
    expect(src).toContain('<SpNav')
  })
  it('the nav itself is the one Settings had: .sp-nav, .sp-back with data-back, .sp-title', () => {
    const src = readFileSync(fileURLToPath(new URL('../components/SpNav.jsx', import.meta.url)), 'utf8')
    expect(src).toContain('className="sp-nav"')
    expect(src).toContain('className="sp-back"')
    expect(src).toContain('data-back=')
    expect(src).toContain('className="sp-title"')
  })
})
