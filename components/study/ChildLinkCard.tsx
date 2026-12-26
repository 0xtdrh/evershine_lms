'use client'

/** S2798: «follow-up link» — the branch sends a parent a link on WhatsApp, or the parent shares it at home; it opens without a password and can be stopped. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Link2, MessageCircle, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

interface One { id: string; token: string; expiresAt: string; views: number; guardianId: string | null }
interface Data { links: One[]; guardians: { id: string; name: string; whatsapp: string | null }[] }
const DAYS = [7, 30, 90] as const
const date = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

export function ChildLinkCard({ studentId, name, staff }: { studentId: string; name: string; staff?: boolean }) {
  const qc = useQueryClient(), key = ['child-link', studentId]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/students/${studentId}/report-link`), retry: false })
  const [days, setDays] = useState<number>(30), [busy, setBusy] = useState(false)
  if (!data) return null
  const url = (l: One) => `${window.location.origin}/r/${l.token}`
  const text = (l: One) => encodeURIComponent(L(`${name}'s follow-up at TechNova, open until ${date(l.expiresAt)} without a password:\n${url(l)}`, `متابعة ${name} في TechNova، بتفتح من غير باسورد لحد ${date(l.expiresAt)}:\n${url(l)}`))
  const act = async (f: () => Promise<unknown>) => { setBusy(true); try { await f() } catch (e) { notify.error((e as Error).message) } finally { setBusy(false); void qc.invalidateQueries({ queryKey: key }) } }
  const make = (guardianId?: string) => act(() => fetchApi(`/api/students/${studentId}/report-link`, { method: 'POST', body: JSON.stringify({ days, guardianId }) }))
  const sent = (guardianId: string) => { void fetchApi('/api/contact-logs', { method: 'POST', body: JSON.stringify({ studentId, guardianId, channel: 'WHATSAPP', reason: 'LEVEL', summary: 'Follow-up link sent · اتبعت لينك المتابعة', auto: true }) }).catch(() => {}) }
  const row = (l: One, wa: string) => (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">{L(`Open until ${date(l.expiresAt)} · opened ${l.views} time(s)`, `مفتوح لحد ${date(l.expiresAt)} · ${l.views ? `اتفتح ${arCount(l.views, AR_NOUN.time)}` : 'لسه ماتفتحش'}`)}</p>
      <div className="flex flex-wrap gap-2">
        <a href={wa} target="_blank" rel="noreferrer" onClick={() => { if (l.guardianId) sent(l.guardianId) }} className="inline-flex min-h-11 items-center gap-1 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white"><MessageCircle className="h-4 w-4" />{L('Send on WhatsApp', 'ابعت على واتساب')}</a>
        <Button variant="outline" className="min-h-11 gap-1" onClick={() => { void navigator.clipboard.writeText(url(l)).then(() => notify.success(L('Copied', 'اتنسخ'))) }}><Copy className="h-4 w-4" />{L('Copy', 'انسخ')}</Button>
        <Button variant="ghost" className="min-h-11 gap-1 text-rose-700" disabled={busy} onClick={() => act(() => fetchApi(`/api/students/${studentId}/report-link?link=${l.id}`, { method: 'DELETE' }))}><Trash2 className="h-4 w-4" />{L('Stop it', 'وقّفه')}</Button>
      </div>
    </div>
  )
  const makeBtn = (g?: string) => <Button className="min-h-11 gap-1" disabled={busy} onClick={() => make(g)}><Link2 className="h-4 w-4" />{L('Make the link', 'اعمل اللينك')}</Button>
  const mine = data.links.find((l) => !l.guardianId)
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm" data-testid="child-link">
      <div><h2 className="font-bold text-slate-900">🔗 {L('Follow-up link', 'لينك المتابعة')}</h2><p className="text-xs text-slate-600">{L('Opens his attendance, homework and the instructor’s words without a password. No money, phones, photo or place in it.', 'بيفتح حضوره وواجباته وكلمة المدرب من غير باسورد. من غير فلوس ولا أرقام ولا صورة ولا مكان.')}</p></div>
      <div className="flex flex-wrap items-center gap-2"><span className="text-xs text-slate-600">{L('Open for', 'يفضل مفتوح')}</span>{DAYS.map((d) => <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`min-h-11 rounded-full border px-3 text-sm ${days === d ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-700'}`}>{L(`${d} days`, arCount(d, AR_NOUN.day))}</button>)}</div>
      {staff ? data.guardians.map((g) => { const l = data.links.find((x) => x.guardianId === g.id); return <div key={g.id} className="space-y-2 border-t border-slate-100 pt-3"><p className="font-semibold text-slate-800">{g.name}</p>{l ? row(l, `${g.whatsapp ?? 'https://wa.me/'}?text=${text(l)}`) : makeBtn(g.id)}</div> })
        : mine ? row(mine, `https://wa.me/?text=${text(mine)}`) : makeBtn()}
      {staff && !data.guardians.length && <p className="text-slate-500">{L('No parent is linked to this child.', 'مفيش ولي أمر مربوط بالطفل ده.')}</p>}
    </section>
  )
}
