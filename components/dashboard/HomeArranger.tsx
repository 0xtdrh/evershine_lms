'use client'

/**
 * S330 (screens batch 3-ب, owner 4/12): each person hides / reorders the cards of their own home page. The choice is kept on
 * the server (GET/PUT /api/me/home-cards), so it is the same on the phone and the computer. «Back to the usual» = the role's order.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Eye, EyeOff, LayoutList } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { arrangeHome, HOME_CARDS, homeEditorList, roleHome, type HomeCard, type HomePref } from '@/lib/home/cards'

export function useHomeCards(role: string) {
  const q = useQuery({
    queryKey: ['home-cards'],
    queryFn: () => fetchApi<{ pref: HomePref | null }>('/api/me/home-cards'),
    enabled: !!role,
    staleTime: 10 * 60_000,
  })
  const defaults = roleHome(role)
  // while loading, the role's order (no jump for people who never changed it)
  return { cards: arrangeHome(defaults, q.data?.pref ?? null), pref: q.data?.pref ?? null, defaults }
}

export function HomeArranger({ role }: { role: string }) {
  useI18n()
  const qc = useQueryClient()
  const { pref, defaults } = useHomeCards(role)
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<{ key: HomeCard; hidden: boolean }[]>([])
  const start = () => { setList(homeEditorList(defaults, pref)); setOpen(true) }
  const save = useMutation({
    mutationFn: (body: object) => fetchApi<{ pref: HomePref | null }>('/api/me/home-cards', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: (d) => { qc.setQueryData(['home-cards'], d); setOpen(false); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const move = (i: number, by: number) => {
    const j = i + by
    if (j < 0 || j >= list.length) return
    const next = [...list]
    ;[next[i], next[j]] = [next[j], next[i]]
    setList(next)
  }
  return (
    <>
      <button type="button" onClick={start} data-testid="home-arrange" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-50">
        <LayoutList className="h-4 w-4" />{L('Arrange my home', 'رتّب رئيسيتي')}
      </button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={L('Arrange my home', 'رتّب رئيسيتي')}>
        <p className="mb-3 text-xs text-slate-500">{L('Hide what you do not use and move up what you open first. It follows your account to any device.', 'خبّي اللي مش بتستخدمه وطلّع لفوق اللي بتفتحه الأول. الترتيب بيتحفظ لحسابك على أي جهاز.')}</p>
        <ul className="space-y-1.5" data-testid="home-arrange-list">
          {list.map((c, i) => (
            <li key={c.key} data-card={c.key} className={`flex items-center gap-2 rounded-xl border p-2 ${c.hidden ? 'border-dashed border-slate-200 opacity-60' : 'border-slate-200'}`}>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-slate-800">{L(HOME_CARDS[c.key].en, HOME_CARDS[c.key].ar)}</span>
              <button type="button" aria-label={L('Up', 'لفوق')} disabled={i === 0} onClick={() => move(i, -1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
              <button type="button" aria-label={L('Down', 'لتحت')} disabled={i === list.length - 1} onClick={() => move(i, 1)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
              <button type="button" data-toggle={c.key} aria-label={c.hidden ? L('Show', 'اظهر') : L('Hide', 'خبّي')} onClick={() => setList(list.map((x, k) => (k === i ? { ...x, hidden: !x.hidden } : x)))} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                {c.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex gap-2">
          <button type="button" disabled={save.isPending} onClick={() => save.mutate({ order: list.map((c) => c.key), hidden: list.filter((c) => c.hidden).map((c) => c.key) })} data-testid="home-arrange-save" className="min-h-11 flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
          <button type="button" disabled={save.isPending} onClick={() => save.mutate({ reset: true })} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-600">{L('Back to the usual', 'رجّع الترتيب العادي')}</button>
        </div>
      </BottomSheet>
    </>
  )
}
