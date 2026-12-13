'use client'
/**
 * Owner 11/12 (item 18): an instructor's own TechNova certificates — share the proof link (WhatsApp / copy),
 * add it to LinkedIn (S712), print it.
 */
import { certTitleIn } from '@/lib/certificates/title'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Award, Copy, Loader2, Printer, Share2, BadgeCheck } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { StatusPill } from '@/components/ui/status-pill'

interface Row { id: string; number: string; kind: string; title: string; issuedOn: string; validUntil: string | null; status: string; proofUrl: string | null; linkedIn: string | null }

const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' })

export default function MyStaffCertificatesPage() {
  useI18n()
  const q = useQuery({ queryKey: ['my-staff-certificates'], queryFn: () => fetchApi<Row[]>('/api/staff-certificates/mine') })
  const rows = q.data ?? []
  return (
    <PageFrame>
      <PageHeader icon={Award} title={L('My certificates', 'شهاداتي')} help={L('Your TechNova certificates: share the proof link or print them.', 'شهاداتك من TechNova: شارك لينك التأكيد أو اطبعها.')} />
      {q.isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : !rows.length ? (
        <p className="rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">{L('No certificates yet.', 'لسه مفيش شهادات.')}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <div key={r.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4" data-testid="staff-cert">
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-slate-900">🎓 {certTitleIn(r.title, L('en', 'ar') as 'en' | 'ar')}</p>
                <StatusPill tone={r.status === 'VALID' ? 'good' : 'bad'}>{r.status === 'VALID' ? L('Valid', 'سارية') : r.status === 'EXPIRED' ? L('Ended', 'خلصت') : L('Revoked', 'اتلغت')}</StatusPill>
              </div>
              <p className="text-xs text-slate-500">{fmt(r.issuedOn)}{r.validUntil ? ` · ${L('valid until', 'سارية لحد')} ${fmt(r.validUntil)}` : ''}</p>
              <p className="font-mono text-xs text-slate-400" dir="ltr">{r.number}</p>
              {r.proofUrl ? (
                <div className="flex flex-wrap gap-2 pt-1">
                  <a href={`https://wa.me/?text=${encodeURIComponent(`${r.title} — TechNova: ${r.proofUrl}`)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white"><Share2 className="h-4 w-4" />{L('WhatsApp', 'واتساب')}</a>
                  <button type="button" onClick={() => navigator.clipboard?.writeText(r.proofUrl!).then(() => notify.success(L('Link copied', 'اتنسخ اللينك'))).catch(() => undefined)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm"><Copy className="h-4 w-4" />{L('Copy link', 'انسخ اللينك')}</button>
                  {r.linkedIn ? <a href={r.linkedIn} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm"><BadgeCheck className="h-4 w-4" />{L('Add to LinkedIn', 'ضيفها على LinkedIn')}</a> : null}
                  <Link href={`/reports/staff-certificate/${r.id}`} target="_blank" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm"><Printer className="h-4 w-4" />{L('Print', 'اطبع')}</Link>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </PageFrame>
  )
}
