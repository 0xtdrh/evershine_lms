'use client'

/**
 * S320 + S363 + S366 + S372 (screens batch 1): 2–4 key numbers above a list. `ScreenNumbers` loads them from
 * /api/screens/<screen>/numbers (picked by the person's job title, else role; numbers come first and fast), each one can be
 * tapped to filter the list (`onPick`), and may show a small change against last month. Tones follow the status colours.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { fetchApi, DATA_WROTE_EVENT } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { TONES, type Tone } from './status-pill'
import { UP_IS_BAD, changeTone, type Screen } from '@/lib/screens/numbers'

export interface KeyNumber { key: string; label: string; value: number | string | null | undefined; tone?: Tone; change?: number | null; changeBy?: number | null; upIsBad?: boolean; active?: boolean; onClick?: () => void; href?: string; hint?: string }

/** Whole pounds for a number card (the screens below keep the piastres). */
export const cardMoney = (v: number, ar: boolean) => { const s = Math.round(v).toLocaleString('en-US'); return ar ? `${s} ج.م` : `EGP ${s}` }
/** Long values get a smaller font instead of spilling out of the card. */
const sizeFor = (v: unknown) => { const n = String(v ?? '').length; return n > 12 ? 'text-base md:text-lg' : n > 9 ? 'text-lg md:text-xl' : 'text-xl md:text-2xl' }

export function KeyNumbers({ items, loading }: { items: KeyNumber[]; loading?: boolean }) {
  if (!loading && !items.length) return null
  const shown = loading && !items.length ? [0, 1, 2, 3].map((i) => ({ key: `s${i}`, label: '', value: null } as KeyNumber)) : items
  return (
    <div data-testid="key-numbers" className={`grid grid-cols-2 gap-2 md:gap-3 ${shown.length >= 4 ? 'lg:grid-cols-4' : shown.length === 3 ? 'sm:grid-cols-3' : ''}`}>
      {shown.map((n) => {
        const t = TONES[n.tone ?? 'neutral']
        const body = (
          <>
            <span className={`block min-h-4 text-xs ${t.label}`}>{n.label}</span>
            <span className={`mt-0.5 flex min-w-0 flex-wrap items-baseline gap-x-1.5 font-bold tabular-nums [overflow-wrap:anywhere] ${sizeFor(n.value)} ${t.value}`}>
              {loading ? <span className="inline-block h-6 w-12 rounded bg-slate-200 motion-safe:animate-pulse" /> : (n.value ?? '—')}
              {!loading && n.change != null && n.change !== 0 && (
                <span data-testid="number-change" className={`text-xs font-medium ${changeTone(n.change, n.upIsBad ?? UP_IS_BAD.has(n.key)) === 'good' ? 'text-emerald-700' : 'text-rose-700'}`} title={L('Against the same period before', 'مقارنة بنفس المدة اللي قبلها')}>
                  {n.change > 0 ? '↑' : '↓'} {n.changeBy != null ? <>{Math.abs(n.changeBy).toLocaleString('en-US')} {n.change > 0 ? L('more', 'أكتر') : L('less', 'أقل')}</> : <>{Math.abs(n.change)}%</>}
                </span>
              )}
            </span>
            {n.hint && <span className="mt-0.5 block text-[11px] text-slate-500">{n.hint}</span>}
          </>
        )
        const cls = `min-w-0 rounded-xl border p-3 text-start transition ${t.box} ${n.active ? 'ring-2 ring-indigo-500' : ''}`
        if (n.href) return <a key={n.key} data-key={n.key} href={n.href} className={`${cls} hover:brightness-95`}>{body}</a>
        return n.onClick
          ? <button key={n.key} data-key={n.key} type="button" aria-pressed={!!n.active} onClick={n.onClick} className={`${cls} hover:brightness-95`}>{body}</button>
          : <div key={n.key} data-key={n.key} className={cls}>{body}</div>
      })}
    </div>
  )
}

export interface ScreenNumber { key: string; en: string; ar: string; value: number; money?: boolean; change?: number | null; changeBy?: number | null; ids?: string[] }

/** a number that needs a look gets its colour only when it is above zero */
const TONE_OF: Record<string, Tone> = {
  OVERDUE: 'wait', PARTIAL: 'wait', NO_GROUP: 'wait', AT_RISK: 'bad',
  BELOW_MIN: 'wait', NO_TEACHER: 'bad', SOON: 'new',
  OVERDUE_INV: 'bad', PROOFS: 'wait',
  LATE: 'bad', MINE_TODAY: 'wait',
  MISSING_WEEK: 'bad', ABSENT_TODAY: 'wait', UNPAID: 'wait', PARTIAL_INV: 'wait', WAIT_LONG: 'bad', FOR_GROUP: 'wait',
  CRM_LATE: 'bad', CRM_MINE: 'wait', CRM_TASKS: 'wait', CRM_HOT: 'new', C_OPEN: 'wait', C_LATE: 'bad', C_MINE: 'wait',
  RN_WAITING: 'wait', RN_NO: 'bad', W_TOPUPS: 'wait', W_WITHDRAW: 'wait', RF_PENDING: 'wait', TR_TRANSFERS: 'wait', TR_COUNTS: 'wait',
  TR_NOT_PLACED: 'bad', ST_STOPPED: 'wait', LV_PENDING: 'wait', AN_PENDING: 'wait', AN_ACK_WAIT: 'wait', SR_DRAFT: 'wait', LR_FAILED: 'bad', LR_NO_NOTE: 'wait',
}

export function useScreenNumbers(screen: Screen, campusId?: string) {
  const qc = useQueryClient()
  // S861 (12/12): after a change is saved on the screen (approve, reject…) the numbers reload at once, skipping the server's 2-minute copy
  const fresh = useRef(false)
  useEffect(() => {
    const on = () => { fresh.current = true; void qc.invalidateQueries({ queryKey: ['screen-numbers', screen] }) }
    window.addEventListener(DATA_WROTE_EVENT, on)
    return () => window.removeEventListener(DATA_WROTE_EVENT, on)
  }, [qc, screen])
  return useQuery({
    queryKey: ['screen-numbers', screen, campusId ?? ''],
    queryFn: () => {
      const q = new URLSearchParams()
      if (campusId) q.set('campusId', campusId)
      if (fresh.current) { q.set('fresh', '1'); fresh.current = false }
      const qs = q.toString()
      return fetchApi<ScreenNumber[]>(`/api/screens/${screen}/numbers${qs ? `?${qs}` : ''}`)
    },
    staleTime: 60_000,
  })
}

/**
 * The numbers of a screen. `pick` says what tapping a number does: a filter (returns active + onClick) or a link (href);
 * a number with neither is shown only.
 */
export function ScreenNumbers({ screen, campusId, pick }: {
  screen: Screen
  campusId?: string
  pick?: (n: ScreenNumber) => { active?: boolean; onClick?: () => void; href?: string } | undefined
}) {
  const ar = useI18n().locale === 'ar'
  const q = useScreenNumbers(screen, campusId)
  if (q.isError) return null
  const items: KeyNumber[] = (q.data ?? []).map((n) => ({
    key: n.key,
    label: ar ? n.ar : n.en,
    value: n.money ? cardMoney(n.value, ar) : n.value.toLocaleString('en-US'),
    tone: n.value > 0 ? TONE_OF[n.key] : undefined,
    change: n.change,
    changeBy: n.money ? null : n.changeBy,
    ...(pick?.(n) ?? {}),
  }))
  return <KeyNumbers items={items} loading={q.isLoading} />
}
