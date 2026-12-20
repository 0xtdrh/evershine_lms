/**
 * 9-ب batch 3 (10/12): print certificates — /reports/certificates?ids=a,b,c (&sides=front|both).
 * One A4 page per side (front, then the back when the design has one and «both» is chosen), real Arabic shaping (the
 * browser prints, not jsPDF), positions in % so any design prints the same. A certificate without a design prints on a
 * clean built-in frame, so printing never stops for lack of a design (owner: «سهولة الطباعة»).
 * S890 (owner 13/12): the design's language decides (Arabic / English / two certificates / both on one); the team may choose
 * another language for this print (&lang=AR|EN|TWO|BOTH).
 * certificates:read + places. Held (approval / payment) and revoked certificates are not printed.
 */
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { printableForFamily } from '@/lib/certificates/family-print'
import { printItems } from '@/lib/certificates/print'
import { copiesOf, inLanguage, LANGS, plainDesign, type Lang } from '@/lib/certificates/design'
import { getCertSettings } from '@/lib/certificates/settings'
import { CertificateSide } from '@/components/certificates/CertificateSide'
import { PrintBar } from '@/components/certificates/PrintBar'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Certificates — print', robots: { index: false } }

export default async function PrintCertificatesPage({ searchParams }: { searchParams: Promise<{ ids?: string; sides?: string; lang?: string }> }) {
  const session = await auth()
  if (!session?.user) redirect('/login')
  const sp = await searchParams
  const who = { id: session.user.id as string, role: session.user.role as string }
  const ids = String(sp.ids ?? '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 300)
  // owner 11/12: a parent / student prints their own certificate when the rule allows it and prints are left
  const family = !checkPermission(session.user.role as never, 'certificates', 'read') ? await printableForFamily(who, ids) : null
  if (family && !family.ok.length) {
    return <p dir="rtl" style={{ padding: 32, fontFamily: 'sans-serif' }}>الطباعة مش متاحة للشهادة دي — اطلبها من الفرع · Printing is not available — ask the branch</p>
  }
  const items = family ? await printItems(who, family.ok, family.studentIds) : await printItems(who, ids)
  const both = sp.sides !== 'front'
  // the family prints what the branch chose; only the team may pick another language for one print
  const lang = !family && LANGS.includes(sp.lang as Lang) ? (sp.lang as Lang) : null
  const plain = plainDesign(lang ?? (await getCertSettings()).language)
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
      <PrintBar ids={items.map((i) => i.id)} count={items.length} skipped={ids.length - items.length} anyBack={anyBack} both={both} family={!!family} lang={lang} />
      {items.map((it) => {
        const copies = copiesOf(it.design ? inLanguage(it.design, lang) : plain)
        return copies.map((design) => (
          <div key={`${it.id}:${design.language}`}>
            <CertificateSide side={design.front} design={design} data={it.data} qr={it.qr} logos={it.logos} plain={!it.design} />
            {both && design.back ? <CertificateSide side={design.back} design={design} data={it.data} qr={it.qr} /> : null}
          </div>
        ))
      })}
    </div>
  )
}
