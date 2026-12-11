'use client'

/** Partners B1: the small shared pieces of the partner portal (fetch with `as=`, numbers, empty states, dates). */
import { fetchApi } from '@/lib/api-client'
import { L, dayName } from '@/lib/i18n/client'

/** every portal request carries the staff «look as» choice (a partner person never has one) */
export function portalUrl(path: string, as: string | null) {
  return as ? `${path}${path.includes('?') ? '&' : '?'}as=${encodeURIComponent(as)}` : path
}
export const get = <T,>(path: string, as: string | null) => fetchApi<T>(portalUrl(path, as))
export const send = <T,>(path: string, as: string | null, method: string, body: unknown) => fetchApi<T>(portalUrl(path, as), { method, body: JSON.stringify(body) })

export const bi = (o: { en: string; ar: string }) => L(o.en, o.ar)
export const slotsText = (slots: { dayOfWeek: number; time: string }[]) => (slots.length ? slots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join(' · ') : L('No times yet', 'لسه مفيش مواعيد'))
export const dayText = (d: string, locale: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

export function Num({ label, value, tone }: { label: string; value: React.ReactNode; tone?: 'good' | 'bad' | 'wait' }) {
  const c = tone === 'bad' ? 'text-rose-700' : tone === 'good' ? 'text-emerald-700' : tone === 'wait' ? 'text-amber-700' : 'text-slate-900'
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${c}`}>{value}</p>
    </div>
  )
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{children}</div>
}
export function Loading() {
  return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-slate-100" />)}</div>
}
export function Failed({ error }: { error: unknown }) {
  const m = error instanceof Error ? error.message : ''
  return <Empty>{m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.')}</Empty>
}

export const pctTone = (p: number | null) => (p == null ? undefined : p >= 80 ? 'good' : p >= 60 ? 'wait' : 'bad') as 'good' | 'wait' | 'bad' | undefined
export const STATUS_DOT: Record<string, string> = { PRESENT: 'bg-emerald-500', LATE: 'bg-amber-400', ABSENT: 'bg-rose-500', EXCUSED: 'bg-sky-400' }
export const statusWord = (s: string | null) => (s === 'PRESENT' ? L('Present', 'حاضر') : s === 'LATE' ? L('Late', 'متأخر') : s === 'ABSENT' ? L('Absent', 'غايب') : s === 'EXCUSED' ? L('Excused', 'بعذر') : L('No record', 'مفيش تسجيل'))
