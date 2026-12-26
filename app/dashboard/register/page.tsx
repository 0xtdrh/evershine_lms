'use client'

/**
 * 6-1-ب: the branch desk — the same 3 screens; the mobile first (a known family shows its children). RBAC family_accounts:create.
 * Tab «Settings» (platform_settings:update: the management only, S2646): the seat-hold hours + every sentence of the registration page (owner 1/12)
 * + which instructors show their photo on the group card (d4 S426, owner 6/12).
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { RegisterWizard } from '@/components/register/RegisterWizard'
import { InstructorPhotos } from '@/components/register/InstructorPhotos'
import { RegisterFeedbackSummary } from '@/components/register/WelcomeCards'
import { DEFAULT_TEXTS, TEXT_KEYS, TEXT_LABEL, fillText, type RegisterSettings } from '@/lib/register/settings'

export default function DeskRegisterPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  if (ready && !can('family_accounts', 'create')) return <AccessDenied title={L('Quick registration', 'تسجيل سريع')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const settings = can('platform_settings', 'update')
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <div className="mx-auto max-w-xl space-y-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{L('Quick registration', 'تسجيل سريع')}</h1>
          <p className="text-sm text-slate-500">{L('A family at the branch: mobile → children → group → done.', 'عيلة في الفرع: الموبايل ← الأولاد ← الجروب ← خلاص.')}</p>
        </div>
        {settings && (
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            {[['', L('Register', 'سجّل')], ['settings', L('Settings', 'الإعدادات')]].map(([k, label]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 rounded-lg ${(tab ?? '') === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>
            ))}
          </div>
        )}
      </div>
      {ready && (tab === 'settings' && settings ? <SettingsPanel /> : <RegisterWizard mode="STAFF" />)}
    </div>
  )
}

function SettingsPanel() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['register-settings'], queryFn: () => fetchApi<RegisterSettings>('/api/public/register/settings') })
  const [s, setS] = useState<RegisterSettings | null>(null)
  useEffect(() => { if (data) setS(data) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi<RegisterSettings>('/api/register/settings', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: (x) => { qc.setQueryData(['register-settings'], x); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!s) return null
  const inp = 'w-full rounded-xl border border-slate-200 bg-white p-3 text-sm'
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <label className="block space-y-1 text-sm font-semibold text-slate-700">{L('Seat held until payment (working hours)', 'المكان محجوز لحد الدفع (ساعات عمل)')}
          <input type="number" min={1} max={240} className={`${inp} h-11`} value={s.holdWorkingHours} onChange={(e) => setS({ ...s, holdWorkingHours: Number(e.target.value) })} />
        </label>
        <p className="text-xs text-slate-500">{L('Working hours = the CRM working days and hours (Friday off by default). Write {hours} in a sentence and it shows this number.', 'ساعات العمل = أيام وساعات العمل في إعدادات متابعة العملاء (الجمعة إجازة). اكتب {hours} في أي جملة وهتظهر بالرقم ده.')}</p>
        <label className="block space-y-1 pt-2 text-sm font-semibold text-slate-700">{L('A freed seat waits for the first in the queue (hours)', 'المكان اللي فضي يستنى أول واحد في الطابور (ساعات)')}
          <input type="number" min={1} max={72} className={`${inp} h-11`} value={s.offerHours} onChange={(e) => setS({ ...s, offerHours: Number(e.target.value) })} />
        </label>
        <p className="text-xs text-slate-500">{L('After that, the seat is offered to the next family by itself.', 'بعدها المكان بيتعرض على العيلة اللي بعدها لوحده.')}</p>
        <label className="block space-y-1 pt-2 text-sm font-semibold text-slate-700">{L('The price the family saw when it booked is kept for (days)', 'السعر اللي الأسرة شافته وقت الحجز بيفضل محفوظ (أيام)')}
          <input type="number" min={0} max={90} className={`${inp} h-11`} value={s.priceHoldDays} onChange={(e) => setS({ ...s, priceHoldDays: Number(e.target.value) })} />
        </label>
        <p className="text-xs text-slate-500">{L('If the price goes up in these days the family still pays the old one. A lower price is always given. 0 = off.', 'لو السعر زاد في الأيام دي الأسرة بتدفع القديم. ولو قلّ بتاخد الأقل. صفر = مقفول.')}</p>
      </section>
      {TEXT_KEYS.map((k) => (
        <section key={k} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-800">{L(TEXT_LABEL[k].en, TEXT_LABEL[k].ar)}</h2>
            <button type="button" onClick={() => setS({ ...s, texts: { ...s.texts, [k]: DEFAULT_TEXTS[k] } })} className="min-h-9 text-xs font-semibold text-slate-500 underline">{L('Back to the original', 'رجّع الأصلي')}</button>
          </div>
          <textarea aria-label={`${L(TEXT_LABEL[k].en, TEXT_LABEL[k].ar)} — عربي`} dir="rtl" rows={2} className={inp} value={s.texts[k].ar} onChange={(e) => setS({ ...s, texts: { ...s.texts, [k]: { ...s.texts[k], ar: e.target.value } } })} />
          <textarea aria-label={`${L(TEXT_LABEL[k].en, TEXT_LABEL[k].ar)} — English`} dir="ltr" rows={2} className={inp} value={s.texts[k].en} onChange={(e) => setS({ ...s, texts: { ...s.texts, [k]: { ...s.texts[k], en: e.target.value } } })} />
          {s.texts[k].ar.includes('{hours}') && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{L('Shows as: ', 'هتظهر: ')}{fillText(s.texts[k].ar, s.holdWorkingHours || 48)}</p>}
        </section>
      ))}
      <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
      <InstructorPhotos />
      <RegisterFeedbackSummary />
    </div>
  )
}
