'use client'

/**
 * X13 (owner 29/11): separated parents — what each parent follows for this child. Both see everything unless the branch
 * changes it here (with a reason: an agreement or a court order). The other parent never changes it.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { ShieldCheck } from 'lucide-react'

interface Row { guardianId: string; name: string; relationship: string; money: boolean; learning: boolean; media: boolean; requests: boolean; payer: boolean; reason: string | null; updatedAt: string | null }
type Key = 'money' | 'learning' | 'media' | 'requests'
const AREAS: { key: Key; en: string; ar: string; hint: [string, string] }[] = [
  { key: 'money', en: 'Money', ar: 'الفلوس', hint: ['Invoices, payments, wallet, receipts', 'الفواتير والدفع والمحفظة والإيصالات'] },
  { key: 'learning', en: 'Learning', ar: 'التعليم', hint: ['Attendance, reports, lessons, homework, results', 'الحضور والتقارير والدروس والواجبات والنتايج'] },
  { key: 'media', en: 'Photos & videos', ar: 'الصور والفيديوهات', hint: ['The child\'s album and projects', 'ألبوم الطفل ومشاريعه'] },
  { key: 'requests', en: 'Requests', ar: 'الطلبات', hint: ['Freeze / stop / change, «continuing next month?»', 'تجميد / إيقاف / تغيير، و«مكمّلين الشهر الجاي؟»'] },
]

function Editor({ studentId, row, onClose }: { studentId: string; row: Row; onClose: () => void }) {
  const qc = useQueryClient()
  const [v, setV] = useState({ money: row.money, learning: row.learning, media: row.media, requests: row.requests, payer: row.payer })
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/students/${studentId}/guardian-access`, { method: 'PUT', body: JSON.stringify({ guardianId: row.guardianId, ...v, reason }) }),
    onSuccess: () => { notify.success(L('Saved — both parents were told', 'اتحفظ — الاتنين اتبلّغوا')); qc.invalidateQueries({ queryKey: ['guardian-access', studentId] }); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <BottomSheet open onClose={onClose} title={L(`What ${row.name} follows`, `${row.name} بيتابع إيه`)}>
      <div className="space-y-3 text-sm">
        {AREAS.map((a) => (
          <label key={a.key} className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3">
            <span><span className="block font-medium text-slate-900">{L(a.en, a.ar)}</span><span className="block text-xs text-slate-500">{L(a.hint[0], a.hint[1])}</span></span>
            <input type="checkbox" className="h-5 w-5" checked={v[a.key]} onChange={(e) => setV({ ...v, [a.key]: e.target.checked, ...(a.key === 'money' && !e.target.checked ? { payer: false } : {}) })} />
          </label>
        ))}
        <label className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3 ${v.money ? 'cursor-pointer border-slate-200' : 'border-slate-100 opacity-50'}`}>
          <span><span className="block font-medium text-slate-900">{L('Pays (money reminders go to this parent only)', 'ولي الأمر ده اللي بيدفع (تذكيرات الفلوس ليه بس)')}</span></span>
          <input type="checkbox" className="h-5 w-5" disabled={!v.money} checked={v.payer} onChange={(e) => setV({ ...v, payer: e.target.checked })} />
        </label>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={L('Reason (agreement / court order) — required', 'السبب (اتفاق / حكم) — لازم')} className="h-11" maxLength={300} />
        <p className="text-xs text-slate-500">{L('Both parents are told the settings changed (without details). The change is kept in the change log.', 'الاتنين بيتبلّغوا إن الإعدادات اتغيرت (من غير تفاصيل). والتغيير بيتسجل في سجل التغييرات.')}</p>
        <Button className="min-h-11 w-full" disabled={save.isPending || reason.trim().length < 3} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
      </div>
    </BottomSheet>
  )
}

export function GuardianAccessPanel({ studentId, canManage }: { studentId: string; canManage: boolean }) {
  const { data } = useQuery({ queryKey: ['guardian-access', studentId], queryFn: () => fetchApi<Row[]>(`/api/students/${studentId}/guardian-access`) })
  const [open, setOpen] = useState<Row | null>(null)
  if (!data || !data.length) return null
  const changed = data.some((r) => !r.money || !r.learning || !r.media || !r.requests || r.payer)
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-sm"><ShieldCheck className="h-4 w-4 text-[#1E7FA0]" /> {L('What each parent follows', 'كل ولي أمر بيتابع إيه')}</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!changed && <p className="text-xs text-slate-500">{L('Both parents see everything (normal). Change it only on an agreement or a court order (separated parents).', 'الاتنين بيشوفوا كل حاجة (الطبيعي). غيّره بس باتفاق أو حكم (أهل منفصلين).')}</p>}
        {data.map((r) => {
          const off = AREAS.filter((a) => !r[a.key])
          return (
            <div key={r.guardianId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-2">
              <span className="min-w-0 text-xs">
                <b className="text-sm text-slate-900">{r.name}</b>{r.payer && <span className="ms-1 rounded-full bg-emerald-50 px-2 text-emerald-700">{L('pays', 'بيدفع')}</span>}
                <span className="block text-slate-500">{off.length ? L(`Not shown: ${off.map((a) => a.en).join(', ')}`, `مش بيشوف: ${off.map((a) => a.ar).join('، ')}`) : L('Sees everything', 'بيشوف كل حاجة')}{r.reason ? ` · ${r.reason}` : ''}</span>
              </span>
              {canManage && <Button size="sm" variant="outline" className="min-h-9" onClick={() => setOpen(r)}>{L('Change', 'غيّر')}</Button>}
            </div>
          )
        })}
      </CardContent>
      {open && <Editor studentId={studentId} row={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}
