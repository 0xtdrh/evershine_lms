'use client'

/**
 * X02 (owner 29/11): «the children are linked to both parents». The first parent invites the other one (name + mobile)
 * and sends the one-time link on WhatsApp. Shows who already follows the children and the open invite.
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { UserPlus, Users } from 'lucide-react'

type Role = 'FATHER' | 'MOTHER'
interface Fam {
  me: { id: string; role: Role | 'OTHER' }; children: string[]; suggestedRole: Role | null
  others: { id: string; name: string; role: Role | 'OTHER'; phoneEnd: string }[]
  pending: { id: string; firstName: string; role: Role; phoneEnd: string; expiresAt: string } | null
}
const ROLE: Record<string, [string, string]> = { FATHER: ['Father', 'الأب'], MOTHER: ['Mother', 'الأم'], OTHER: ['Guardian', 'ولي أمر'] }
const wa = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '20')}?text=${encodeURIComponent(text)}`

export function SecondParentCard() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['family-parents'], queryFn: () => fetchApi<Fam>('/api/family/parents'), retry: false })
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ firstName: '', phone: '', role: '' as Role | '' })
  const [sent, setSent] = useState<{ url: string; phone: string; firstName: string } | null>(null)
  const invite = useMutation({
    mutationFn: () => fetchApi<{ path: string; firstName: string }>('/api/family/parents', { method: 'POST', body: JSON.stringify({ firstName: f.firstName, phone: f.phone, role: data?.suggestedRole ?? (f.role || null) }) }),
    onSuccess: (r) => { setSent({ url: `${window.location.origin}${r.path}`, phone: f.phone, firstName: r.firstName }); setOpen(false); qc.invalidateQueries({ queryKey: ['family-parents'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const cancel = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/family/parents?id=${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Invite cancelled', 'الدعوة اتلغت')); qc.invalidateQueries({ queryKey: ['family-parents'] }) },
  })
  if (!data || !data.children.length) return null
  const full = data.others.length >= 1
  const role = data.suggestedRole ?? (f.role || null)
  return (
    <Card>
      <CardContent className="space-y-3 pt-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-slate-900"><Users className="h-4 w-4 text-[#1E7FA0]" aria-hidden /> {L('Parents following', 'أولياء الأمور اللي بيتابعوا')}</p>
        {data.others.map((o) => <p key={o.id} className="text-slate-700">{o.name} · <span className="text-slate-500">{L(ROLE[o.role][0], ROLE[o.role][1])}</span></p>)}
        {!data.others.length && !data.pending && !sent && <p className="text-xs text-slate-500">{L(`Only you follow ${data.children.join(', ')}. Invite the other parent to follow with you.`, `انت بس اللي بتتابع ${data.children.join('، ')}. ادعي ولي الأمر التاني يتابع معاك.`)}</p>}
        {data.pending && !sent && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-2 text-xs text-amber-800">
            <span>{L(`Invite sent to ${data.pending.firstName} (…${data.pending.phoneEnd}) — waiting`, `الدعوة اتبعتت لـ ${data.pending.firstName} (…${data.pending.phoneEnd}) — مستنيين يقبل`)}</span>
            <button disabled={cancel.isPending} type="button" className="font-medium underline" onClick={() => cancel.mutate(data.pending!.id)}>{L('Cancel', 'الغي')}</button>
          </div>
        )}
        {sent && (
          <div className="space-y-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-900">
            <p>{L(`Send this link to ${sent.firstName}. It works once, for 7 days.`, `ابعت اللينك ده لـ ${sent.firstName}. بيشتغل مرة واحدة لمدة 7 أيام.`)}</p>
            <div className="flex flex-wrap gap-2">
              <a className="inline-flex min-h-10 items-center rounded-lg bg-emerald-600 px-3 font-medium text-white" target="_blank" rel="noreferrer" href={wa(sent.phone, `${sent.firstName}، اتفضل تابع الأولاد معايا على TechNova: ${sent.url}`)}>{L('Send on WhatsApp', 'ابعت على واتساب')}</a>
              <Button variant="outline" className="min-h-10" onClick={() => navigator.clipboard?.writeText(sent.url).then(() => notify.success(L('Copied', 'اتنسخ'))).catch(() => null)}>{L('Copy link', 'انسخ اللينك')}</Button>
            </div>
          </div>
        )}
        {!full && !data.pending && !sent && (open ? (
          <div className="space-y-2">
            {!data.suggestedRole && (
              <div className="flex gap-2">
                {(['FATHER', 'MOTHER'] as Role[]).map((r) => (
                  <button key={r} type="button" onClick={() => setF({ ...f, role: r })} className={`min-h-10 flex-1 rounded-xl border text-sm ${f.role === r ? 'border-[#1E7FA0] bg-sky-50 text-[#0B3A5B]' : 'border-slate-200'}`}>{L(ROLE[r][0], ROLE[r][1])}</button>
                ))}
              </div>
            )}
            <Input value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder={role ? L(`${ROLE[role][0]}'s first name`, `اسم ${ROLE[role][1]}`) : L('First name', 'الاسم')} className="h-11" maxLength={60} />
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder={L('Mobile', 'رقم الموبايل')} inputMode="tel" className="h-11" maxLength={20} />
            <Button className="min-h-11 w-full" disabled={invite.isPending || f.firstName.trim().length < 2 || f.phone.trim().length < 8 || !role} onClick={() => invite.mutate()}>{L('Make the invite link', 'اعمل لينك الدعوة')}</Button>
          </div>
        ) : (
          <Button variant="outline" className="min-h-11 w-full gap-2" onClick={() => setOpen(true)}><UserPlus className="h-4 w-4" /> {data.suggestedRole ? L(`Invite the ${ROLE[data.suggestedRole][0].toLowerCase()}`, `ادعي ${ROLE[data.suggestedRole][1]}`) : L('Invite the other parent', 'ادعي ولي الأمر التاني')}</Button>
        ))}
      </CardContent>
    </Card>
  )
}
