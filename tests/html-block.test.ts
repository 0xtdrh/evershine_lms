import { describe, expect, it } from 'vitest'
import { HTML_BLOCK_CSP, injectBridge } from '@/lib/h5p/html'
import { validateBlockData, BLOCK_TYPES } from '@/lib/curriculum/blocks'

describe('S84 HTML file lesson', () => {
  it('is a lesson type', () => {
    expect(BLOCK_TYPES).toContain('HTML')
  })

  it('puts the bridge right after <head>, before the file\'s own scripts', () => {
    const out = injectBridge('<!doctype html><html><head><title>x</title><script>go()</script></head><body></body></html>', 'b1')
    expect(out.indexOf('window.TechNova')).toBeGreaterThan(out.indexOf('<head>'))
    expect(out.indexOf('window.TechNova')).toBeLessThan(out.indexOf('go()'))
    expect(out).toContain("source:'tn-h5p'")
    expect(out).toContain('"b1"')
  })

  it('works on a file with no <head>', () => {
    const out = injectBridge('<p>hi</p>', 'b2')
    expect(out.startsWith('<!doctype html>')).toBe(true)
    expect(out).toContain('<p>hi</p>')
  })

  it('the file cannot reach the network or our site (only Google fonts)', () => {
    expect(HTML_BLOCK_CSP).toContain("connect-src 'none'")
    expect(HTML_BLOCK_CSP).toContain('sandbox allow-scripts')
    expect(HTML_BLOCK_CSP).not.toContain('allow-same-origin')
    expect(HTML_BLOCK_CSP).toContain('img-src data: blob:')
    expect(HTML_BLOCK_CSP).toContain('https://fonts.gstatic.com')
  })

  it('needs the uploaded file id', () => {
    const ok = validateBlockData('HTML', { fileId: 'f1', name: 'deck.html' })
    expect(ok.ok).toBe(true)
    const bad = validateBlockData('HTML', { name: 'deck.html' })
    expect(bad.ok).toBe(false)
  })
})

import { cleanAnswers, bridgeScript } from '@/lib/h5p/html'
describe('S84 answers from the HTML file', () => {
  it('reads doc-builder question buttons automatically ([data-ok] + .qtext)', () => {
    const b = bridgeScript('b9')
    expect(b).toContain("closest('[data-ok]')")
    expect(b).toContain("'.qtext'")
    expect(b).toContain('firstCorrect')
  })
  it('never trusts the page: at most 200 answers, short texts, numbers bounded', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `q${i}`, question: 'x'.repeat(1000), answer: 'a', correct: true, firstCorrect: 'yes', tries: 1e9, score: -5 }))
    const out = cleanAnswers(many)
    expect(out).toHaveLength(200)
    expect(out[0].question.length).toBe(300)
    expect(out[0].firstCorrect).toBe(false)
    expect(out[0].tries).toBe(999)
    expect(out[0].score).toBe(0)
    expect(cleanAnswers('nope')).toEqual([])
    expect(cleanAnswers([{ question: 'no id' }])).toEqual([])
  })
})

import { checkHtmlFile } from '@/lib/h5p/html'
import { cleanState } from '@/lib/h5p/engine'
describe('S84-b resume, versions, modes, upload check', () => {
  it('the bridge gives save / onRestore / clear / progress / mode / version', () => {
    const b = bridgeScript('b1', { mode: 'student', version: 'abc123' })
    for (const k of ['save:function', 'onRestore:function', 'clear:function', 'progress:function', "type:'ready'", "'tn:restore'", 'sameVersion', '"abc123"', '"student"']) expect(b).toContain(k)
    expect(b).toContain('65536') // 64 KB limit inside the page
    expect(b).toContain('#notes') // instructor notes hidden for students
  })
  it('doc-builder decks resume by themselves (slide + answers) unless the file saves its own state', () => {
    const b = bridgeScript('b1', { mode: 'student', version: 'v' })
    expect(b).toContain('__auto:1')
    expect(b).toContain('window.show(st.slide)')
    expect(b).toContain('own=true')
  })
  it('the server keeps JSON objects up to 64 KB only', () => {
    expect(cleanState({ slide: 3 }).ok).toBe(true)
    expect(cleanState('text').ok).toBe(false)
    expect(cleanState(null).ok).toBe(false)
    expect(cleanState({ big: 'x'.repeat(70 * 1024) }).ok).toBe(false)
  })
  it('the upload check finds questions, slides and what the closed frame will block', () => {
    const html = '<div class="slide"><p class="big qtext">Q1?</p><button class="opt" data-ok="1">a</button></div><div class="slide active"><p class="qtext">Q2</p></div>'
      + '<img src="https://cdn.evil.example/x.png"><link href="https://fonts.googleapis.com/css2?family=Cairo"><script>TechNova.save({})</script>'
    const c = checkHtmlFile(html, 1000, 400)
    expect(c.slides).toBe(2)
    expect(c.questions).toBe(2)
    expect(c.blocked).toEqual(['cdn.evil.example'])
    expect(c.usesTechNova).toBe(true)
  })
})

import { ApiError, retrySave } from '@/lib/api-client'

describe('a weak net does not lose the student\'s work (final test 14/12)', () => {
  it('a tap whose answer never arrived is free to be tapped again', () => {
    expect(bridgeScript('b1', { mode: 'student', version: 'v' })).toContain("d.type==='tn:verdict-fail'){delete pend[d.k];return}")
  })
  it('a save is tried again 3 times on no net / a busy server, never after a real refusal', () => {
    const e = (status: number) => new ApiError('x', status, 'X')
    expect([0, 429, 500, 503].map((s) => retrySave(0, e(s)))).toEqual([true, true, true, true])
    expect([400, 403, 404, 409].map((s) => retrySave(0, e(s)))).toEqual([false, false, false, false])
    expect(retrySave(3, e(0))).toBe(false)
  })
})

describe('a lesson file that uses the browser storage (final test 14/12)', () => {
  it('gets an empty storage before its own script runs, instead of an error that kills the activity', () => {
    const b = bridgeScript('b1', { mode: 'student', version: 'v' })
    expect(b.indexOf("'localStorage','sessionStorage'")).toBeGreaterThan(0)
    expect(b.indexOf("'localStorage','sessionStorage'")).toBeLessThan(b.indexOf('window.TechNova='))
  })
  it('a turned slide is told to the lesson at once, so closing the page the same second keeps the place (final test 14/12)', () => {
    const js = injectBridge('<html><head></head><body></body></html>', 'b', { mode: 'student' })
    // 26/12: an exam opened again marks the options he chose, without a tap waiting
    expect(js).toContain('pend[d.k]||document.querySelector(')
    expect(js).toContain('last=c;if(gotRestore)autoNow()')
    // a file that marks its open slide in another way: the only slide that can be seen
    expect(js).toContain('offsetHeight>0')
  })
})

describe('several questions on one page, no slides (26/12)', () => {
  it('each tap is told under its own question, not the first one', async () => {
    const { JSDOM } = await import('jsdom')
    const page = (q: string, k: number) => `<section><p class="qtext">${q}</p><button data-ok="1" id="b${k}">yes</button><button data-ok="0">no</button></section>`
    const dom = new JSDOM(injectBridge(`<html><head></head><body>${page('one', 1)}${page('two', 2)}${page('three', 3)}</body></html>`, 'b', { mode: 'preview' }), { runScripts: 'dangerously', url: 'http://localhost/' })
    const got: { question: string; id: string }[] = []
    dom.window.addEventListener('message', (e: { data?: { type?: string; answer?: { question: string; id: string } } }) => { if (e.data?.type === 'answer') got.push(e.data.answer!) })
    for (const k of [1, 2, 3]) (dom.window.document.getElementById(`b${k}`) as unknown as { click(): void }).click()
    await new Promise((r) => setTimeout(r, 50))
    expect(got.map((a) => a.question)).toEqual(['one', 'two', 'three'])
    expect(new Set(got.map((a) => a.id)).size).toBe(3)
  })
})
