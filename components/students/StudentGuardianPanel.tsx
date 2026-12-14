'use client'

import { ask } from '@/components/ui/confirm-dialog'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Users, Plus, Loader2, Unlink, Pencil, Check, X } from 'lucide-react'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { SensitivePhone } from '@/components/students/SensitivePhone'

// final test X02: the relationship was a free English text box ("Father"); it is a choice now (the stored value stays English)
const REL_OPTIONS: [string, string, string][] = [['Father', 'Father', 'أب'], ['Mother', 'Mother', 'أم'], ['Guardian', 'Other guardian', 'ولي أمر تاني'], ['Other', 'Other', 'قريب']]
const relText = (v: string) => { const o = REL_OPTIONS.find((r) => r[0].toLowerCase() === String(v).toLowerCase()); return o ? L(o[1], o[2]) : v }

interface Guardian {
  id: string
  firstName: string
  lastName: string
  phoneNumber: string
  email?: string
  relationship: string
}

interface Props {
  studentId: string
  guardians: Guardian[]
  canManage?: boolean
}

export function StudentGuardianPanel({ studentId, guardians, canManage = false }: Props) {
  const qc = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  // X02: link the brothers / sisters too; a new account gets a password link to send
  const [siblings, setSiblings] = useState(true)
  const [setup, setSetup] = useState<{ path: string; phone: string; name: string } | null>(null)
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phoneNumber: '',
    email: '',
    relationship: 'Father',
  })

  // Editing a parent's phone also moves their portal login to the new number.
  const [editing, setEditing] = useState<{ id: string; phone: string } | null>(null)
  const phoneMutation = useMutation({
    mutationFn: ({ id, phone }: { id: string; phone: string }) =>
      fetchApi(`/api/guardians/${id}/phone`, { method: 'PATCH', body: JSON.stringify({ phoneNumber: phone }) }),
    onSuccess: () => {
      notify.success(L('Phone updated', 'التليفون اتحدّث'), { description: L('The parent now signs in with the new number.', 'ولي الأمر هيدخل بالرقم الجديد.') })
      qc.invalidateQueries({ queryKey: ['student', studentId] })
      setEditing(null)
    },
    onError: (err: Error) => notify.error(err.message || L('Could not update the phone', 'الرقم ماتغيّرش')),
  })

  const unlinkMutation = useMutation({
    mutationFn: (guardianId: string) =>
      fetchApi(`/api/students/${studentId}/guardians/${guardianId}`, { method: 'DELETE' }),
    onSuccess: () => {
      notify.success(L('Guardian unlinked', 'ولي الأمر اتشال'))
      qc.invalidateQueries({ queryKey: ['student', studentId] })
    },
    onError: (err: Error) => notify.error(err.message || L('Failed to unlink', 'ماتفصلش')),
  })

  const linkMutation = useMutation({
    mutationFn: () =>
      fetchApi(`/api/students/${studentId}/guardians`, {
        method: 'POST',
        body: JSON.stringify({ ...form, siblings }),
      }),
    onSuccess: (r: unknown) => {
      const v = r as { setupPath?: string | null; linked?: string[]; skipped?: string[] } | null
      notify.success(L('Guardian linked', 'ولي الأمر اتربط'), v?.linked?.length ? { description: L(`Follows: ${v.linked.join(', ')}`, `بقى يتابع: ${v.linked.join('، ')}`) } : undefined)
      if (v?.skipped?.length) notify.error(L(`Not linked (already has one): ${v.skipped.join(', ')}`, `ماتربطش (عنده واحد خلاص): ${v.skipped.join('، ')}`))
      if (v?.setupPath) setSetup({ path: v.setupPath, phone: form.phoneNumber, name: form.firstName })
      qc.invalidateQueries({ queryKey: ['student', studentId] })
      setShowForm(false)
      setForm({ firstName: '', lastName: '', phoneNumber: '', email: '', relationship: 'Father' })
    },
    onError: (err: Error) => notify.error(err.message || L('Failed to link guardian', 'ولي الأمر ماتربطش')),
  })

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-600" />
              {L('Guardians / Parents', 'أولياء الأمور')}
            </CardTitle>
            <CardDescription className="text-xs">
              {L('Portal login for fee proofs and child academic view.', 'دخول البوابة للدفع ومتابعة الابن.')}
            </CardDescription>
          </div>
          {canManage && (
            <Button variant="outline" size="sm" className="gap-1 text-xs h-8" onClick={() => setShowForm((v) => !v)}>
              <Plus className="w-3.5 h-3.5" />
              {L('Link guardian', 'اربط ولي أمر')}
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {guardians.length === 0 && !showForm && (
          <p className="text-xs text-gray-500">{L('No guardians linked yet.', 'لسه مفيش ولي أمر مربوط.')}</p>
        )}
        {guardians.map((g) => (
          <div key={g.id} className="p-3 rounded-lg border bg-gray-50/80 flex justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                {g.firstName} {g.lastName}
              </p>
              {editing?.id === g.id ? (
                <div className="mt-1 flex items-center gap-1">
                  <Input
                    className="h-8 w-40 bg-white text-sm"
                    value={editing.phone}
                    onChange={(e) => setEditing({ id: g.id, phone: e.target.value })}
                    autoFocus
                  />
                  <Button size="sm" variant="ghost" className="h-8 px-2" disabled={phoneMutation.isPending}
                    onClick={() => phoneMutation.mutate({ id: g.id, phone: editing.phone })}>
                    {phoneMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                  </Button>
                  <Button aria-label={L('Close', 'اقفل')} size="sm" variant="ghost" className="h-8 px-2" onClick={() => setEditing(null)}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-gray-500 mt-0.5 flex items-center gap-1">
                  {relText(g.relationship)} · <SensitivePhone studentId={studentId} who="guardian" guardianId={g.id} value={g.phoneNumber} />
                  {canManage && (
                    <button type="button" title={L('Change phone (also the portal login number)', 'غيّر التليفون (وده كمان رقم دخول البوابة)')}
                      className="text-gray-400 hover:text-gray-700" onClick={() => setEditing({ id: g.id, phone: g.phoneNumber.includes('•') ? '' : g.phoneNumber })}>
                      <Pencil className="h-3 w-3" />
                    </button>
                  )}
                </p>
              )}
              <p className="text-[11px] text-gray-400">{L('Portal login: this phone number', 'الدخول للبوابة: رقم التليفون ده')}</p>
              {g.email && <p className="text-xs text-gray-400">{g.email}</p>}
            </div>
            {canManage && (
              <Button aria-label={L('Unlink', 'فك الربط')}
                variant="ghost"
                size="sm"
                className="text-red-600 hover:text-red-700 h-8 px-2"
                disabled={unlinkMutation.isPending}
                onClick={async () => {
                  if (!(await ask(L(`Unlink ${g.firstName} ${g.lastName} from this student?`, `تفصل ${g.firstName} ${g.lastName} عن الطالب ده؟`)))) return
                  unlinkMutation.mutate(g.id)
                }}
              >
                <Unlink className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        ))}

        {setup && (
          <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs">
            <p className="text-slate-800">{L(`${setup.name} has a new account. Send this password link (it works once):`, `${setup.name} اتعمله حساب جديد. ابعتله لينك الباسورد ده (بيشتغل مرة واحدة):`)}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="h-9" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}${setup.path}`).then(() => notify.success(L('Copied', 'اتنسخ'))).catch(() => null) }}>{L('Copy link', 'انسخ اللينك')}</Button>
              <a className="inline-flex h-9 items-center rounded-md bg-emerald-600 px-3 font-medium text-white" target="_blank" rel="noreferrer"
                href={`https://wa.me/${setup.phone.replace(/\D/g, '').replace(/^0/, '20')}?text=${encodeURIComponent(`${setup.name}، اختار باسورد حسابك في TechNova من اللينك ده: ${window.location.origin}${setup.path}`)}`}>{L('WhatsApp', 'واتساب')}</a>
              <Button size="sm" variant="ghost" className="h-9" onClick={() => setSetup(null)}>{L('Done', 'تمام')}</Button>
            </div>
          </div>
        )}

        {showForm && canManage && (
          <div className="p-3 rounded-lg border border-emerald-200 bg-emerald-50/40 space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{L('First name', 'الاسم الأول')}</Label>
                <Input className="h-9 text-sm bg-white" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{L('Last name', 'اسم العيلة')}</Label>
                <Input className="h-9 text-sm bg-white" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">{L('Phone', 'التليفون')}</Label>
              <Input className="h-9 text-sm bg-white" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label className="text-xs">{L('Email (optional)', 'الإيميل (اختياري)')}</Label>
                <Input type="email" className="h-9 text-sm bg-white" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">{L('Relationship', 'صلة القرابة')}</Label>
                <select className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={form.relationship} onChange={(e) => setForm({ ...form, relationship: e.target.value })}>
                  {REL_OPTIONS.map(([v, en, ar]) => <option key={v} value={v}>{L(en, ar)}</option>)}
                </select>
              </div>
            </div>
            {['Father', 'Mother'].includes(form.relationship) && (
              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input type="checkbox" checked={siblings} onChange={(e) => setSiblings(e.target.checked)} />
                {L('Also link the brothers / sisters', 'اربطه كمان بإخوات الطفل')}
              </label>
            )}
            <p className="text-[11px] text-slate-500">{L('One mother and one father per child. Check the person first; the parent already linked is told.', 'لكل طفل أم واحدة وأب واحد. اتأكد من الشخص الأول، وولي الأمر المربوط هيتبلّغ.')}</p>
            <Button
              size="sm"
              className="w-full"
              disabled={!form.firstName || !form.phoneNumber || linkMutation.isPending}
              onClick={() => linkMutation.mutate()}
            >
              {linkMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : L('Save & link guardian', 'احفظ واربط ولي الأمر')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
