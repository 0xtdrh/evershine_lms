'use client'

/**
 * Rules & policies: blocks the portal of a parent until they accept the rules of each child's group (new group, or the
 * rules changed). One child + group per step; scroll to the end, tick, accept. The general agreements come first.
 * S995 (owner 14/12): a seat kept for the child has a time limit, so it is answered before the rules.
 */

import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { useGathering } from '@/components/portal/GatheringCard'
import { SeatOffers } from '@/components/portal/SeatOffers'
import { Armchair, ListChecks, Loader2 } from 'lucide-react'

interface Pending { groupId: string; studentId: string; student: string; group: string; place: string; level: string; updated: boolean; items: { source: string; en: string; ar: string }[]; hash: string }

export function GroupRulesGate() {
  const { pick, dir } = useI18n()
  const qc = useQueryClient()
  const { data: agreementsLeft } = useQuery({ queryKey: ['agreements-pending'], queryFn: () => fetchApi<{ blocking: boolean }[]>('/api/agreements/pending'), staleTime: 60_000 })
  const { data } = useQuery({ queryKey: ['group-rules-pending'], queryFn: () => fetchApi<Pending[]>('/api/guardian-portal/group-rules'), staleTime: 60_000 })
  const [read, setRead] = useState(false)
  const [ticked, setTicked] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const current = data?.[0]
  // the general agreements are accepted first (AgreementsGate) — the box exists only while this is true
  const due = !!current && !(agreementsLeft ?? []).some((a) => a.blocking)
  const [later, setLater] = useState(false)
  const seats = useGathering(due)
  const seatFirst = due && !later && !!seats.data?.offers.length
  // wait for the answer about seats, so the rules never flash first
  const shown = due && !seats.isLoading && !seatFirst

  useEffect(() => {
    setRead(false)
    setTicked(false)
    const el = box.current
    if (!el) return
    el.scrollTop = 0
    // 9/12: measured ONCE before, so a text that fits (nothing to scroll) could stay locked when the layout, the fonts,
    // the language or the screen size changed after that moment → the parent was stuck. Re-check whenever the box resizes.
    const fits = () => { if (el.scrollHeight <= el.clientHeight + 8) setRead(true) }
    fits()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fits) : null
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    const t = window.setTimeout(fits, 400)
    return () => { ro?.disconnect(); window.clearTimeout(t) }
  }, [current?.groupId, current?.studentId, current?.hash, shown])

  const accept = useMutation({
    mutationFn: (p: Pending) => fetchApi('/api/guardian-portal/group-rules', { method: 'POST', body: JSON.stringify({ groupId: p.groupId, studentId: p.studentId, hash: p.hash }) }),
    onSuccess: () => { notify.success(pick('Accepted ✓', 'اتسجلت ✓'), { duration: 2500 }); qc.invalidateQueries({ queryKey: ['group-rules-pending'] }) },
    onError: (e: Error) => { notify.error(e.message); qc.invalidateQueries({ queryKey: ['group-rules-pending'] }) },
  })

  // owner 22/11: a family with several kids in groups that share the SAME rules (same fingerprint) accepts them in one go.
  // Each group still gets its own acceptance row (hash, IP, device), and only identical texts are grouped — nothing unread is accepted.
  const same = (data ?? []).filter((p) => p.hash === current?.hash)
  const acceptSame = useMutation({
    mutationFn: async (list: Pending[]) => { for (const p of list) await fetchApi('/api/guardian-portal/group-rules', { method: 'POST', body: JSON.stringify({ groupId: p.groupId, studentId: p.studentId, hash: p.hash }) }) },
    onSuccess: () => { notify.success(pick('Accepted ✓', 'اتسجلت ✓'), { duration: 2500 }); qc.invalidateQueries({ queryKey: ['group-rules-pending'] }) },
    onError: (e: Error) => { notify.error(e.message); qc.invalidateQueries({ queryKey: ['group-rules-pending'] }) },
  })

  if (seatFirst) return (
    <div data-turn="2" data-testid="seat-first" className="fixed inset-0 z-[94] flex items-center justify-center bg-black/60 p-3 print:hidden" dir={dir} role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <p className="flex items-center gap-2 text-lg font-bold text-slate-900"><Armchair className="h-5 w-5 text-sky-700" />{pick('A seat is waiting for your answer', 'فيه مكان مستني ردك')}</p>
        <SeatOffers />
        <Button variant="ghost" className="min-h-11" onClick={() => setLater(true)}>{pick('Later', 'بعدين')}</Button>
      </div>
    </div>
  )
  if (!shown || !current) return null
  return (
    <div data-turn="2" className="fixed inset-0 z-[94] flex items-center justify-center bg-black/60 p-3 print:hidden" dir={dir} role="dialog" aria-modal="true">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-slate-100 p-5">
          <p className="flex items-center gap-2 text-lg font-bold text-slate-900"><ListChecks className="h-5 w-5 text-indigo-600" />{pick('Group rules', 'قواعد الجروب')}</p>
          <p className="text-sm text-slate-600">{current.student} · {current.group}{current.level ? ` · ${current.level}` : ''}{current.place ? ` · ${current.place}` : ''}</p>
          {current.updated && <p className="text-xs text-amber-700">{pick('The rules were updated — please read them again.', 'القواعد اتغيرت — من فضلك اقراها تاني.')}</p>}
          {(data?.length ?? 0) > 1 && <p className="mt-1 text-xs font-semibold text-indigo-700">{pick(`${data!.length} groups to accept`, `${arCount(data!.length, AR_NOUN.group)} محتاجين موافقة`)}</p>}
        </div>
        <div
          ref={box}
          onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setRead(true) }}
          className="m-5 flex-1 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed text-slate-700"
        >
          <ol className="list-decimal space-y-1.5 ps-5">{current.items.map((x, i) => <li key={i}>{pick(x.en, x.ar)}</li>)}</ol>
        </div>
        <div className="space-y-3 border-t border-slate-100 p-5">
          {!read && <p className="text-xs text-slate-500">{pick('Scroll to the end to continue.', 'انزل لآخر القواعد عشان تكمّل.')}</p>}
          <label className={`flex items-center gap-2 text-sm font-medium ${read ? 'text-slate-800' : 'text-slate-400'}`}>
            <input type="checkbox" className="h-4 w-4" disabled={!read} checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
            {pick('I have read the group rules and I accept them', 'قريت قواعد الجروب وموافق عليها')}
          </label>
          {/* S12: with 2+ groups that share these rules, «accept for all» is the main button and «this group only» the second */}
          {same.length > 1 && (
            <Button className="w-full" disabled={!ticked || accept.isPending || acceptSame.isPending} onClick={() => acceptSame.mutate(same)}>
              {acceptSame.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{pick(`Accept for all ${same.length} groups with these same rules`, `موافق على كل الجروبات اللي ليها نفس القواعد (${same.length})`)}
            </Button>
          )}
          <Button variant={same.length > 1 ? 'outline' : 'default'} className="w-full" disabled={!ticked || accept.isPending || acceptSame.isPending} onClick={() => accept.mutate(current)}>
            {accept.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{same.length > 1 ? pick('Accept for this group only', 'موافق على الجروب ده بس') : pick('Accept', 'موافق')}
          </Button>
        </div>
      </div>
    </div>
  )
}
