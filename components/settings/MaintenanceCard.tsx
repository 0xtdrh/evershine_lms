'use client'

/**
 * Owner 5/12 — maintenance mode (Super Admin only): everyone else sees «we are updating the system» until it is switched
 * off or the end time passes; the Super Admin keeps working. Used before a big update / a database move.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Wrench } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'

type M = { on: boolean; active: boolean; messageAr: string | null; messageEn: string | null; until: string | null; startedAt: string | null }

export function MaintenanceCard() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['maintenance'], queryFn: () => fetchApi<M>('/api/admin/maintenance') })
  const [msg, setMsg] = useState('')
  const [hours, setHours] = useState('1')
  const save = useMutation({
    mutationFn: (b: object) => fetchApi<M>('/api/admin/maintenance', { method: 'PUT', body: JSON.stringify(b) }),
    onSuccess: (x) => { qc.setQueryData(['maintenance'], x); notify.success(x.active ? L('Maintenance is ON', 'الصيانة اشتغلت') : L('Maintenance is OFF', 'الصيانة اتقفلت')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const start = async () => {
    if (!(await ask(L('Everyone except Super Admins will see «we are updating the system» until you switch it off. Start?', 'كل الناس ما عدا السوبر أدمن هيشوفوا «بنحدّث السيستم» لحد ما تقفلها. أبدأ؟'), { yes: L('Start maintenance', 'شغّل الصيانة') }))) return
    const h = Number(hours)
    save.mutate({ on: true, messageAr: msg.trim() || null, until: h > 0 ? new Date(Date.now() + h * 3_600_000).toISOString() : null })
  }
  return (
    <div id="maintenance" className={`space-y-2 rounded-2xl border p-4 ${data.active ? 'border-amber-300 bg-amber-50' : 'border-slate-200 bg-white'}`} data-testid="maintenance-card">
      <h2 className="flex items-center gap-2 text-base font-semibold"><Wrench className="h-4 w-4" /> {L('Maintenance mode', 'وضع الصيانة')}</h2>
      {data.active ? (
        <>
          <p className="text-sm text-amber-900">{L('ON — only Super Admins can use the system now.', 'شغالة — السوبر أدمن بس اللي يقدر يستخدم السيستم دلوقتي.')}{data.until ? L(` Ends by itself: ${new Date(data.until).toLocaleString('en-GB', { timeZone: 'Africa/Cairo' })}`, ` بتخلص لوحدها: ${new Date(data.until).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo' })}`) : ''}</p>
          <button type="button" disabled={save.isPending} onClick={() => save.mutate({ on: false })} className="min-h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white">{L('Switch off', 'اقفل الصيانة')}</button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-500">{L('Use it before a big update or moving the database: families and staff see a friendly «we are updating» page; you keep working.', 'استخدمها قبل تحديث كبير أو نقل الداتابيز: الأهالي والموظفين يشوفوا صفحة «بنحدّث السيستم»، وانت تفضل شغال.')}</p>
          <input className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Message (optional, Arabic)', 'رسالة (اختياري)')} value={msg} maxLength={300} onChange={(e) => setMsg(e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-slate-600">{L('Ends by itself after (hours, 0 = when I switch it off)', 'تخلص لوحدها بعد (ساعات، 0 = لما أقفلها)')}<input type="number" min={0} max={48} className="h-10 w-20 rounded-xl border border-slate-200 px-2" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
          <button type="button" disabled={save.isPending} onClick={start} className="min-h-10 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white">{L('Start maintenance', 'شغّل الصيانة')}</button>
        </>
      )}
    </div>
  )
}
