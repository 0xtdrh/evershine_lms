'use client'

/** Events batch 4 (S1250): a new event partner writes its own details and logo from the link TechNova sent (no sign-in, one use). API /api/public/event-partner/[token]. */
import { use, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ImagePlus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { LOGO_MAX, PARTNER_ROLE_NAME, type EventPartnerRole } from '@/lib/events/partner-rules'

type Two = { en: string; ar: string }
interface Info { name: string; roles: EventPartnerRole[]; state: 'OPEN' | 'SENT' | 'EXPIRED'; event: { title: Two; when: Two } | null }
const lab = 'mb-1 block text-sm font-medium text-slate-700'

function View({ token }: { token: string }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const { data: d, isLoading, error } = useQuery({ queryKey: ['event-partner', token], queryFn: () => fetchApi<Info>(`/api/public/event-partner/${token}`), retry: false })
  const [v, setV] = useState<{ name: string | null; contactName: string; phone: string; email: string; address: string; note: string }>({ name: null, contactName: '', phone: '', email: '', address: '', note: '' })
  const [logo, setLogo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const name = v.name ?? d?.name ?? ''
  const choose = (f: File | undefined) => {
    if (!f) return
    if (f.size > LOGO_MAX) { setErr(L('The logo is bigger than 1 MB', 'اللوجو أكبر من 1 ميجا')); return }
    const r = new FileReader()
    r.onload = () => { setErr(null); setLogo(String(r.result)) }
    r.readAsDataURL(f)
  }
  const send = async () => {
    setBusy(true); setErr(null)
    try { await fetchApi(`/api/public/event-partner/${token}`, { method: 'POST', body: JSON.stringify({ ...v, name, logo }) }); setSent(true) } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }
  const field = (k: 'contactName' | 'phone' | 'email' | 'address', en: string, ar: string, p: React.ComponentProps<typeof Input> = {}) => <label className="block"><span className={lab}>{L(en, ar)}</span><Input className="h-12" value={v[k]} maxLength={k === 'address' ? 300 : 120} onChange={(e) => setV({ ...v, [k]: e.target.value })} {...p} /></label>
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-4">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto" />
          <LanguageSwitch />
        </div>
        {isLoading && <PageSkeleton variant="form" rows={4} />}
        {error && !d && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{bi((error as Error).message)}</p>}
        {d && (sent || d.state === 'SENT') && <div className="space-y-2 rounded-3xl bg-white p-8 text-center"><Check className="mx-auto h-12 w-12 rounded-full bg-emerald-100 p-2 text-emerald-700" /><h1 className="text-xl font-bold text-slate-900">{L('We got your details', 'بياناتكم وصلت')}</h1><p className="text-slate-600">{L('Our team looks at them and calls you.', 'فريقنا هيراجعها ويكلّمكم.')}</p></div>}
        {d && !sent && d.state === 'EXPIRED' && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This link has ended. Ask us for a new one.', 'اللينك ده انتهى. اطلبوا مننا واحد جديد.')}</p>}
        {d && !sent && d.state === 'OPEN' && (
          <form className="space-y-4 rounded-3xl bg-white p-5 shadow-sm" onSubmit={(e) => { e.preventDefault(); send() }}>
            <div><h1 className="text-xl font-bold text-slate-900">{L('Be our partner', 'خليك شريك معانا')}</h1>
              <p className="text-sm text-slate-600">{d.roles.map((r) => `${PARTNER_ROLE_NAME[r].icon} ${L(PARTNER_ROLE_NAME[r].en, PARTNER_ROLE_NAME[r].ar)}`).join(' · ')}</p>
              {d.event && <p className="mt-1 rounded-xl bg-indigo-50 p-2 text-sm text-indigo-900">🎉 {L(d.event.title.en, d.event.title.ar)} · {L(d.event.when.en, d.event.when.ar)}</p>}</div>
            <label className="block"><span className={lab}>{L('Your name as it shows on our posters', 'اسمكم زي ما هيظهر على البوستر')}</span><Input className="h-12" value={name} maxLength={120} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
            {field('contactName', 'Who we talk to', 'مين نكلّمه')}
            {field('phone', 'Mobile', 'الموبايل', { dir: 'ltr', inputMode: 'tel', type: 'tel', maxLength: 20 })}
            {field('email', 'E-mail (optional)', 'الإيميل (اختياري)', { dir: 'ltr', type: 'email' })}
            {field('address', 'Address (optional)', 'العنوان (اختياري)')}
            <div><span className={lab}>{L('Your logo (PNG or JPG, up to 1 MB)', 'اللوجو (PNG أو JPG لحد 1 ميجا)')}</span>
              <label className="flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 p-2 text-sm text-slate-600">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {logo ? <img src={logo} alt="" className="h-20 object-contain" /> : <><ImagePlus className="h-5 w-5" /> {L('Choose a picture', 'اختاروا الصورة')}</>}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => choose(e.target.files?.[0])} />
              </label></div>
            <label className="block"><span className={lab}>{L('Anything you want to tell us (optional)', 'حابين تقولولنا حاجة؟ (اختياري)')}</span><Textarea rows={3} maxLength={800} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
            {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{err}</p>}
            <Button type="submit" className="h-12 w-full text-base" disabled={busy || name.trim().length < 2 || v.contactName.trim().length < 2 || v.phone.trim().length < 8}>{L('Send', 'ابعت')}</Button>
          </form>
        )}
      </div>
    </div>
  )
}

export default function EventPartnerSignUp({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><View token={token} /></I18nProvider>
}
