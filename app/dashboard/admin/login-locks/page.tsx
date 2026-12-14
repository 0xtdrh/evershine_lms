'use client'

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { LockKeyhole, Loader2, RefreshCw } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'

interface Lock { kind: 'account' | 'device' | 'ip'; value: string; ip?: string; failures: number; lockedUntil: string }
interface Data { locks: Lock[]; rules: { lockMinutes: number; maxFailsPerDevice: number; maxFailsPerAccount: number; maxFailsPerIp: number } }

export default function LoginLocksPage() {
  useI18n() // re-render on a language switch
  const { data: session, status } = useSession()
  const isSuperAdmin = session?.user?.role === 'SUPER_ADMIN'
  const qc = useQueryClient()

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['login-locks'],
    queryFn: () => fetchApi<Data>('/api/admin/login-locks'),
    enabled: isSuperAdmin,
  })
  const unlock = useMutation({
    mutationFn: (l: Lock) =>
      fetchApi('/api/admin/login-locks', { method: 'POST', body: JSON.stringify({ kind: l.kind, value: l.value, ip: l.ip }) }),
    onSuccess: () => {
      notify.success(L('Unlocked', 'اتفتح'))
      qc.invalidateQueries({ queryKey: ['login-locks'] })
    },
    onError: (err: Error) => notify.error(err.message || L('Could not unlock', 'القفل ماتفتحش')),
  })

  if (status === 'loading') return null
  if (!isSuperAdmin) return <AccessDenied />

  const locks = data?.locks ?? []
  const r = data?.rules

  return (
    <div className="space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><LockKeyhole className="h-6 w-6" /> {L('Login locks', 'قفل الدخول')}</h1>
          {r && (
            <p className="text-sm text-muted-foreground">
              {L(`Sign-in pauses for ${r.lockMinutes} minutes: ${r.maxFailsPerDevice} wrong passwords on one account from the same device pause that device only (a stranger who knows the number cannot lock the parent out); ${r.maxFailsPerAccount} from several devices pause the account everywhere (the Super Admins are told); ${r.maxFailsPerIp} on any accounts from one device pause that device. It unlocks by itself; unlock early here if a real user is waiting.`, `الدخول بيقف ${arCount(r.lockMinutes, AR_NOUN.minute)}: ${r.maxFailsPerDevice} باسورد غلط على حساب من نفس الجهاز بيقفل الجهاز ده بس (اللي يعرف الرقم مايقدرش يقفل ولي الأمر برّه)؛ ${r.maxFailsPerAccount} من أكتر من جهاز بيقفل الحساب من كل مكان (والسوبر أدمن بيتبلّغ)؛ ${r.maxFailsPerIp} على أي حسابات من جهاز واحد بيقفل الجهاز. بيتفتح لوحده، وتقدر تفتحه بدري من هنا لو حد حقيقي مستني.`)}
            </p>
          )}
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} disabled={isFetching}>
          <RefreshCw className={`mr-2 h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /> {L('Refresh', 'تحديث')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{L('Locked right now', 'مقفول دلوقتي')}</CardTitle>
          <CardDescription>A parent&apos;s account appears as their login email (guardian_&lt;phone&gt;@…).</CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p>
          ) : locks.length === 0 ? (
            <p className="text-sm text-muted-foreground">{L('Nothing is locked.', 'مفيش حاجة مقفولة.')}</p>
          ) : (
            <div className="space-y-2">
              {locks.map((l) => (
                <div key={`${l.kind}:${l.value}:${l.ip ?? ''}`} className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-sm">
                  <div className="min-w-0">
                    <span className="mr-2 rounded bg-muted px-1.5 py-0.5 text-xs uppercase">{l.kind === 'ip' ? L('Device (IP)', 'جهاز (IP)') : l.kind === 'device' ? L('Account on one device', 'حساب على جهاز واحد') : L('Account (every device)', 'حساب (كل الأجهزة)')}</span>
                    <span className="break-all font-mono">{l.value}{l.kind === 'device' && l.ip ? ` · ${l.ip}` : ''}</span>
                    <div className="text-xs text-muted-foreground">
                      {l.failures} {L('wrong attempts · until about', 'محاولة غلط · لحد حوالي')} {new Date(l.lockedUntil).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}
                    </div>
                  </div>
                  <Button size="sm" onClick={() => unlock.mutate(l)} disabled={unlock.isPending}>
                    {unlock.isPending && unlock.variables?.value === l.value && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {L('Unlock', 'افتح')}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
