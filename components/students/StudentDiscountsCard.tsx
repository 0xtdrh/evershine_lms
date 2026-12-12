'use client'

import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { BadgePercent, Plus } from 'lucide-react'
import { GiveDiscountDialog } from '@/components/discounts/GiveDiscountDialog'
import { L } from '@/lib/i18n/client'

interface Assignment {
  id: string
  status: string
  value: number
  reason: string | null
  discountType: { name: string; valueType: string; duration: string }
  group: { id: string; name: string } | null
  track: { id: string; name: string } | null
  studentId: string | null
  requestedBy: string | null
  createdAt: string
}

const STATUS_CLASS: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  ENDED: 'bg-slate-100 text-slate-600 border-slate-200',
}

/** Discounts of one student (their own + whole-group discounts of their groups). */
export function StudentDiscountsCard({
  studentId,
  studentName,
  groups,
}: {
  studentId: string
  studentName: string
  groups: { id: string; name: string }[]
}) {
  const { data: session, status } = useSession()
  const role = session?.user?.role
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: status === 'authenticated' && !!role,
  })
  const p = perms?.permissions ?? {}
  const canRead = !!p.discounts?.includes('read')
  const canGive = !!p.discounts?.includes('create') || !!p.discount_approvals?.includes('approve')
  const canEnd = !!p.discounts?.includes('update') || !!p.discount_approvals?.includes('approve')

  const { data: own } = useQuery({
    queryKey: ['discounts', 'student', studentId],
    queryFn: () => fetchApi<Assignment[]>(`/api/discounts?studentId=${studentId}`),
    enabled: canRead,
  })
  const end = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/discounts/${id}`, { method: 'PATCH', body: JSON.stringify({ action: 'end' }) }),
    onSuccess: () => {
      notify.success(L('Discount stopped from the next invoice', 'الخصم اتوقف من الفاتورة الجاية'))
      qc.invalidateQueries({ queryKey: ['discounts'] })
    },
    onError: (err: Error) => notify.error(err.message || L('Could not stop it', 'ماتوقفش')),
  })

  if (!canRead) return null
  const rows = (own ?? []).filter((a) => a.status !== 'REJECTED' || Date.now() - new Date(a.createdAt).getTime() < 30 * 86400000)

  // final test 12/12: status words in the screen language (were PENDING / ACTIVE)
  const STATUS_WORD: Record<string, () => string> = { ACTIVE: () => L('Active', 'شغال'), PENDING: () => L('Waiting for approval', 'مستني موافقة'), REJECTED: () => L('Rejected', 'اترفض'), ENDED: () => L('Stopped', 'اتوقف'), EXPIRED: () => L('Finished', 'خلص') }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-sm"><BadgePercent className="h-4 w-4" /> {L('Discounts', 'الخصومات')}</CardTitle>
          {canGive && (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              <Plus className="mr-1 h-4 w-4" /> {L('Add', 'ضيف')}
            </Button>
          )}
        </div>
        <CardDescription>{L('Automatic discounts (siblings, offers) are added on each invoice by the system.', 'الخصومات التلقائية (الإخوات، العروض) السيستم بيضيفها على كل فاتورة.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows.length === 0 && <p className="text-sm text-muted-foreground">{L('No discounts given by hand.', 'مفيش خصومات يدوي.')}</p>}
        {rows.map((a) => (
          <div key={a.id} className="rounded border px-3 py-2 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium">
                {a.discountType.name} · {a.discountType.valueType === 'PERCENT' ? `${a.value}%` : `${a.value.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`}
              </span>
              <span className={`rounded border px-1.5 py-0.5 text-xs ${STATUS_CLASS[a.status] ?? ''}`}>{STATUS_WORD[a.status]?.() ?? a.status}</span>
            </div>
            <div className="text-xs text-muted-foreground">
              {a.group ? `${L('Group', 'جروب')} ${a.group.name}` : a.track ? `${L('Track', 'مسار')} ${a.track.name}` : L('All groups', 'كل الجروبات')}
              {a.requestedBy ? ` · ${L('by', 'من')} ${a.requestedBy.includes('@') ? a.requestedBy.split('@')[0] : a.requestedBy}` : ''}
              {a.reason ? ` · ${a.reason}` : ''}
            </div>
            {canEnd && (a.status === 'ACTIVE' || a.status === 'PENDING') && a.studentId && (
              <Button size="sm" variant="ghost" className="mt-1 h-7 px-2 text-xs" onClick={() => end.mutate(a.id)} disabled={end.isPending}>
                {L('Stop', 'وقّف')}
              </Button>
            )}
          </div>
        ))}
      </CardContent>
      <GiveDiscountDialog open={open} onOpenChange={setOpen} student={{ id: studentId, name: studentName }} studentGroups={groups} />
    </Card>
  )
}
