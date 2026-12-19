import { CheckCircle2, XCircle, ShieldCheck, Calendar, GraduationCap, User, QrCode } from 'lucide-react'
import { certTitleIn } from '@/lib/certificates/title'
import { AcademyLogo } from '@/components/AcademyLogo'
import Link from 'next/link'
import { checkCertificate } from '@/lib/site/verify'

/**
 * The certificate result page as it was before the new website (still used on a real domain until the switch).
 * 9-ب (10/12): reads the check directly (no fetch to our own API). Number only = state; number + QR code = details.
 */
export default async function LegacyVerifyPage({ certificateNumber, code }: { certificateNumber: string; code?: string | null }) {
  const r = await checkCertificate(certificateNumber, code).catch(() => null)
  const isValid = !!r?.valid
  const fmt = (d: string) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(d))

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white flex flex-col" dir="rtl">
      <header className="bg-gradient-to-r from-blue-900 to-blue-700 py-5 px-4 sm:px-8">
        <div className="max-w-2xl mx-auto flex items-center gap-3">
          <AcademyLogo variant="compact" theme="mono-white" />
          <div className="text-white">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight">TechNova</h1>
            <p className="text-xs text-blue-200">التأكد من الشهادة · Certificate check</p>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-start sm:items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden">
          {r ? (
            <>
              <div className={`px-6 py-5 flex items-center gap-3 ${isValid ? 'bg-emerald-50 border-b border-emerald-100' : 'bg-red-50 border-b border-red-100'}`}>
                {isValid ? <CheckCircle2 className="w-8 h-8 text-emerald-600 shrink-0" /> : <XCircle className="w-8 h-8 text-red-600 shrink-0" />}
                <div>
                  <p className={`font-bold text-lg ${isValid ? 'text-emerald-800' : 'text-red-800'}`}>
                    {isValid ? (r.holder === 'STAFF' ? 'مدرّب معتمد من TechNova ✓' : 'شهادة سليمة ✓') : r.state === 'REPLACED' ? 'الشهادة دي اتبدّلت بنسخة أحدث' : r.state === 'EXPIRED' ? 'الشهادة دي خلصت مدتها' : 'الشهادة دي اتلغت'}
                  </p>
                  <p className={`text-xs ${isValid ? 'text-emerald-600' : 'text-red-600'}`} dir="ltr">
                    {isValid ? (r.holder === 'STAFF' ? 'TechNova certified instructor' : 'Genuine TechNova certificate') : r.state === 'REPLACED' ? 'Replaced by a newer copy' : r.state === 'EXPIRED' ? 'Expired' : 'Revoked'}
                  </p>
                </div>
              </div>

              <div className="p-6 space-y-4">
                {r.state === 'REPLACED' && r.replacedBy ? (
                  <p className="text-sm">النسخة الحالية: <Link className="font-mono text-blue-700 underline" href={`/verify/${encodeURIComponent(r.replacedBy)}`} dir="ltr">{r.replacedBy}</Link></p>
                ) : null}
                {r.detailed ? (
                  <>
                    <Row icon={<User className="w-4 h-4" />} label={r.holder === 'STAFF' ? 'اسم المدرب' : 'اسم الطالب'} value={r.studentName ?? ''} />
                    <Row icon={<GraduationCap className="w-4 h-4" />} label="الشهادة" value={certTitleIn(r.title ?? '', 'ar')} sub={[r.courseName, r.levelName].filter(Boolean).join(' — ')} />
                    {r.issuedDate ? <Row icon={<Calendar className="w-4 h-4" />} label="تاريخ الإصدار" value={fmt(r.issuedDate)} /> : null}
                    {r.validUntil ? <Row icon={<Calendar className="w-4 h-4" />} label="سارية لحد" value={fmt(`${r.validUntil}T00:00:00Z`)} /> : null}
                  </>
                ) : (
                  <div className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                    <QrCode className="w-5 h-5 shrink-0 text-slate-400" />
                    <p>الرقم ده لشهادة حقيقية من TechNova. علشان تشوف اسم صاحبها وتفاصيلها، امسح الـ QR اللي على الشهادة نفسها.</p>
                  </div>
                )}
                <Row icon={<ShieldCheck className="w-4 h-4" />} label="رقم الشهادة" value={r.certificateNumber} mono />
              </div>
            </>
          ) : (
            <div className="p-8 text-center space-y-3">
              <XCircle className="w-10 h-10 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-900">مفيش شهادة بالرقم ده</p>
              <p className="text-sm text-slate-500">
                اتأكد إن الرقم <span className="font-mono" dir="ltr">{certificateNumber}</span> مكتوب زي ما هو على الشهادة، أو امسح الـ QR تاني.
              </p>
            </div>
          )}
        </div>
      </main>

      <footer className="text-center pb-8">
        <Link href="/" className="text-xs text-slate-400 hover:text-slate-600">© {new Date().getFullYear()} TechNova</Link>
      </footer>
    </div>
  )
}

function Row({ icon, label, value, sub, mono }: { icon: React.ReactNode; label: string; value: string; sub?: string; mono?: boolean }) {
  return (
    <div className="flex items-start gap-3">
      <span className="text-slate-400 mt-0.5 shrink-0">{icon}</span>
      <div>
        <p className="text-[11px] text-slate-400 font-bold">{label}</p>
        <p className={mono ? 'font-mono text-sm text-slate-700' : 'font-semibold text-slate-900'} dir={mono ? 'ltr' : undefined}>{value}</p>
        {sub ? <p className="text-sm text-slate-500">{sub}</p> : null}
      </div>
    </div>
  )
}
