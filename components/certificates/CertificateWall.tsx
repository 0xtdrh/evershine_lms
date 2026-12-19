'use client'
/**
 * S708 (owner 11/12): «حائط الشهادات» — every open certificate of the student in one place, on the profile (tab
 * «إنجازاتي»). Parent / student only (the same /api/certificates/mine rules: revealed + paid; waiting ones show as «جاية»).
 */
import { certTitleIn, isPaper } from '@/lib/certificates/title'
import { ShareMoment } from '@/components/portal/ShareMoment'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Award } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

interface Cert { id: string; title: string; certificateNumber: string; issuedDate: string; isRevealed: boolean; lockedUntilPaid?: boolean }

export function CertificateWall({ studentId, asParent, childName }: { studentId: string; asParent: boolean; childName?: string }) {
  const q = useQuery({
    queryKey: ['my-certificates', asParent ? studentId : 'self'],
    queryFn: () => fetchApi<Cert[]>(asParent ? `/api/certificates/mine?studentId=${studentId}` : '/api/certificates/mine'),
    enabled: !!studentId, retry: false,
  })
  const list = (q.data ?? []).filter((c) => !isPaper(c.title)) // S1349: papers are on the certificates page, in their own part
  if (q.isError || (!q.isLoading && !list.length)) return null
  const open = list.filter((c) => c.isRevealed)
  const proud = open[0]
  const coming = list.length - open.length
  return (
    <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-4" data-testid="certificate-wall">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><Award className="h-5 w-5 text-amber-500" />{L('Certificate wall', 'حائط الشهادات')} <span className="text-sm font-normal text-slate-500">({open.length})</span></h2>
        <Link href="/dashboard/certificates" className="text-sm font-medium text-indigo-600">{L('Open all', 'افتحهم')}</Link>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {open.map((c) => (
          <Link key={c.id} href="/dashboard/certificates" className="rounded-xl border border-amber-200 bg-white p-3 text-center shadow-sm">
            <div className="text-2xl" aria-hidden>🏅</div>
            <p className="mt-1 line-clamp-2 text-sm font-semibold text-slate-800">{certTitleIn(c.title, L('en', 'ar') as 'en' | 'ar')}</p>
            <p className="mt-1 text-xs text-slate-500">{new Date(c.issuedDate).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
          </Link>
        ))}
        {coming > 0 ? (
          <div className="rounded-xl border border-dashed border-amber-300 p-3 text-center text-sm text-amber-800">
            <div className="text-2xl" aria-hidden>🎁</div>{L(`${coming} coming soon`, `${coming} جاية قريب`)}
          </div>
        ) : null}
      </div>
      {/* S1291: the newest certificate → «send it to a friend» with the family's referral link (parents only) */}
      {asParent && childName && proud ? <ShareMoment moment="CERTIFICATE" child={childName} what={certTitleIn(proud.title, L('en', 'ar') as 'en' | 'ar')} className="mt-3 w-full" /> : null}
    </section>
  )
}
