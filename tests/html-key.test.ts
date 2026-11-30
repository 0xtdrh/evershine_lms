import { describe, expect, it } from 'vitest'
import { hideKeys, keyGroups, keyOf, verdict } from '@/lib/h5p/html-key'

const deck = `<div class="slide active"><p class="qtext">LED pin?</p>
  <button data-ok="0"><span>A</span><span>7</span></button><button data-ok="1"><span>B</span><span>13</span></button></div>
<div class="slide"><p class="qtext">5 V?</p><button data-ok='1'>yes</button><button data-ok=0>no</button></div>
<div class="slide"><h2>no question here</h2></div>`

describe('S108 the answer key of an HTML lesson stays on the server', () => {
  it('reads every option in order with its question', () => {
    expect(keyOf(deck)).toEqual([
      { k: 0, ok: false, group: 'q1' }, { k: 1, ok: true, group: 'q1' },
      { k: 2, ok: true, group: 'q2' }, { k: 3, ok: false, group: 'q2' },
    ])
    expect(keyGroups(keyOf(deck))).toEqual(['q1', 'q2'])
  })
  it('the student copy has no right / wrong marks, only numbers', () => {
    const h = hideKeys(deck)
    expect(h).not.toMatch(/data-ok\s*=\s*["']?[01]/)
    expect(h.match(/data-tnk="\d"/g)).toEqual(['data-tnk="0"', 'data-tnk="1"', 'data-tnk="2"', 'data-tnk="3"'])
    expect(h).toContain('<span>13</span>')
  })
  it('the verdict and the right option of the same question', () => {
    expect(verdict(keyOf(deck), 0)).toEqual({ group: 'q1', ok: false, right: [1] })
    expect(verdict(keyOf(deck), 2)).toEqual({ group: 'q2', ok: true, right: [2] })
    expect(verdict(keyOf(deck), 9)).toBeNull()
  })
  it('slides without .qtext are grouped by slide', () => {
    expect(keyOf('<div class="slide"><button data-ok="1">a</button></div><div class="slide x"><button data-ok="0">b</button></div>').map((o) => o.group)).toEqual(['s1', 's2'])
  })
})
