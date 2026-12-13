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

// Stats and Measurements still carry the older second-level head — one back line to the parent the
// three primary destinations offer, then the title. The back line is what the edge swipe presses
// (lib/edge-swipe-back.js). Easy Pro's own second-level pages use the shared head instead
// (components/EasySubHead.jsx).
describe("Easy Pro's second-level head", () => {
  const EASY = { Stats: '/data', Measurements: '/data' }
  for (const [name, parent] of Object.entries(EASY)) {
    it(`${name}: a back line to ${parent}, then the title`, () => {
      const src = readFileSync(fileURLToPath(new URL(`./${name}.jsx`, import.meta.url)), 'utf8')
      expect(src).toContain(`className="ep-back" data-back="${parent}"`)
      expect(src).toMatch(/<h1 className="ep-page-title">/)
    })
  }
})

// Every Easy Pro second-level page goes through the one shared head: a back button with data-back
// (the edge swipe presses it), a centred 17px title and optional actions.
describe('the shared second-level head', () => {
  const PAGES = ['EasyAnalysis', 'EasyBackup', 'EasySync', 'EasyXiaomi', 'EasyHealth', 'EasyMigrate', 'EasyRecover',
    'EasyRecoveryMuscle', 'EasyRecoveryMuscles', 'EasyRecoveryAbout', 'EasyTrainingPrefs', 'EasyGymMap', 'EasyAccount',
    'EasyProfiles', 'EasyHistory', 'EasyDataBody', 'Library']
  for (const name of PAGES) {
    it(`${name}: uses components/EasySubHead.jsx`, () => {
      const src = readFileSync(fileURLToPath(new URL(`./${name}.jsx`, import.meta.url)), 'utf8')
      expect(src).toContain("import EasySubHead from '../components/EasySubHead.jsx'")
      expect(src).toContain('<EasySubHead')
    })
  }
})
