'use client'

/** Events batch 5 — company settings of the special kinds: birthday packages (S1193), Google review (S1288), second date (S1201), volunteers (S1198), the evening message (S1287), the weather (S1283). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { BirthdayPack, SpecialSettings } from '@/lib/events/special-rules'
import { lab } from './EditorExtras'

function Num({ label, value, min, max, off, set }: { label: string; value: number; min: number; max: number; off: boolean; set: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">{label}<Input className="h-10 w-20 shrink-0 bg-white text-center" inputMode="numeric" disabled={off} value={text ?? value} onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== null) set(Math.min(max, Math.max(min, Math.round(Number(text)) || min))); setText(null) }} /></label>
}
const Check = ({ on, off, set, children }: { on: boolean; off: boolean; set: (v: boolean) => void; children: React.ReactNode }) => <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 shrink-0" disabled={off} checked={on} onChange={(e) => set(e.target.checked)} /> {children}</label>

const newPack = (): BirthdayPack => ({ id: Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x'), ar: '', en: '', kids: 10, minutes: 120, price: 0, textAr: '', textEn: '' })

export function SpecialSettingsCard() {
  useI18n()
  const { can } = useMyPermissions()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['event-special-settings'], queryFn: () => fetchApi<SpecialSettings>('/api/events/special-settings') })
  const [edit, setEdit] = useState<SpecialSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const v = edit ?? data
  if (!v) return null
  const off = !can('events', 'approve'), b = v.birthday
  const set = (p: Partial<SpecialSettings>) => setEdit({ ...v, ...p })
  const bday = (p: Partial<typeof b>) => set({ birthday: { ...b, ...p } })
  const pack = (i: number, p: Partial<BirthdayPack>) => bday({ packs: b.packs.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/special-settings', { method: 'PUT', body: JSON.stringify({ ...v, googleUrl: v.googleUrl || null }) }); await qc.invalidateQueries({ queryKey: ['event-special-settings'] }); setEdit(null); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">🎂 {L('Robotics birthdays', 'أعياد ميلاد روبوتيكس')}</h2>
        <Check on={b.on} off={off} set={(on) => bday({ on })}>{L('Families can ask for a birthday from their events page', 'العيلات تقدر تطلب عيد ميلاد من صفحة الفعاليات')}</Check>
        {b.on && !b.packs.length && <p className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900">{L('Add one package at least; families see nothing before that.', 'ضيف باقة واحدة على الأقل، العيلات مش هتشوف حاجة قبل كده.')}</p>}
        {b.packs.map((p, i) => (
          <div key={p.id} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_5rem_5rem_6rem_auto] sm:items-end">
              <label className="block"><span className={lab}>{L('Name (Arabic)', 'الاسم (عربي)')}</span><Input dir="rtl" disabled={off} value={p.ar} maxLength={80} onChange={(e) => pack(i, { ar: e.target.value })} /></label>
              <label className="block"><span className={lab}>{L('Name (English)', 'الاسم (إنجليزي)')}</span><Input dir="ltr" disabled={off} value={p.en} maxLength={80} onChange={(e) => pack(i, { en: e.target.value })} /></label>
              <label className="block"><span className={lab}>{L('Children', 'كام طفل')}</span><Input inputMode="numeric" disabled={off} value={p.kids} onChange={(e) => pack(i, { kids: Math.min(200, Math.floor(Number(e.target.value) || 0)) })} /></label>
              <label className="block"><span className={lab}>{L('Minutes', 'دقايق')}</span><Input inputMode="numeric" disabled={off} value={p.minutes} onChange={(e) => pack(i, { minutes: Math.min(600, Math.floor(Number(e.target.value) || 0)) })} /></label>
              <label className="block"><span className={lab}>{L('Price', 'السعر')}</span><Input inputMode="decimal" disabled={off} value={p.price} onChange={(e) => pack(i, { price: Math.max(0, Number(e.target.value) || 0) })} /></label>
              {!off && <Button type="button" variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} onClick={() => bday({ packs: b.packs.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>}
            </div>
            <label className="block"><span className={lab}>{L('What is in it', 'فيها إيه')}</span><Input disabled={off} value={p.textAr} maxLength={400} onChange={(e) => pack(i, { textAr: e.target.value })} placeholder={L('A robot challenge, a cake corner, a gift for the birthday child', 'تحدي روبوت، وركن التورتة، وهدية لصاحب العيد')} /></label>
          </div>
        ))}
        {!off && b.packs.length < 8 && <Button type="button" size="sm" variant="outline" onClick={() => bday({ packs: [...b.packs, newPack()] })}><Plus className="me-1 h-4 w-4" /> {L('Add a package', 'ضيف باقة')}</Button>}
        <div className="grid gap-2 sm:grid-cols-2">
          <Num label={L('Days between the request and the party', 'كام يوم بين الطلب والحفلة')} value={b.daysBefore} min={1} max={60} off={off} set={(daysBefore) => bday({ daysBefore })} />
          <Num label={L('Each child over the package (EGP)', 'كل طفل زيادة عن الباقة (جنيه)')} value={b.extraChild} min={0} max={10000} off={off} set={(extraChild) => bday({ extraChild })} />
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-semibold text-slate-900">{L('Every event', 'كل الفعاليات')}</h2>
        <label className="block"><span className={lab}>{L('Google review link (shown to a family that gave 5 of 5)', 'لينك تقييم Google (بيظهر للعيلة اللي قيّمت 5 من 5)')}</span><Input dir="ltr" disabled={off} value={v.googleUrl ?? ''} onChange={(e) => set({ googleUrl: e.target.value.trim() || null })} placeholder="https://g.page/r/…" /></label>
        <div className="grid gap-2 sm:grid-cols-2">
          <Num label={L('Suggest a second date when this many wait', 'اقترح ميعاد تاني لما يستنى كام طفل')} value={v.secondAt} min={1} max={200} off={off} set={(secondAt) => set({ secondAt })} />
          <Num label={L('The youngest volunteer', 'أصغر سن للمتطوّع')} value={v.volunteerAge} min={8} max={21} off={off} set={(volunteerAge) => set({ volunteerAge })} />
        </div>
        <Check on={v.brief.on} off={off} set={(on) => set({ brief: { ...v.brief, on } })}>{L('The evening before, the team gets the place, the time and the numbers', 'الليلة اللي قبلها، الفريق بيوصله المكان والميعاد والأعداد')}</Check>
        {v.brief.on && <Num label={L('At what hour (24)', 'الساعة كام (24)')} value={v.brief.hour} min={14} max={22} off={off} set={(hour) => set({ brief: { ...v.brief, hour } })} />}
        <Check on={v.weather.on} off={off} set={(on) => set({ weather: { ...v.weather, on } })}>{L('Check the weather of trips and outside events (3 days before)', 'راجع الجو للرحلات والفعاليات اللي بره (قبلها بـ 3 أيام)')}</Check>
        {v.weather.on && <div className="grid gap-2 sm:grid-cols-2">
          <Num label={L('Too hot from (°C)', 'حر زيادة من (درجة)')} value={v.weather.heat} min={25} max={55} off={off} set={(heat) => set({ weather: { ...v.weather, heat } })} />
          <Num label={L('Too windy from (km/h)', 'هوا زيادة من (كم/س)')} value={v.weather.wind} min={10} max={120} off={off} set={(wind) => set({ weather: { ...v.weather, wind } })} />
        </div>}
      </section>
      {!off && edit && <Button disabled={busy} onClick={save}>{L('Save', 'احفظ')}</Button>}
    </div>
  )
}
