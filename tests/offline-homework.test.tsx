// @vitest-environment jsdom
/** S2657 (25/12, after the security review): homework and quiz with a cut line: the last words stay, a waiting save keeps its own work, the clock is said. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MutationObserver, onlineManager, QueryClientProvider } from '@tanstack/react-query'

vi.mock('@/lib/notify', () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/components/assignments/CodeRunner', () => ({ CodeWork: () => null, CodeEditor: () => null, useCodeRunner: () => ({ runTests: vi.fn() }) }))
import { queryClient } from '@/lib/query-client'
import { AssignmentWork } from '@/components/assignments/AssignmentWork'
import { QuizPlayer } from '@/components/quizzes/QuizPlayer'

const puts: { blockId: string; text: string | null; answers?: Record<string, unknown> }[] = []
let slow = 0
let version = 0
let who = 'me'
const homework = (b: string) => ({
  blockId: b, groupId: 'g', studentId: who, titleEn: b, titleAr: b, asParent: false, parentMaySubmit: false, version: ++version,
  assignment: { instructionsEn: '', instructionsAr: '', kinds: ['TEXT'], questions: [], scale: 'POINTS', maxPoints: 10, rubric: null, gradingMode: 'MANUAL', finalProject: false, maxScore: 10, code: null, toolCheck: null, autoCheck: false },
  submission: { status: 'DRAFT', attempt: 0, code: null, codeResults: null, toolResult: null, feedbackAudio: null, galleryStatus: null, text: `draft ${b}`, links: [], files: [], answers: {}, autoDetail: null, score: null, feedback: null },
  dueAt: null, policy: { maxAttempts: 3, resubmit: true }, canSubmit: { ok: true, late: false }, answerKey: null, gradesHiddenUntil: null, answersAt: null,
})
const quiz = (deadlineAt: string | null) => ({
  blockId: 'q', groupId: 'g', titleEn: 'Q', titleAr: 'Q', asParent: false, quiz: { kind: 'QUIZ', instructionsEn: '', instructionsAr: '', timeLimitMin: 10, questionCount: 1, attempts: 1, passMark: 50 },
  used: 1, allowed: 1, canStart: { ok: false }, needsOpen: false, open: true, result: null, attempts: [],
  active: { id: 'a1', attemptNo: 1, status: 'STARTED', paper: false, deadlineAt, serverNow: new Date().toISOString(), score: null, maxScore: null, feedback: null, answers: {}, detail: null, key: null, scanFiles: [],
    questions: [{ id: 'x', type: 'TRUE_FALSE', textEn: 'ok?', textAr: 'ok?', points: 1, options: [], items: [], left: [], right: [], blanks: 0, lines: 0, tests: [] }] },
})
let deadline: string | null = null
const net = (up: boolean) => act(() => { onlineManager.setOnline(up) })
const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)) })

beforeEach(() => {
  localStorage.clear(); puts.length = 0; slow = 0; deadline = null; queryClient.clear()
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    if (o?.method === 'PUT') { puts.push(JSON.parse(String(o.body))); if (slow) await new Promise((r) => setTimeout(r, slow)); return new Response(JSON.stringify({ success: true, data: { status: 'DRAFT', score: null } })) }
    return new Response(JSON.stringify({ success: true, data: u.includes('/quizzes/') ? quiz(deadline) : homework(new URL(u, 'http://x').searchParams.get('b')!) }))
  }))
})
afterEach(() => { cleanup(); onlineManager.setOnline(true); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const box = () => screen.getAllByRole('textbox').find((e) => e.tagName === 'TEXTAREA') as HTMLTextAreaElement
const show = (b: string) => <QueryClientProvider client={queryClient}><AssignmentWork groupId="g" blockId={b} /></QueryClientProvider>

describe('homework and quiz with a cut line', () => {
  it('the same homework loads again by itself: the last line stays; another homework shows its own words', async () => {
    const ui = render(show('h1'))
    await waitFor(() => expect(box().value).toBe('draft h1'))
    fireEvent.change(box(), { target: { value: 'draft h1 and my last line' } })
    await act(async () => { await queryClient.refetchQueries() }); await wait(30)
    expect(box().value).toBe('draft h1 and my last line')
    ui.rerender(show('h2'))
    await waitFor(() => expect(box().value).toBe('draft h2'))
  })

  it('S2658: closed too early → the words come back on this device, for this child only', async () => {
    const ui = render(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    fireEvent.change(box(), { target: { value: 'closed too early' } }); await wait(20)
    ui.unmount(); queryClient.clear()
    who = 'brother'
    const b = render(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    b.unmount(); queryClient.clear(); who = 'me'
    render(show('h1')); await waitFor(() => expect(box().value).toBe('closed too early'))
  })

  it('the internet comes back while something typed is not saved: the screen is not loaded over it', async () => {
    const f = vi.mocked(fetch)
    render(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    await act(async () => { await queryClient.invalidateQueries({ refetchType: 'none' }) })
    fireEvent.input(box(), { target: { value: 'typed' } })
    const before = f.mock.calls.length
    net(false); net(true); await wait(30)
    expect(f.mock.calls.length).toBe(before)
  })

  it('homework 1 handed in offline, homework 2 opened, internet back: homework 1 goes with its own words', async () => {
    const ui = render(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    ui.rerender(show('h2')); await waitFor(() => expect(box().value).toBe('draft h2'))
    ui.rerender(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    net(false)
    fireEvent.click(screen.getAllByRole('button').find((b) => /hand|submit|سلّم/i.test(b.textContent ?? ''))!)
    await waitFor(() => expect(screen.getByTestId('waits-net')).toBeTruthy())
    ui.rerender(show('h2')); await waitFor(() => expect(box().value).toBe('draft h2'))
    net(true); await wait(50)
    expect(puts.map((p) => [p.blockId, p.text])).toEqual([['h1', 'draft h1']])
  })

  it('words typed while the automatic save is on its way are saved after it, and a reload does not wipe them', async () => {
    slow = 700
    render(show('h1')); await waitFor(() => expect(box().value).toBe('draft h1'))
    fireEvent.change(box(), { target: { value: 'line 1' } })
    await waitFor(() => expect(puts).toHaveLength(1), { timeout: 4000 })
    fireEvent.change(box(), { target: { value: 'line 1 line 2' } })
    await wait(900) // the answer to the first save came
    await act(async () => { await queryClient.refetchQueries() }); await wait(30)
    expect(box().value).toBe('line 1 line 2')
    await waitFor(() => expect(puts.map((p) => p.text)).toEqual(['line 1', 'line 1 line 2']), { timeout: 4000 })
    await wait(4000); expect(puts).toHaveLength(2) // saved once, then quiet
  }, 20_000)

  it('a quiz answer changed while the automatic save is on its way is saved after it', async () => {
    slow = 2500 // longer than the 2 s of the automatic save: its own timer finds a save running and gives up
    render(<QueryClientProvider client={queryClient}><QuizPlayer groupId="g" blockId="q" /></QueryClientProvider>)
    await screen.findByText('ok?')
    const press = (re: RegExp) => fireEvent.click(screen.getAllByRole('button').find((b) => re.test(b.textContent ?? ''))!)
    press(/true|صح/i); await waitFor(() => expect(puts).toHaveLength(1), { timeout: 3000 })
    press(/false|غلط/i)
    await waitFor(() => expect(puts.map((p) => p.answers)).toEqual([{ x: 'true' }, { x: 'false' }]), { timeout: 7000 })
  }, 20_000)

  it('two waiting saves of the same work go one after the other', async () => {
    net(false)
    render(show('h1')) // the provider listens to the connection
    const log: string[] = []
    const press = (n: string) => { void new MutationObserver(queryClient, { networkMode: 'online', scope: { id: 'w' }, mutationFn: async () => { log.push(`${n} start`); await new Promise((r) => setTimeout(r, 15)); log.push(`${n} end`) } }).mutate() }
    press('draft'); press('hand in'); await wait(5)
    net(true); await wait(80)
    expect(log).toEqual(['draft start', 'draft end', 'hand in start', 'hand in end'])
  })

  it('a quiz with a time says that what arrives late does not count; one without a time does not', async () => {
    for (const d of [new Date(Date.now() + 600_000).toISOString(), null]) {
      deadline = d; queryClient.clear()
      const ui = render(<QueryClientProvider client={queryClient}><QuizPlayer groupId="g" blockId="q" /></QueryClientProvider>)
      await screen.findByText('ok?')
      net(false)
      fireEvent.click(screen.getAllByRole('button').find((b) => /true|صح/i.test(b.textContent ?? ''))!)
      await waitFor(() => expect(screen.getByTestId('waits-net')).toBeTruthy(), { timeout: 3500 })
      expect(/does not count|مش بيتحسب/.test(screen.getByTestId('waits-net').textContent!)).toBe(!!d)
      ui.unmount(); queryClient.clear(); net(true)
    }
  }, 10_000)
})
