/**
 * Owner 11/12 (item 18): print ONE instructor certificate — A4, the design picked for type «STAFF» (Certificate designer),
 * else the default design, else the clean built-in frame. The instructor himself, or staff with certificates:read in his places.
 */
import QRCode from 'qrcode'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeTeacher } from '@/lib/places/server'
import { listDesigns } from '@/lib/certificates/templates'
import { pickTemplate, starterLayout, type TemplateDesign } from '@/lib/certificates/design'
import { verifyUrl } from '@/lib/certificates/rules'
import { siteBase } from '@/lib/certificates/engine'
import { CertificateSide } from '@/components/certificates/CertificateSide'
import { PrintBar } from '@/components/certificates/PrintBar'

export const dynamic = 'force-dynamic'

const FALLBACK: TemplateDesign = {
  language: 'BOTH', certType: null, scopeType: 'COMPANY', scopeId: null, orientation: 'landscape', signatures: [],
  front: { backgroundUrl: null, layout: starterLayout('BOTH', 0) }, back: null,
}

export default async function StaffCertificatePrint({ params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) redirect('/login')
  const { id } = await params
  const c = await prisma.staffCertificate.findUnique({ where: { id: id.slice(0, 40) } })
  const who = { id: session.user.id as string, role: session.user.role as string }
  const allowed = !!c && c.status === 'VALID' && (c.userId === who.id || (checkPermission(who.role as never, 'certificates', 'read') && (await canSeeTeacher(who, c.teacherId))))
  if (!c || !allowed) return <p dir="rtl" style={{ padding: 32, fontFamily: 'sans-serif' }}>الشهادة دي مش متاحة للطباعة · Not available</p>
  const snap = (c.snapshot ?? {}) as { name?: string; scopeName?: string | null }
  const designs = await listDesigns()
  const pick = pickTemplate(designs, { type: 'STAFF' })
  const design = pick.template?.design ?? FALLBACK
  const qr = await QRCode.toDataURL(verifyUrl(siteBase(), c.certificateNumber, c.verifyCode), { errorCorrectionLevel: 'H', type: 'image/png', width: 300, margin: 2 })
  const data = { number: c.certificateNumber, title: c.title, nameAr: snap.name ?? null, nameEn: snap.name ?? '', course: snap.scopeName ?? null, level: null, track: null, campus: null, issuedOn: c.issuedOn, finalScore: null }
  const o = design.orientation
  return (
    <div className="tn-cert-print keep-light" data-orientation={o}>
      <style>{`
        @page { size: A4 ${o}; margin: 0 }
        body { background: #e2e8f0 }
        .tn-cert-page { width: ${o === 'landscape' ? '297mm' : '210mm'}; height: ${o === 'landscape' ? '210mm' : '297mm'}; margin: 10mm auto; background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,.15); position: relative; overflow: hidden; page-break-after: always; break-after: page }
        @media print { body { background: #fff } .tn-cert-page { margin: 0; box-shadow: none } .tn-no-print { display: none !important } }
      `}</style>
      <PrintBar ids={[]} count={1} skipped={0} anyBack={false} both={false} noLog />
      <CertificateSide side={design.front} design={design} data={data} qr={qr} plain={!pick.template} />
    </div>
  )
}
