'use client'

/**
 * S2478 + S2479 + S2485 + S2491 (owner 24/12): «علامات الحصة + وش الطفل» inside the attendance screens.
 * Each child: up to 3 marks (tap = ✓ did it alone; empty = we follow it up — never a fail) + the child's face 😀😐😕 (optional).
 * «All ✓» fills every present child, absent children are skipped, «focus on it» shows a mark left empty twice in a row.
 * Saved together with one button; «send to the families» tells each family only what the child did.
 * No internet (S2491): kept in this phone's storage and sent by itself when the internet is back.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { CheckCheck, Loader2, Send, Target } from 'lucide-react'

interface Mark { key: string; ar: string; en: string; noteAr?: string; noteEn?: string }
interface Child { studentId: string; name: string; absent: boolean; ticks: string[]; face: string | null; saved: boolean; focus: { key: string; ar: string; en: string }[] }
interface Data { sessionNumber: number | null; titleAr: string; titleEn: string; marks: Mark[]; canEdit: boolean; asOf?: string; children: Child[] }
const FACES: { v: string; e: string; en: string; ar: string }[] = [
  { v: 'HAPPY', e: '😀', en: 'Liked it', ar: 'عجبه' }, { v: 'OK', e: '😐', en: 'So-so', ar: 'عادي' }, { v: 'SAD', e: '😕', en: 'Did not like it', ar: 'ماعجبوش' },
]

const noConnection = (e: unknown) => (e instanceof ApiError && e.status === 0) || e instanceof TypeError || (typeof navigator !== 'undefined' && !navigator.onLine)

export function SessionMarksPanel({ groupId, date }: { groupId: string; date: string }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const qc = useQueryClient()
  const key = ['session-marks', groupId, date]
  const q = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/groups/${groupId}/session-marks?date=${date}`), enabled: !!groupId && !!date, retry: false })
  const [rows, setRows] = useState<Record<string, { ticks: string[]; face: string | null }>>({})
  const [dirty, setDirty] = useState(false)
  // S2491: no internet → kept on this phone and sent by itself when it is back (one waiting copy per group + day)
  const pendingKey = `tn_marks_pending:${groupId}:${date}`
  const loaded = useRef('') // the group + day the marks on the screen belong to
  const seen = useRef<string | undefined>(undefined) // the server's time when this phone last read or saved the marks
  useEffect(() => {
    if (!q.data) return
    const server = Object.fromEntries(q.data.children.map((c) => [c.studentId, { ticks: c.ticks, face: c.face }]))
    // S2721: the data loads again by itself (internet back, back to this tab) and is never «the same» because of asOf: marks not saved yet stay
    if (dirty && loaded.current === pendingKey) { setRows((x) => ({ ...server, ...x })); return }
    loaded.current = pendingKey
    setDirty(false)
    seen.current = q.data.asOf
    // S2491: a copy waiting on this phone wins over the server (it is newer)
    const waiting = typeof localStorage !== 'undefined' ? localStorage.getItem(pendingKey) : null
    if (waiting) { try { const w = JSON.parse(waiting) as { seen?: string; entries: { studentId: string; ticks: string[]; face: string | null }[] }; setRows(Object.fromEntries(w.entries.map((e) => [e.studentId, { ticks: e.ticks ?? [], face: e.face ?? null }]))); seen.current = w.seen; return } catch { /* broken copy: use the server */ } }
    setRows(server)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data])

  const [pending, setPending] = useState(false)
  const send = (body: string) => fetchApi<{ saved: number; stars: number; newer?: number; asOf?: string }>(`/api/groups/${groupId}/session-marks`, { method: 'POST', body })
  const withSeen = (body: string) => JSON.stringify({ ...JSON.parse(body), seen: seen.current })
  const keep = (body: string) => localStorage.setItem(pendingKey, withSeen(body))
  const newerStayed = (n: number) => notify.warning(L(`Marks sent. ${n} child(ren) were marked by somebody else after you: theirs stayed`, `العلامات اتبعتت. فيه ${n} طفل حد تاني علّمهم بعدك، فعلاماته هي اللي فضلت`))
  const save = useMutation({
    networkMode: 'always', // the default stops a save while offline: the button turned for ever and nothing was kept (S2656)
    mutationFn: async () => {
      const body = JSON.stringify({ date, entries: Object.entries(rows).map(([studentId, r]) => ({ studentId, ...r })) })
      if (typeof navigator !== 'undefined' && !navigator.onLine) { keep(body); return null }
      try { return await send(localStorage.getItem(pendingKey) ? withSeen(body) : body) } catch (e) { // on top of a waiting copy: its marks are as old as it is
        // fetchApi answers a dead connection with status 0 (Wi-Fi on but no internet: onLine still says true)
        if (noConnection(e)) { keep(body); return null }
        throw e
      }
    },
    onSuccess: (r) => {
      setDirty(false)
      if (!r) { setPending(true); notify.success(L('No internet — kept on this phone, it is sent when the internet is back', 'مفيش نت — اتحفظ على الموبايل وهيتبعت لوحده لما النت يرجع')); return }
      seen.current = r.asOf ?? seen.current
      localStorage.removeItem(pendingKey); setPending(false) // an older waiting copy must never overwrite what was just saved
      if (r.newer) newerStayed(r.newer)
      else notify.success(r.stars ? L(`Saved — ${r.stars} star(s) of the session 🌟`, `اتحفظ — ${r.stars} نجم حصة 🌟`) : L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: key })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  useEffect(() => {
    const flush = async () => {
      const body = localStorage.getItem(pendingKey)
      if (!body) { setPending(false); return }
      setPending(true)
      if (!navigator.onLine) return
      try {
        const r = await send(body)
        if (localStorage.getItem(pendingKey) === body) { localStorage.removeItem(pendingKey); setPending(false) } // not a copy kept meanwhile
        if (r.newer) newerStayed(r.newer)
        else notify.success(L('The marks kept on this phone were sent', 'العلامات اللي كانت على الموبايل اتبعتت'))
        qc.invalidateQueries({ queryKey: key })
      } catch (e) {
        if (noConnection(e)) return // still no internet: try again on the next «online»
        if (e instanceof ApiError && (e.status === 401 || e.status >= 500 || e.status === 429)) return // signed out / the server is busy: not a refusal, the copy waits
        localStorage.removeItem(pendingKey); setPending(false); notify.error((e as Error).message) // refused for good: say so, do not wait for ever
      }
    }
    flush()
    window.addEventListener('online', flush)
    return () => window.removeEventListener('online', flush)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingKey])
  const tell = useMutation({
    networkMode: 'always',
    mutationFn: () => fetchApi<{ told: number; already?: number }>(`/api/groups/${groupId}/session-marks`, { method: 'POST', body: JSON.stringify({ date, tell: true }) }),
    onSuccess: (r) => notify.success(!r.told && r.already ? L('The families were already told — nothing was sent again', 'الأهالي اتبعتلهم قبل كده — مفيش حاجة اتبعتت تاني') : L(`${r.told} famil(ies) told`, `اتبعت لـ ${r.told} أسرة`)),
    onError: (e: Error) => notify.error(e.message),
  })

  const present = useMemo(() => (q.data?.children ?? []).filter((c) => !c.absent), [q.data])
  if (q.isError || !q.data || !q.data.children.length) return null
  const d = q.data
  const t = (m: { ar: string; en: string }) => (ar ? m.ar : m.en)
  const set = (id: string, fn: (r: { ticks: string[]; face: string | null }) => { ticks: string[]; face: string | null }) => { setRows((x) => ({ ...x, [id]: fn(x[id] ?? { ticks: [], face: null }) })); setDirty(true) }
  const allTick = () => { setRows((x) => Object.fromEntries(Object.entries(x).map(([id, r]) => [id, present.some((c) => c.studentId === id) ? { ...r, ticks: d.marks.map((m) => m.key) } : r]))); setDirty(true) }
  const noFace = present.filter((c) => !rows[c.studentId]?.face).length // S2654: a gentle reminder
  const anySaved = d.children.some((c) => c.saved)

  return (
    <Card className="mt-4">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">✅ {L('Session marks', 'علامات الحصة')}{d.sessionNumber ? <span className="text-xs font-normal text-slate-500">· {L('session', 'حصة')} {d.sessionNumber}{(ar ? d.titleAr : d.titleEn) ? ` — ${ar ? d.titleAr : d.titleEn}` : ''}</span> : null}</CardTitle>
        <CardDescription>{L('✓ = did it alone. Empty = we follow it up next time (not a fail). The face is the child’s own opinion.', '✓ = عملها لوحده. فاضي = هنتابعها المرة الجاية (مش رسوب). الوش = رأي الطفل نفسه.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!d.marks.length && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">{L('This session has no marks yet — only the child’s face is recorded. Marks are added in the curriculum (session → «Session marks»).', 'الحصة دي لسه مالهاش علامات — هيتسجل وش الطفل بس. العلامات بتتضاف من المنهج (الحصة ← «علامات الحصة»).')}</p>}
        {d.canEdit && d.marks.length > 0 && present.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={allTick}><CheckCheck className="me-1 h-4 w-4" />{L('All ✓ (then untick who did not)', 'الكل ✓ (وبعدين شيل اللي ماعملش)')}</Button>
        )}
        <ul className="divide-y rounded-lg border">
          {d.children.map((c) => {
            const r = rows[c.studentId] ?? { ticks: [], face: null }
            return (
              <li key={c.studentId} className={`space-y-2 p-3 ${c.absent ? 'opacity-50' : ''}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{c.name}</span>
                  {c.absent && <span className="text-xs text-slate-500">{L('absent — skipped', 'غايب — متساب')}</span>}
                </div>
                {!c.absent && c.focus.length > 0 && (
                  <p className="flex items-center gap-1 text-xs text-violet-700"><Target className="h-3.5 w-3.5" />{L('Focus today on: ', 'ركّز النهارده على: ')}{c.focus.map(t).join(ar ? '، ' : ', ')}</p>
                )}
                {!c.absent && (
                  <div className="flex flex-wrap gap-2">
                    {d.marks.map((m) => {
                      const on = r.ticks.includes(m.key)
                      return (
                        <button key={m.key} type="button" disabled={!d.canEdit} aria-pressed={on} title={ar ? m.noteAr : m.noteEn}
                          onClick={() => set(c.studentId, (x) => ({ ...x, ticks: on ? x.ticks.filter((k) => k !== m.key) : [...x.ticks, m.key] }))}
                          className={`min-h-[40px] rounded-full border px-3 text-xs transition ${on ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                          {on ? '✓ ' : ''}{t(m)}
                        </button>
                      )
                    })}
                    <span className="mx-1 hidden h-8 w-px bg-slate-200 sm:inline-block" />
                    <div className="flex basis-full gap-2 sm:basis-auto">{FACES.map((f) => (
                      <button key={f.v} type="button" disabled={!d.canEdit} aria-pressed={r.face === f.v} aria-label={t(f)} title={t(f)}
                        onClick={() => set(c.studentId, (x) => ({ ...x, face: x.face === f.v ? null : f.v }))}
                        className={`h-10 w-10 rounded-full border text-lg transition ${r.face === f.v ? 'border-sky-500 bg-sky-50' : 'border-slate-200 bg-white grayscale-[60%]'}`}>{f.e}</button>
                    ))}</div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        {d.canEdit && noFace > 0 && noFace < present.length && <p className="text-xs text-amber-700">{L(`${noFace} child(ren) without a face yet`, `${noFace} طفل لسه من غير وش`)}</p>}
        {pending && <p className="rounded-md bg-sky-50 p-2 text-xs text-sky-800">📶 {L('Waiting for the internet — the marks are kept on this phone and sent by themselves.', 'مستني النت — العلامات محفوظة على الموبايل وهتتبعت لوحدها.')}</p>}
        {d.canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => save.mutate()} disabled={save.isPending || !dirty}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save the marks', 'احفظ العلامات')}</Button>
            {d.marks.length > 0 && <Button type="button" variant="outline" onClick={() => tell.mutate()} disabled={tell.isPending || dirty || pending || !anySaved}>{tell.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Send className="me-1 h-4 w-4" />}{L('Tell the families what each child did', 'ابعت للأهالي اللي كل طفل عمله')}</Button>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
