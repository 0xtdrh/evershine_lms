'use client'

/** S1331: the settings of the guests' passport — the company's defaults (Guests tab) and one event's own choices (its editor). Same fields, same words. */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { nextDrop, rewardNow, type EventGuest, type GuestSettings } from '@/lib/events/guest-rules'

type Shared = Pick<GuestSettings, 'on' | 'gift' | 'reward' | 'rewardPct' | 'rewardDays' | 'weeklyStep'>
const sel = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
const lab = 'mb-1 block text-xs font-medium text-slate-600'

function NumberBox({ label, value, min, max, set }: { label: string; value: number; min: number; max: number; set: (n: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  // typed freely, put inside the limits when the person leaves the box
  return <label className="block"><span className={lab}>{label}</span><Input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} onBlur={() => { const n = Math.min(max, Math.max(min, Math.round(Number(text)) || min)); setText(String(n)); set(n) }} /></label>
}

/** «20% → 15% → 10%» in words, so the manager sees what the weekly step does. */
function Steps({ v }: { v: Shared }) {
  if (!v.reward) return null
  const at = new Date(0), out = [v.rewardPct]
  for (let w = 0, d = nextDrop(v.rewardPct, v.weeklyStep, at, at); d && w < 10; w++) { out.push(d.pct); d = nextDrop(v.rewardPct, v.weeklyStep, at, d.at) }
  const last = rewardNow(v.rewardPct, v.weeklyStep, at, new Date(400 * 86_400_000))
  return <p className="text-xs text-slate-600">{out.length > 1 ? L(`Each week: ${out.map((x) => `${x}%`).join(' → ')}, then it stays ${last}%.`, `كل أسبوع: ${out.map((x) => `${x}%`).join(' ← ')}، وبعدها يفضل ${last}%.`) : L(`It stays ${v.rewardPct}%.`, `يفضل ${v.rewardPct}%.`)} {L('The code is given when the gift is finished.', 'الكود بيتبعت لما الهدية تخلص.')}</p>
}

function Fields({ v, set }: { v: Shared; set: (p: Partial<Shared>) => void }) {
  return (
    <>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={v.on} onChange={(e) => set({ on: e.target.checked })} /><span>{L('Every child who came gets a TechNova passport page (a secret link on WhatsApp)', 'كل طفل حضر ياخد صفحة باسبور TechNova (لينك سري على واتساب)')}</span></label>
      {v.on && (
        <>
          <label className="block"><span className={lab}>{L('The gift for a guest (once per child, not for our own students)', 'هدية الضيف (مرة واحدة للطفل، ومش لطلابنا)')}</span>
            <select className={sel} value={v.gift} onChange={(e) => set({ gift: e.target.value as Shared['gift'] })}>
              <option value="PART">{L('A video of a real lesson — chosen by the child’s age and tests', 'فيديو من حصة حقيقية — بيتختار بسنّه واختباراته')}</option>
              <option value="COURSE">{L('The gift course (a full recorded course)', 'الكورس الهدية (كورس مسجّل كامل)')}</option>
              <option value="NONE">{L('No gift', 'من غير هدية')}</option>
            </select></label>
          {v.gift !== 'NONE' && (
            <>
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={v.reward} onChange={(e) => set({ reward: e.target.checked })} /><span>{L('A discount when he finishes the gift', 'خصم لما يخلّص الهدية')}</span></label>
              {v.reward && (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <NumberBox label={L('Discount %', 'الخصم %')} value={v.rewardPct} min={1} max={50} set={(rewardPct) => set({ rewardPct })} />
                    <NumberBox label={L('Less each week', 'يقل كل أسبوع')} value={v.weeklyStep} min={0} max={25} set={(weeklyStep) => set({ weeklyStep })} />
                    <NumberBox label={L('The code lives (days)', 'الكود صالح (يوم)')} value={v.rewardDays} min={1} max={60} set={(rewardDays) => set({ rewardDays })} />
                  </div>
                  <Steps v={v} />
                </>
              )}
            </>
          )}
        </>
      )}
    </>
  )
}

const useSettings = (subjectId?: string | null) => useQuery({ queryKey: ['event-guest-settings', subjectId ?? ''], queryFn: () => fetchApi<{ settings: GuestSettings; skills: { id: string; nameEn: string; nameAr: string }[] }>(`/api/events/guest-settings${subjectId ? `?subjectId=${subjectId}` : ''}`) })

/** In the event editor: the company's values until the manager changes one here. */
export function EventGuestFields({ value, subjectId, onChange }: { value: EventGuest | null | undefined; subjectId: string | null; onChange: (v: EventGuest) => void }) {
  useI18n()
  const { data } = useSettings(subjectId)
  if (!data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const v = { ...data.settings, ...value }
  const picked = value?.skillIds ?? []
  return (
    <div className="space-y-3">
      <Fields v={v} set={(p) => onChange({ ...value, ...p })} />
      {v.on && data.skills.length > 0 && (
        <div><span className={lab}>{L('Skills the children try (shown on the passport)', 'المهارات اللي الأطفال هيجرّبوها (بتظهر في الباسبور)')}</span>
          <div className="flex flex-wrap gap-1.5">{data.skills.map((s) => { const on = picked.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} disabled={!on && picked.length >= 8} onClick={() => onChange({ ...value, skillIds: on ? picked.filter((x) => x !== s.id) : [...picked, s.id] })} className={`rounded-full border px-3 py-1 text-sm ${on ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-slate-200 text-slate-600'}`}>{on ? '✓ ' : ''}{L(s.nameEn, s.nameAr)}</button> })}</div>
        </div>
      )}
    </div>
  )
}

/** The company's defaults + the timing (Guests tab). */
export function GuestSettingsCard() {
  useI18n()
  const { can } = useMyPermissions()
  const qc = useQueryClient()
  const { data } = useSettings()
  const [v, setV] = useState<GuestSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const now = v ?? data?.settings
  if (!now || !can('events', 'approve')) return null
  const set = (p: Partial<GuestSettings>) => setV({ ...now, ...p })
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/guest-settings', { method: 'PUT', body: JSON.stringify(now) }); notify.success(L('Saved', 'اتحفظ')); setV(null); await qc.invalidateQueries({ queryKey: ['event-guest-settings'] }) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <details id="guest-settings" className="rounded-2xl border border-slate-200 bg-white p-3">
      <summary className="min-h-8 cursor-pointer text-sm font-semibold text-slate-800">⚙️ {L('Passport and gift settings', 'إعدادات الباسبور والهدية')}</summary>
      <div className="mt-3 space-y-3">
        <p className="text-xs text-slate-500">{L('For every event. One event can have its own choices from its edit screen.', 'لكل الفعاليات. وأي فعالية ممكن يبقى ليها اختيارات لوحدها من شاشة تعديلها.')}</p>
        <Fields v={now} set={set} />
        {now.on && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <NumberBox label={L('Send after closing (hours)', 'يتبعت بعد القفل (ساعة)')} value={now.sendAfterHours} min={0} max={72} set={(sendAfterHours) => set({ sendAfterHours })} />
            <NumberBox label={L('Reminder after (days)', 'تذكير بعد (يوم)')} value={now.remindDays} min={1} max={30} set={(remindDays) => set({ remindDays })} />
            <NumberBox label={L('The link lives (days)', 'اللينك يعيش (يوم)')} value={now.linkDays} min={7} max={365} set={(linkDays) => set({ linkDays })} />
            <NumberBox label={L('Gift plays at most', 'مرات تشغيل الهدية')} value={now.maxPlays} min={1} max={50} set={(maxPlays) => set({ maxPlays })} />
          </div>
        )}
        <Button size="sm" disabled={busy || !v} onClick={() => void save()}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>
      </div>
    </details>
  )
}
