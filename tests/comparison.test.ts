import { test } from 'node:test'
import assert from 'node:assert/strict'
import { comparison, constrainPan, measurements, swapReference } from '../src/comparison.ts'
import { experimentCode, readExperiment } from '../src/experiment.ts'
import { languages, setLocale, t, type Locale } from '../src/i18n.ts'
import { comparisonIllustration, illustration } from '../src/illustration.ts'
import { initial, reading, type State } from '../src/panels.ts'
import type { Lab, Matrix } from '../src/math.ts'

function values(lab: Lab, params: Partial<State>) {
  const rows = measurements(lab, { ...initial(), ...params })
  return Object.fromEntries(rows.map(([id, , value]) => [id, value]))
}

test('two swaps recover the exact puzzle frame, matrix or signed step and both views', () => {
  const viewport = { width: 620, height: 515 }
  for (const [live, pinned] of [
    ['#mp1/geometry/4/4/squares', '#mp1/geometry/3/4/puzzle/0.37'],
    ['#mp1/algebra/1/2/0.5/1', '#mp1/algebra/-1/0/0/1'],
    ['#mp1/calculus/cubic/0/0.01', '#mp1/calculus/absolute/0/-0.5'],
  ]) {
    const { lab, state } = readExperiment(live)!
    Object.assign(state, { zoom: 1.2, panX: 31, panY: -14 })
    const reference = {
      state: { ...readExperiment(pinned)!.state, grid: false, zoom: 1.7, panX: -86, panY: 56 },
      viewport,
    }
    const before = structuredClone({ state, viewport })
    const next = swapReference(state, reference, viewport)
    assert.deepEqual(next.state, before.state)
    assert.deepEqual(next.viewport, before.viewport)
    assert.deepEqual(state, reference.state)
    assert.equal(experimentCode(lab, state), pinned)
    assert.notEqual(state.matrix, reference.state.matrix)
    assert.notEqual(state.matrix, next.state.matrix)
    const back = swapReference(state, next, viewport)
    assert.deepEqual(back.state, reference.state)
    assert.deepEqual(back.viewport, reference.viewport)
    assert.equal(back.originalCrop?.state.zoom, before.state.zoom)
    assert.ok(!Object.hasOwn(back.originalCrop!, 'originalCrop'))
    assert.deepEqual(state, before.state)
    assert.equal(experimentCode(lab, state), live)
  }
})

test('a narrow stage can display a desktop crop without losing it on the return swap', () => {
  const phone = { width: 292, height: 385 }
  const desktop = {
    state: { ...initial(), zoom: 2, panX: 320, panY: -240 },
    viewport: { width: 880, height: 610 },
  }
  const current = initial()
  const next = swapReference(current, desktop, desktop.viewport)
  constrainPan(current, phone)
  assert.deepEqual([current.panX, current.panY], [146, -192.5])
  const edited = { ...current, a: 7 }
  assert.deepEqual(swapReference(current, next, phone), desktop)
  assert.deepEqual(current, initial())
  const updated = swapReference(edited, next, phone)
  assert.deepEqual(updated.viewport, phone)
  assert.equal(updated.state.panX, 146)
  assert.equal(updated.state.a, 7)
})

test('swap pins the live crop before editing and keeps PNG roles in reference/current order', () => {
  const state = { ...initial(), a: 4, zoom: 1.3, panX: 30 }
  const viewport = { width: 292, height: 385 }
  const reference = swapReference(
    state,
    { state: initial(), viewport: { width: 880, height: 580 } },
    viewport,
  )
  state.a = 6
  const single = illustration('geometry', state, false, '')
  assert.match(single, /36 \+ 16 = 52/)
  assert.doesNotMatch(single, /16 \+ 16 = 32/)
  const pair = comparisonIllustration('geometry', reference, { state, viewport }, true, '')
  assert.match(pair, /id="reference"[^>]*viewBox="0 0 292 385"/)
  assert.match(pair, /Reference  ·  130%.*16 \+ 16 = 32.*Current.*36 \+ 16 = 52/s)
})

test('swap has a localized visible name, accessible hint and feedback', () => {
  try {
    for (const lang of Object.keys(languages) as Locale[]) {
      setLocale(lang)
      const html = comparison('geometry', initial())
      assert.ok(html.includes(`data-act="swap" title="${t('swapHint')}" aria-label="${t('swapHint')}"`))
      assert.ok(html.includes(`</svg>${t('swap')}</button>`))
      assert.ok(t('swapped').length > 0)
    }
  } finally {
    setLocale('en')
  }
})

test('puzzle readings keep the square areas at every tick including both endpoints', () => {
  for (let i = 0; i <= 100; i++) {
    const result = values('geometry', { a: 1, b: 8, rearranging: true, progress: i / 100 })
    assert.deepEqual(result, { mode: `Rearrange ${i}%`, legs: '(1, 8)', a2: '1', b2: '64', c2: '65' })
  }
  assert.equal(values('geometry', { progress: 1 }).mode, 'Squares')
})

test('column order, orientation and unsigned area distinguish reflections, segments and points', () => {
  const cases: [Matrix, string, string, string][] = [
    [[-2, 2, -2, -2], '8', '8', 'Preserved'],
    [[2, -2, -2, -2], '−8', '8', 'Reversed'],
    [[1, 2, 0.5, 1], '0', '0', 'None (segment)'],
    [[0, 0, 0, 0], '0', '0', 'None (point)'],
  ]
  for (const [matrix, det, area, orientation] of cases) {
    const result = values('algebra', { matrix })
    assert.deepEqual([result.det, result.area, result.orientation], [det, area, orientation])
  }
  const columns = values('algebra', { matrix: [1, 2, 0.5, 1] })
  assert.deepEqual([columns.u, columns.v], ['(1, 0.5)', '(2, 1)'])
})

test('both sides of the corner, coincident points and a horizontal tangent use distinct readings', () => {
  for (const h of [-0.01, 0, 0.01]) {
    const corner = values('calculus', { curve: 'absolute', x: 0, h })
    assert.equal(corner.tangent, t('undefined'))
    assert.equal(corner.secant, h < 0 ? '−1' : h > 0 ? '1' : t('undefined'))
    const cubic = values('calculus', { curve: 'cubic', x: 0, h })
    assert.equal(cubic.tangent, '0')
    assert.equal(cubic.secant, h === 0 ? t('undefined') : '≈ 0.000033')
  }
  assert.equal(values('calculus', { curve: 'absolute', x: -0.5, h: 1 }).secant, '0')
})

test('comparison, live readings and exported slopes agree on tiny increments in every locale', () => {
  const s: State = { ...initial(), curve: 'cubic', x: 0, h: 0.01 }
  try {
    for (const lang of Object.keys(languages) as Locale[]) {
      setLocale(lang)
      const value = lang === 'es' ? '≈ 0,000033' : '≈ 0.000033'
      assert.equal(values('calculus', s).secant, value)
      assert.ok(reading('calculus', s).includes(value))
      assert.ok(illustration('calculus', s, false, '').includes(value))
      assert.equal(values('calculus', { x: 0, h: 0, curve: 'absolute' }).tangent, t('undefined'))
    }
  } finally {
    setLocale('en')
  }
})
