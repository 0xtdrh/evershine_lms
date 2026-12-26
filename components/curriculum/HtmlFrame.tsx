'use client'

/**
 * S84 + S84-b (owner 29/11): plays the instructor's HTML file (slides / an activity) in a sandboxed frame: scripts run, but
 * the file cannot reach our page, the cookies or the network.
 *   - «Full screen», the student's name over it, «I finished» (or the file calls TechNova.done) → the answers of the
 *     questions + the score are saved (POST /api/h5p/result) and shown («My answers»).
 *   - Resume on any device: the frame says «ready», we send what was saved (GET /api/h5p/state); its saves come back
 *     every 3 s and when the page closes (PUT, keepalive). «Start again» forgets it (DELETE).
 *   - Staff preview («try as a student»): saving works only for this browser tab (sessionStorage), nothing on the server.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ApiError } from '@/lib/api-client'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { FULL_PAGE, useFullScreen } from '@/hooks/use-full-screen'
import { SaveScoreNote, useSaveScore } from './use-save-score'
import { CheckCircle2, Maximize2, Minimize2, RotateCcw, XCircle } from 'lucide-react'

interface Ans { id: string; question: string; answer: string; correct: boolean; firstCorrect: boolean; tries: number }
interface Saved { state: unknown; progress?: number | null; version?: string | null; savedAt?: string | null }

const previewKey = (blockId: string) => `tn_html_preview_${blockId}`

export function HtmlFrame({ blockId, groupId, height = 640, doneButton = true, exam = false }: { blockId: string; groupId?: string | null; height?: number; doneButton?: boolean; /** S2771: nothing says if an answer is right */ exam?: boolean }) {
  const ref = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const fs = useFullScreen(box)
  const { data: session } = useSession()
  const [done, setDone] = useState(false)
  const [score, setScore] = useState<{ score: number | null; max: number | null } | null>(null)
  const [answers, setAnswers] = useState<Ans[]>([])
  const [show, setShow] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [resumed, setResumed] = useState(false)
  const [frameKey, setFrameKey] = useState(0)
  const sent = useRef(0)
  // S108: the score counted by the server replaces the file's own
  const saver = useSaveScore<{ server?: boolean; score: number | null; maxScore: number | null }>('/api/h5p/result', (d) => { if (d?.server) setScore({ score: d.score, max: d.maxScore }) })
  const fallback = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<{ state?: unknown; progress?: number; version?: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── saving where the student stopped ──
  const flush = useCallback((keepalive = false) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    const p = pending.current
    if (!p) return
    pending.current = null
    if (!groupId) {
      try { sessionStorage.setItem(previewKey(blockId), JSON.stringify({ state: p.state, version: p.version, savedAt: new Date().toISOString() })) } catch { /* private mode */ }
      return
    }
    fetch('/api/h5p/state', { method: 'PUT', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blockId, groupId, ...p }) }).catch(() => undefined)
  }, [blockId, groupId])
  const queue = useCallback((patch: { state?: unknown; progress?: number; version?: string }) => {
    pending.current = { ...(pending.current ?? {}), ...patch }
    if (!timer.current) timer.current = setTimeout(() => flush(false), 3000)
  }, [flush])
  useEffect(() => {
    const out = () => flush(true)
    const hidden = () => { if (document.visibilityState === 'hidden') flush(true) }
    window.addEventListener('pagehide', out)
    document.addEventListener('visibilitychange', hidden)
    return () => { window.removeEventListener('pagehide', out); document.removeEventListener('visibilitychange', hidden); flush(true) }
  }, [flush])

  const restore = useCallback(async () => {
    let saved: Saved | null = null, kept: number[] = []
    if (groupId) {
      const r = await fetch(`/api/h5p/state?blockId=${encodeURIComponent(blockId)}&groupId=${encodeURIComponent(groupId)}`).then((x) => x.json()).catch(() => null)
      saved = r?.data?.saved ?? null; kept = r?.data?.kept ?? []
    } else {
      try { const raw = sessionStorage.getItem(previewKey(blockId)); saved = raw ? JSON.parse(raw) : null } catch { saved = null }
    }
    if (saved?.progress != null) setProgress(saved.progress)
    setResumed(!!saved?.state)
    ref.current?.contentWindow?.postMessage({ type: 'tn:restore', saved: saved ? { state: saved.state, version: saved.version ?? '', savedAt: saved.savedAt ?? null } : null }, '*')
    for (const k of kept) ref.current?.contentWindow?.postMessage({ type: 'tn:kept', k }, '*')
  }, [blockId, groupId])

  // ── the result + answers ──
  const save = (s: number | null, max: number | null, details?: Ans[]) => {
    if (fallback.current) { clearTimeout(fallback.current); fallback.current = null }
    setDone(true)
    setScore({ score: s, max })
    if (details) setAnswers(details)
    if (!groupId) return // staff preview: nothing is saved
    const now = Date.now()
    if (now - sent.current < 800) return
    sent.current = now
    void saver.send({ groupId, blockId, score: s, maxScore: max, completed: true, details: details ?? [] })
  }
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (!ref.current || e.source !== ref.current.contentWindow) return
      const m = e.data as { source?: string; blockId?: string; type?: string; score?: number | null; max?: number | null; details?: Ans[]; answer?: Ans; state?: unknown; version?: string; pct?: number }
      if (m?.source !== 'tn-h5p' || m.blockId !== blockId) return
      if (m.type === 'ready') void restore()
      if (m.type === 'state') queue({ state: m.state, version: m.version ?? '' })
      if (m.type === 'progress' && typeof m.pct === 'number') { setProgress(Math.round(m.pct)); queue({ progress: m.pct }) }
      if (m.type === 'clear') void startAgain(false)
      if (m.type === 'answer' && m.answer) setAnswers((a) => [...a.filter((x) => x.id !== m.answer!.id), m.answer!])
      if (m.type === 'result') save(m.score ?? null, m.max ?? null, Array.isArray(m.details) ? m.details : undefined)
      // S108: a tap on an option → the server records the first answer and tells the file if it was right
      if (m.type === 'check' && groupId) {
        const c = m as unknown as { k: number; question?: string; answer?: string }
        fetch('/api/h5p/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId, blockId, k: c.k, question: c.question, answer: c.answer }) })
          .then((r) => r.json()).then((j) => { if (j?.success && j.data.exam) ref.current?.contentWindow?.postMessage({ type: 'tn:kept', k: c.k }, '*'); else if (j?.success) ref.current?.contentWindow?.postMessage({ type: 'tn:verdict', k: c.k, ok: j.data.ok, right: j.data.right }, '*'); else throw new ApiError(j?.error?.message ?? '', 1, 'REFUSED') })
          // the tap did not arrive: free the option (it stayed dead for good) and say so
          .catch((e) => { ref.current?.contentWindow?.postMessage({ type: 'tn:verdict-fail', k: c.k }, '*'); notify.error((e instanceof ApiError && e.message) || L('Your answer did not reach us — tap it again', 'إجابتك ماوصلتش، دوس عليها تاني'), { id: 'tn-tap' }) })
      }
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [blockId, groupId, restore, queue]) // eslint-disable-line react-hooks/exhaustive-deps

  // «I finished»: ask the file for its result (with the answers); a file without the bridge → saved as done after a moment
  const finish = () => {
    flush(false)
    ref.current?.contentWindow?.postMessage('tn:done', '*')
    fallback.current = setTimeout(() => save(null, null), 1500)
  }
  // «Start again»: forget where the student stopped (the answers and score already saved stay in the reports)
  async function startAgain(confirm = true) {
    if (confirm && !(await ask(L('Start this lesson file again from the beginning? Your saved place is forgotten (your score stays).', 'تبدأ الملف ده من الأول؟ مكانك المحفوظ هيتمسح (درجتك بتفضل).')))) return
    pending.current = null
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    if (groupId) await fetch(`/api/h5p/state?blockId=${encodeURIComponent(blockId)}&groupId=${encodeURIComponent(groupId)}`, { method: 'DELETE' }).catch(() => undefined)
    else { try { sessionStorage.removeItem(previewKey(blockId)) } catch { /* ignore */ } }
    setAnswers([]); setDone(false); setScore(null); setProgress(null); setResumed(false)
    setFrameKey((k) => k + 1)
  }

  const src = `/api/h5p/${blockId}/html${groupId ? `?g=${encodeURIComponent(groupId)}` : ''}`
  const name = session?.user?.name ?? ''
  const firstRight = answers.filter((a) => a.firstCorrect).length
  return (
    <div className="space-y-2">
      <div ref={box} className={`overflow-hidden bg-white ${fs.page ? FULL_PAGE : fs.full ? 'relative h-full w-full' : 'relative rounded-lg border border-slate-200'}`}>
        {fs.full && <button type="button" onClick={() => void fs.toggle()} aria-label={L('Close full screen', 'اقفل ملء الشاشة')} className="absolute end-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-black/60 text-white"><Minimize2 className="h-5 w-5" /></button>}
        <iframe key={frameKey} ref={ref} src={src} title={L('Lesson file', 'ملف الدرس')} className="block w-full" style={{ height: fs.full ? '100%' : height }} sandbox="allow-scripts allow-popups" allow="fullscreen; autoplay" referrerPolicy="no-referrer" />
        {name && <span className="pointer-events-none absolute bottom-2 end-2 select-none rounded bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-white">{name}</span>}
      </div>
      {progress != null && <div className="h-1.5 overflow-hidden rounded-full bg-slate-100" aria-label={L('Progress', 'التقدم')}><div className="h-full rounded-full bg-[#1E7FA0]" style={{ width: `${Math.min(100, progress)}%` }} /></div>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" className="min-h-9 gap-1" onClick={() => void fs.toggle()}><Maximize2 className="h-4 w-4" /> {L('Full screen', 'ملء الشاشة')}</Button>
        {doneButton && !done && !exam && <Button type="button" size="sm" className="min-h-9 gap-1" onClick={finish}><CheckCircle2 className="h-4 w-4" /> {L('I finished', 'خلّصت')}</Button>}
        {!exam && <Button type="button" size="sm" variant="ghost" className="min-h-9 gap-1 text-slate-600" onClick={() => void startAgain(true)}><RotateCcw className="h-4 w-4" /> {L('Start again', 'ابدأ من الأول')}</Button>}
        {resumed && <span className="text-xs text-sky-700">{L('Continued from where you stopped', 'كمّلت من مكان ما وقفت')}</span>}
        {exam && answers.length > 0 && <span className="text-xs text-slate-600">{L(`Questions answered: ${answers.length}`, `أسئلة اتجاوبت: ${answers.length}`)}</span>}
        {!exam && answers.length > 0 && <span className="text-xs text-slate-600">{L(`Questions answered: ${answers.length} · right first time: ${firstRight}`, `أسئلة اتجاوبت: ${answers.length} · صح من أول مرة: ${firstRight}`)}</span>}
        {done && !exam && <span className="text-xs font-medium text-emerald-700">{score?.max ? `${L('Score', 'الدرجة')}: ${score.score ?? 0} / ${score.max} · ` : ''}{groupId ? L('Done', 'خلصت') : L('Preview — not saved', 'معاينة — مش بتتسجل')}</span>}
        {done && groupId && <SaveScoreNote s={saver} />}
        {!groupId && !done && <span className="text-xs text-slate-500">{L('Try as a student: saving works in this tab only, nothing is kept', 'جرّب كطالب: الحفظ شغال في التاب ده بس، ومفيش حاجة بتتسجل')}</span>}
        {!exam && answers.length > 0 && <button type="button" className="text-xs font-medium text-[#1E7FA0] underline" onClick={() => setShow(!show)}>{show ? L('Hide my answers', 'اخفي إجاباتي') : L('My answers', 'إجاباتي')}</button>}
      </div>
      {show && (
        <ul className="space-y-1 rounded-lg bg-slate-50 p-2 text-xs">
          {answers.map((a) => (
            <li key={a.id} className="flex items-start gap-2">
              {a.firstCorrect ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />}
              <span><span className="text-slate-800">{a.question}</span> — <b>{a.answer}</b>{a.tries > 1 ? L(` (${a.tries} tries)`, ` (${a.tries} محاولات)`) : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
