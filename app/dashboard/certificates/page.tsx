'use client'

import { useEffect, useState } from 'react'
import { Confetti } from '@/components/birthdays/BirthdayCelebration'
import { useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Loader2, Award, PartyPopper, ShieldCheck, Share2, Copy, Printer, BadgeCheck, FileText, ExternalLink } from 'lucide-react'
import { SquareButton } from '@/components/certificates/CertificateSquare'
import { CertificateSide } from '@/components/certificates/CertificateSide'
import { certTitleIn, isPaper } from '@/lib/certificates/title'
import type { PrintData, TemplateDesign } from '@/lib/certificates/design'
import { linkedInAddUrl } from '@/lib/certificates/linkedin'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'

type DrawnCopy = Pick<TemplateDesign, 'language' | 'orientation' | 'signatures' | 'front'>

interface MyCertificate {
  id: string
  title: string
  certificateNumber: string
  issuedDate: string
  isRevealed: boolean
  lockedUntilPaid?: boolean
  shareUrl?: string | null
  print?: { allowed: boolean; left: number; max: number } | null
  studentName?: string | null
  qrCodeUrl: string | null
  subject: { name: string } | null
  /** the certificate as it prints: one copy, or an Arabic and an English one */
  view?: { data: PrintData; plain: boolean; copies: DrawnCopy[] } | null
}

interface Child { id: string; firstName: string; lastName: string }

function CertificateCard({ cert }: { cert: MyCertificate }) {
  const ar = useI18n().locale === 'ar'
  const title = certTitleIn(cert.title, ar ? 'ar' : 'en')
  // two certificates: show the copy in the language of the screen
  const copy = cert.view ? cert.view.copies.find((c) => c.language === (ar ? 'AR' : 'EN')) ?? cert.view.copies[0] : null
  // S712: LinkedIn only for a student's own account (older students); parents of small children do not need it
  const { data: sess } = useSession()
  const linkedIn = sess?.user?.role === 'STUDENT' ? (c: MyCertificate) => linkedInAddUrl({ title: certTitleIn(c.title, 'en'), number: c.certificateNumber, issuedDate: c.issuedDate, proofUrl: c.shareUrl }) : null

  return (
    <Card className="overflow-hidden">
      <div className="relative aspect-[1.414/1] bg-slate-100">
        {cert.view && copy ? (
          <div className={`absolute inset-0 m-auto overflow-hidden keep-light ${copy.orientation === 'portrait' ? 'aspect-[210/297] h-full' : ''}`} data-testid="cert-drawn">
            <CertificateSide side={copy.front} design={{ ...copy, certType: null, scopeType: 'COMPANY', scopeId: null, back: null }} data={cert.view.data} qr={cert.qrCodeUrl} plain={cert.view.plain} unit="cqh" />
          </div>
        ) : (
          <div className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-indigo-50 to-blue-50 ${!cert.isRevealed ? 'blur-lg' : ''}`}>
            <Award className="w-16 h-16 text-indigo-300" />
          </div>
        )}

        {!cert.isRevealed && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/10 text-center px-4">
            <PartyPopper className="w-8 h-8 text-white drop-shadow mb-2" />
            <p className="text-white font-bold drop-shadow">{L('Certificate earned! 🎉', 'كسبت شهادة! 🎉')}</p>
            <p className="text-white/90 text-xs mt-1 drop-shadow max-w-[220px]">
              {cert.lockedUntilPaid
                ? L('It appears once the course invoice is paid.', 'هتظهر أول ما فاتورة الكورس تتدفع.')
                : L('It will be revealed at the next TechNova ceremony.', 'هتتكشف في حفلة TechNova الجاية.')}
            </p>
          </div>
        )}
      </div>
      <CardContent className="p-4 space-y-1">
        <div className="flex items-center justify-between">
          <p className="font-semibold text-slate-900 text-sm">{title}</p>
          {cert.isRevealed && (
            <Badge className="bg-emerald-100 text-emerald-800 border-0 gap-1 text-[10px]"><ShieldCheck className="w-3 h-3" /> {L('Verified', 'موثّقة')}</Badge>
          )}
        </div>
        <p className="text-xs text-slate-500 font-mono" dir="ltr">{cert.certificateNumber}</p>
        {cert.shareUrl ? (
          <div className="flex flex-wrap gap-2 pt-2">
            <a href={`https://wa.me/?text=${encodeURIComponent(L(`My certificate from TechNova: ${title} — check it here: ${cert.shareUrl}`, `شهادتي من TechNova: ${title} — اتأكد منها هنا: ${cert.shareUrl}`))}`} target="_blank" rel="noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white">
              <Share2 className="h-4 w-4" />{L('Share on WhatsApp', 'شاركها على واتساب')}
            </a>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(cert.shareUrl!).then(() => notify.success(L('Link copied', 'اتنسخ اللينك'))).catch(() => undefined) }}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm">
              <Copy className="h-4 w-4" />{L('Copy the proof link', 'انسخ لينك التأكيد')}
            </button>
            {/* S709: a square picture to post */}
            <SquareButton data={{ title, studentName: cert.studentName ?? null, course: cert.subject?.name ?? null, number: cert.certificateNumber, issuedDate: cert.issuedDate, qr: cert.qrCodeUrl }} />
            {/* owner 11/12: print from the portal when the rule allows it (S715: limited prints) */}
            {cert.print?.allowed ? (
              cert.print.left > 0 ? (
                <a href={`/reports/certificates?ids=${cert.id}`} target="_blank" rel="noopener" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm">
                  <Printer className="h-4 w-4" />{L(`Print (${cert.print.left} left)`, `اطبع (فاضل ${cert.print.left})`)}
                </a>
              ) : <span className="inline-flex min-h-11 items-center text-xs text-slate-500">{L('No prints left — ask the branch for a copy', 'خلصت مرات الطباعة — اطلب نسخة من الفرع')}</span>
            ) : null}
            {/* S712: add it to LinkedIn (older students) */}
            {linkedIn ? (
              <a href={linkedIn(cert)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm">
                <BadgeCheck className="h-4 w-4" />{L('Add to LinkedIn', 'ضيفها على LinkedIn')}
              </a>
            ) : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}

/** S1349 (owner 19/12): an office paper (enrolment letter, card…) — a quiet line: open it, copy its link; no party, no sharing. */
function PaperRow({ cert }: { cert: MyCertificate }) {
  const ar = useI18n().locale === 'ar'
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 p-4">
      <FileText className="h-5 w-5 shrink-0 text-slate-400" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">{certTitleIn(cert.title, ar ? 'ar' : 'en')}</p>
        <p className="text-xs text-slate-500">{new Date(cert.issuedDate).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' })}</p>
        <p className="text-xs text-slate-500"><span className="whitespace-nowrap font-mono" dir="ltr">{cert.certificateNumber}</span></p>
      </div>
      {cert.shareUrl ? (
        <div className="flex gap-2">
          <a href={cert.shareUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm"><ExternalLink className="h-4 w-4" />{L('Open', 'افتحها')}</a>
          <button type="button" aria-label={L('Copy the proof link', 'انسخ لينك التأكيد')} onClick={() => { navigator.clipboard?.writeText(cert.shareUrl!).then(() => notify.success(L('Link copied', 'اتنسخ اللينك'))).catch(() => undefined) }}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border"><Copy className="h-4 w-4" /></button>
        </div>
      ) : null}
    </li>
  )
}

export default function MyCertificatesPage() {
  const { data: session } = useSession()
  useI18n() // re-render on a language switch
  const role = session?.user?.role
  const [selectedChildId, setSelectedChildId] = useState('')

  const { data: children = [] } = useQuery<Child[]>({
    queryKey: ['guardian-children'],
    queryFn: () => fetchApi('/api/guardian-portal/children'),
    enabled: role === 'GUARDIAN' || role === 'PARENT',
  })

  // the team has its own screen (final test 14/12: a manager saw «no certificates yet» here)
  const family = role === 'STUDENT' || role === 'GUARDIAN' || role === 'PARENT'
  const router = useRouter()
  useEffect(() => { if (role && !family) router.replace('/dashboard/certificates/manage') }, [role, family, router])

  const activeChildId = selectedChildId || children[0]?.id || ''
  const isGuardian = role === 'GUARDIAN' || role === 'PARENT'

  const { data: certificates = [], isLoading } = useQuery<MyCertificate[]>({
    queryKey: ['my-certificates', isGuardian ? activeChildId : 'self'],
    queryFn: () => fetchApi(isGuardian ? `/api/certificates/mine?studentId=${activeChildId}` : '/api/certificates/mine'),
    enabled: isGuardian ? !!activeChildId : family,
  })

  const awards = certificates.filter((c) => !isPaper(c.title))
  const papers = certificates.filter((c) => isPaper(c.title) && c.isRevealed)

  // S717 (owner 11/12): the first time a newly shown certificate is seen → a small celebration (once per certificate)
  const [party, setParty] = useState(false)
  useEffect(() => {
    const uid = session?.user?.id
    if (!uid || !certificates.length) return
    const key = `tn-cert-seen-${uid}`
    let seen: string[] = []
    try { seen = JSON.parse(localStorage.getItem(key) ?? '[]') } catch { seen = [] }
    const open = certificates.filter((c) => c.isRevealed && !isPaper(c.title))
    const fresh = open.filter((c) => !seen.includes(c.id))
    if (!fresh.length) return
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) setParty(true)
    try { localStorage.setItem(key, JSON.stringify([...seen, ...fresh.map((c) => c.id)].slice(-300))) } catch { /* private mode */ }
  }, [certificates, session?.user?.id])

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      {party ? <Confetti onDone={() => setParty(false)} /> : null}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Award className="w-6 h-6 text-indigo-600" /> {L('Certificates', 'الشهادات')}
          </h1>
          <p className="text-sm text-slate-500 mt-1">{L('Every certificate earned at TechNova, with a QR code to verify it anytime.', 'كل شهادة اتاخدت في TechNova، وعليها QR code تتأكد منه في أي وقت.')}</p>
        </div>
        {isGuardian && children.length > 1 && (
          <Select value={activeChildId} onValueChange={setSelectedChildId}>
            <SelectTrigger className="w-48"><SelectValue placeholder={L('Select child', 'اختار الابن')} /></SelectTrigger>
            <SelectContent>
              {children.map((c) => <SelectItem key={c.id} value={c.id}>{c.firstName} {c.lastName}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : awards.length === 0 ? (
        <Card><CardContent className="py-8 text-center text-slate-500">{L('No certificates yet. The first one shows here when a level is finished and passed.', 'لسه مفيش شهادات. أول شهادة هتظهر هنا لما المستوى يخلص بنجاح.')}</CardContent></Card>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {awards.map((c) => <CertificateCard key={c.id} cert={c} />)}
        </div>
      )}
      {papers.length > 0 && (
        <section className="space-y-3" data-testid="papers">
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><FileText className="h-5 w-5 text-slate-500" />{L('Papers', 'أوراق')} <span className="text-sm font-normal text-slate-500">({papers.length})</span></h2>
          <p className="text-sm text-slate-500">{L('Official papers issued by TechNova, like an enrolment letter.', 'ورق رسمي طلع من TechNova، زي إفادة القيد.')}</p>
          <Card><ul className="divide-y divide-slate-100">{papers.map((c) => <PaperRow key={c.id} cert={c} />)}</ul></Card>
        </section>
      )}
    </div>
  )
}
