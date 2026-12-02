'use client'

/**
 * S142: request types — on / off, reply time and the responsible person per type (owner 2/12: «everything goes to the
 * secretary and a responsible person with her»), students may send, answers shown while writing; + help-page numbers.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { KIND_ICON, KIND_LABEL } from '@/components/complaints/ComplaintThread'

const KINDS = ['TECH', 'MONEY', 'ADMIN', 'COMPLAINT', 'SUGGESTION', 'PRAISE'] as const
type TypeSetting = { on: boolean; replyHours: number; supervisorIds: string[] }
interface Settings { types: Record<string, TypeSetting>; studentsCanSend: boolean; suggestAnswers: boolean }
interface HelpNums { views: number; helpful: number; notHelpful: number; deflected: number; mostRead: { id: string; questionEn: string; questionAr: string; views: number }[]; notHelping: { id: string; questionEn: string; questionAr: string; notHelpful: number }[] }
interface Data { settings: Settings; help: HelpNums; people: { id: string; name: string; role: string }[] }

export function SupportSettingsCard({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['support-settings'], queryFn: () => fetchApi<Data>('/api/support/settings') })
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => { if (data) setS(data.settings) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/support/settings', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['support-settings'] }); qc.invalidateQueries({ queryKey: ['complaints-report'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data || !s) return null
  const setType = (k: string, v: Partial<TypeSetting>) => setS({ ...s, types: { ...s.types, [k]: { ...s.types[k], ...v } } })
  const h = data.help
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{L('Request types', 'أنواع الطلبات')}</CardTitle>
          <CardDescription>{L('Every request goes to the branch secretaries, and to the responsible person of its type (the branch manager when none is chosen). Late ones go up to the responsible person and the branch manager.', 'كل طلب بيروح لسكرتارية الفرع، وللمسؤول عن نوعه (مدير الفرع لو مفيش مسؤول). والمتأخر بيتصعّد للمسؤول ومدير الفرع.')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {KINDS.map((k) => {
            const t = s.types[k]
            return (
              <div key={k} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-2">
                <label className="flex min-w-36 flex-1 items-center gap-2 font-medium">
                  <input type="checkbox" className="h-4 w-4" checked={t.on} disabled={!canEdit || k === 'COMPLAINT'} onChange={(e) => setType(k, { on: e.target.checked })} />
                  {KIND_ICON[k]} {KIND_LABEL[k]}
                </label>
                <label className="flex items-center gap-1 text-xs text-slate-600">{L('Reply within', 'الرد خلال')}
                  <Input type="number" min={1} max={720} className="h-9 w-20" value={t.replyHours} disabled={!canEdit} onChange={(e) => setType(k, { replyHours: Number(e.target.value) || 24 })} /> {L('hours', 'ساعة')}
                </label>
                <select className="h-9 min-w-44 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs" disabled={!canEdit} value={t.supervisorIds[0] ?? ''} onChange={(e) => setType(k, { supervisorIds: e.target.value ? [e.target.value] : [] })}>
                  <option value="">{L('Responsible: the branch manager', 'المسؤول: مدير الفرع')}</option>
                  {data.people.map((p) => <option key={p.id} value={p.id}>{L('Responsible', 'المسؤول')}: {p.name}</option>)}
                </select>
              </div>
            )
          })}
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={s.studentsCanSend} disabled={!canEdit} onChange={(e) => setS({ ...s, studentsCanSend: e.target.checked })} /> {L('Students can send requests themselves', 'الطالب نفسه يقدر يبعت طلب')}</label>
          <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={s.suggestAnswers} disabled={!canEdit} onChange={(e) => setS({ ...s, suggestAnswers: e.target.checked })} /> {L('Show matching help answers while they write', 'اعرض الإجابات المناسبة من صفحة المساعدة وهو بيكتب')}</label>
          {canEdit && <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>{L('Save', 'حفظ')}</Button>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">📖 {L('Help page', 'صفحة المساعدة')}</CardTitle><CardDescription>{L('Since the start.', 'من الأول.')}</CardDescription></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[[L('Answers opened', 'إجابات اتفتحت'), h.views], [L('«Helped me»', '«فادتني»'), h.helpful], [L('«Did not help»', '«مافادتنيش»'), h.notHelpful], [L('Answered before sending', 'اتجاوبوا قبل ما يبعتوا'), h.deflected]].map(([l, v]) => (
              <div key={l as string} className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{l}</p><p className="text-lg font-bold">{v}</p></div>
            ))}
          </div>
          {!!h.notHelping.length && <div><p className="text-xs font-semibold text-rose-700">{L('Answers to improve', 'إجابات محتاجة تتحسّن')}</p>{h.notHelping.map((a) => <p key={a.id} className="flex justify-between gap-2"><span className="truncate">{L(a.questionEn, a.questionAr)}</span><b>{a.notHelpful}</b></p>)}</div>}
        </CardContent>
      </Card>
    </div>
  )
}
