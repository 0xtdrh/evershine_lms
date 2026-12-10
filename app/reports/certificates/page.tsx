/**
 * 9-ب batch 3 (10/12): print certificates — /reports/certificates?ids=a,b,c (&sides=front|both).
 * One A4 page per side (front, then the back when the design has one and «both» is chosen), real Arabic shaping (the
 * browser prints, not jsPDF), positions in % so any design prints the same. A certificate without a design prints on a
 * clean built-in frame, so printing never stops for lack of a design (owner: «سهولة الطباعة»).
 * certificates:read + places. Held (approval / payment) and revoked certificates are not printed.
 */
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { printItems } from '@/lib/certificates/print'
import { starterLayout, type TemplateDesign } from '@/lib/certificates/design'
import { CertificateSide } from '@/components/certificates/CertificateSide'
import { PrintBar } from '@/components/certificates/PrintBar'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Certificates — print', robots: { index: false } }

const FALLBACK: TemplateDesign = {
  language: 'BOTH', certType: null, scopeType: 'COMPANY', scopeId: null, orientation: 'landscape', signatures: [],
  front: { backgroundUrl: null, layout: starterLayout('BOTH', 0) }, back: null,
}

export default async function PrintCertificatesPage({ searchParams }: { searchParams: Promise<{ ids?: string; sides?: string }> }) {
  const session = await auth()
  if (!session?.user) redirect('/login')
  const sp = await searchParams
  if (!checkPermission(session.user.role as never, 'certificates', 'read')) {
    return <p style={{ padding: 32, fontFamily: 'sans-serif' }}>ليس لديك صلاحية طباعة الشهادات · No permission</p>
  }
  const ids = String(sp.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 300)
  const items = await printItems({ id: session.user.id as string, role: session.user.role as string }, ids)
  const both = sp.sides !== 'front'
  const anyBack = items.some((i) => i.design?.back)
  const orientation = items[0]?.design?.orientation ?? 'landscape'
  return (
    <div className="tn-cert-print keep-light" data-orientation={orientation}>
      <style>{`
        @page { size: A4 ${orientation}; margin: 0 }
        body { background: #e2e8f0 }
        .tn-cert-page { width: ${orientation === 'landscape' ? '297mm' : '210mm'}; height: ${orientation === 'landscape' ? '210mm' : '297mm'}; margin: 10mm auto; background: #fff; box-shadow: 0 2px 12px rgba(0,0,0,.15); break-after: page; page-break-after: always; overflow: hidden }
        @media print { body { background: #fff } .tn-cert-page { margin: 0; box-shadow: none } .tn-no-print { display: none !important } }
      `}</style>
      <PrintBar ids={items.map((i) => i.id)} count={items.length} skipped={ids.length - items.length} anyBack={anyBack} both={both} />
      {items.map((it) => {
        const design = it.design ?? FALLBACK
        return (
          <div key={it.id}>
            <CertificateSide side={design.front} design={design} data={it.data} qr={it.qr} plain={!it.design} />
            {both && design.back ? <CertificateSide side={design.back} design={design} data={it.data} qr={it.qr} /> : null}
          </div>
        )
      })}
    </div>
  )
}
