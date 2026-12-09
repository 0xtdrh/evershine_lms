'use client'

import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { WalletLedger, type LedgerRow } from '@/components/wallet/WalletLedger'
import { Wallet } from 'lucide-react'
import { L } from '@/lib/i18n/client'

/** The student's own wallet (read only), when the parent allows it (phase B). */
export function StudentPortalWalletCard() {
  const { data: session } = useSession()
  const { data } = useQuery({
    queryKey: ['student-portal-wallet'],
    queryFn: () => fetchApi<{ hidden: boolean; studentId?: string; balance?: number; transactions?: LedgerRow[] }>('/api/student-portal/wallet'),
    enabled: session?.user?.role === 'STUDENT',
  })
  if (session?.user?.role !== 'STUDENT' || !data || data.hidden) return null
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2"><Wallet className="h-4 w-4" /> {L('My wallet', 'محفظتي')}</span>
          <span className="font-mono text-base">{(data.balance ?? 0).toLocaleString('en-US')} {L('EGP', 'ج.م')}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <WalletLedger rows={data.transactions ?? []} max={6} />
        <Link href={`/wallet-statement/${data.studentId}`} target="_blank" className="text-xs text-indigo-600 underline">{L('Statement', 'كشف الحساب')}</Link>
      </CardContent>
    </Card>
  )
}

/** owner 7/12: on the student's «Fees» page — the parent hid the invoices (the list is empty on purpose). */
export function StudentInvoicesHiddenNote() {
  const { data: session } = useSession()
  const { data } = useQuery({
    queryKey: ['student-portal-wallet'],
    queryFn: () => fetchApi<{ hidden: boolean; invoices?: boolean }>('/api/student-portal/wallet'),
    enabled: session?.user?.role === 'STUDENT',
  })
  if (session?.user?.role !== 'STUDENT' || data?.invoices !== false) return null
  return (
    <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      🔒 {L('Your parent follows the invoices — ask them if you need anything.', 'الفواتير مع ولي أمرك — لو محتاج حاجة اسأله.')}
    </p>
  )
}
