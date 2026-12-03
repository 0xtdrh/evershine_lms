'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { L, useI18n } from '@/lib/i18n/client'

/**
 * Shown when adding a student to a full group (server answered GROUP_FULL):
 * put the student on this group's waiting list, or add anyway (needs the
 * "Group capacity" permission).
 */
export function FullGroupDialog({
  target,
  onClose,
  onDone,
}: {
  target: { groupId: string; studentId: string; message: string } | null
  onClose: () => void
  onDone?: () => void
}) {
  useI18n()
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canOverride = !!perms?.permissions?.group_capacity?.includes('approve')
  const send = useMutation({
    mutationFn: (mode: 'waitlist' | 'override') =>
      fetchApi<{ waitlisted?: boolean; position?: number }>(`/api/groups/${target!.groupId}/students`, {
        method: 'POST',
        body: JSON.stringify({ studentId: target!.studentId, [mode]: true }),
      }),
    onSuccess: (r) => {
      notify.success(r?.waitlisted ? L(`On the waiting list (#${r.position ?? '?'})`, `اتحط على قايمة الانتظار (رقم ${r.position ?? '?'})`) : L('Student added (over the limit)', 'الطالب اتضاف (فوق العدد)'))
      for (const k of ['group-detail', 'groups', 'waiting-list']) qc.invalidateQueries({ queryKey: [k] })
      onClose()
      onDone?.()
    },
    onError: (e: Error) => notify.error(e.message || L('Could not do it', 'مقدرناش نعملها')),
  })
  return (
    <AlertDialog open={!!target} onOpenChange={(o) => { if (!o) onClose() }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{L('This group is full', 'الجروب ده كامل')}</AlertDialogTitle>
          <AlertDialogDescription>{target?.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-wrap gap-2">
          <AlertDialogCancel>{L('Cancel', 'إلغاء')}</AlertDialogCancel>
          {canOverride && (
            <Button variant="outline" disabled={send.isPending} onClick={() => send.mutate('override')}>{L('Add anyway', 'ضيفه برضه')}</Button>
          )}
          <Button disabled={send.isPending} onClick={() => send.mutate('waitlist')}>{L('Put on this group’s waiting list', 'حطه على قايمة انتظار الجروب ده')}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
