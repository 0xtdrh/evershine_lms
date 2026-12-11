'use client'

/**
 * Packages batch (S580): the offer a partner body opens from its link (no sign-in). 1–3 packages side by side; the body
 * picks one and accepts with a name, sends notes, or declines. Opening it tells TechNova. Printable.
 * API /api/public/package-offer/[token].
 */
import { use, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { egp, longDay, PackageSheet, type SheetPackage } from '@/components/packages/PackageSheet'

interface Offer { partner: string; status: string; validUntil: string | null; decidedName: string | null; chosenId: string | null; packages: SheetPackage[] }
type Answer = 'ACCEPT' | 'NOTES' | 'DECLINE'

function View({ token }: { token: string }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const qc = useQueryClient()
  const api = `/api/public/package-offer/${encodeURIComponent(token)}`
  const { data: o, isLoading, error } = useQuery({ queryKey: ['package-offer', token], queryFn: () => fetchApi<Offer>(api), retry: false, refetchOnWindowFocus: false })
  const [pick, setPick] = useState<string | null>(null)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (o) { document.title = `${L('TechNova offer', 'عرض TechNova')} · ${o.partner}`; if (o.packages.length === 1) setPick(o.packages[0].id) } }, [o])
  const open = !!o && (o.status === 'SENT' || o.status === 'VIEWED')
  const send = async () => {
    setBusy(true); setErr(null)
    try { await fetchApi(api, { method: 'POST', body: JSON.stringify({ action: answer, packageId: pick, name, note: note || null }) }); setAnswer(null); await qc.invalidateQueries({ queryKey: ['package-offer', token] }) }
    catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }
  const many = (o?.packages.length ?? 0) > 1
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-4 print:bg-white print:p-0">
      <div className={`mx-auto space-y-4 ${many ? 'max-w-5xl' : 'max-w-2xl'}`}>
        <div className="flex items-center justify-between print:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" />
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"><Printer className="h-4 w-4" />{L('Print', 'اطبع')}</button>
            <LanguageSwitch />
          </div>
        </div>
        {isLoading && <div className="h-64 animate-pulse rounded-3xl bg-white" />}
        {error && !o && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This offer was not found. Ask TechNova for a new link.', 'العرض ده مش موجود. اطلب من TechNova لينك جديد.')}</p>}
        {o && (
          <>
            <header className="rounded-3xl bg-white p-5 shadow-sm print:rounded-none print:shadow-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/bglogo.png" alt="TechNova" className="mb-2 hidden h-16 w-auto print:block" />
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{L('TechNova offer', 'عرض TechNova')}</p>
              <h1 className="text-xl font-bold text-slate-900">{L('To', 'إلى')}: {o.partner}</h1>
              {o.validUntil && <p className={`text-sm ${o.status === 'EXPIRED' ? 'font-semibold text-rose-600' : 'text-slate-600'}`}>{L('Valid until', 'ساري لحد')} {longDay(o.validUntil)}</p>}
              {many && open && <p className="mt-1 text-sm text-slate-600">{L('Choose the package that suits you.', 'اختار الباقة اللي تناسبك.')}</p>}
            </header>

            <div className={`grid gap-4 ${many ? 'md:grid-cols-2 xl:grid-cols-3' : ''}`}>
              {o.packages.map((p) => {
                const chosen = o.chosenId === p.id
                const on = pick === p.id
                return (
                  <article key={p.id} data-document-page className={`flex flex-col rounded-3xl bg-white p-5 shadow-sm print:break-inside-avoid print:rounded-none print:shadow-none ${chosen ? 'ring-2 ring-emerald-500' : on && open ? 'ring-2 ring-indigo-500' : ''}`}>
                    <div className="flex-1"><PackageSheet p={p} compact={many} /></div>
                    {chosen && <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-emerald-50 p-2 text-sm font-semibold text-emerald-800"><Check className="h-4 w-4" />{L('Accepted', 'اتوافق عليها')}{o.decidedName && ` — ${o.decidedName}`}</p>}
                    {many && open && (
                      <button type="button" onClick={() => setPick(p.id)} aria-pressed={on} className={`mt-3 min-h-11 rounded-xl border px-3 text-sm font-semibold print:hidden ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-800'}`}>
                        {on ? L('Chosen', 'اتختارت') : L(`Choose this one — ${egp(p.total)}`, `اختار دي — ${egp(p.total)}`)}
                      </button>
                    )}
                  </article>
                )
              })}
            </div>

            {!open && !o.chosenId && (
              <p className="rounded-3xl bg-white p-5 text-center text-sm font-semibold text-slate-700">
                {o.status === 'EXPIRED' ? L('This offer has expired. Ask TechNova for a new one.', 'العرض ده انتهى. اطلب من TechNova عرض جديد.') : o.status === 'NOTES' ? L('Your notes reached TechNova. We will send you an updated offer.', 'ملاحظاتك وصلت TechNova. هنبعتلك عرض معدّل.') : L('This offer was declined.', 'العرض ده اترفض.')}
              </p>
            )}

            {open && (
              <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm print:hidden">
                {!answer ? (
                  <div className="grid gap-2 sm:grid-cols-3">
                    <button type="button" disabled={!pick} onClick={() => setAnswer('ACCEPT')} className="min-h-12 rounded-xl bg-emerald-600 px-3 text-sm font-bold text-white disabled:opacity-40">{L('We accept', 'موافقين')}</button>
                    <button type="button" onClick={() => setAnswer('NOTES')} className="min-h-12 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-800">{L('We have notes / ask for a change', 'عندنا ملاحظات / عايزين تعديل')}</button>
                    <button type="button" onClick={() => setAnswer('DECLINE')} className="min-h-12 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-600">{L('Not now', 'مش دلوقتي')}</button>
                    {many && !pick && <p className="text-xs text-slate-500 sm:col-span-3">{L('Choose a package first to accept.', 'اختار باقة الأول علشان توافق.')}</p>}
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-sm font-bold text-slate-900">{answer === 'ACCEPT' ? L(`You accept: ${o.packages.find((p) => p.id === pick)?.title ?? ''}`, `هتوافق على: ${o.packages.find((p) => p.id === pick)?.title ?? ''}`) : answer === 'NOTES' ? L('Write your notes', 'اكتب ملاحظاتك') : L('Tell us why (optional)', 'قولنا السبب (اختياري)')}</p>
                    <label className="block space-y-1 text-sm"><span>{L('Your name and position', 'اسمك ووظيفتك')}</span><input className="h-11 w-full rounded-xl border border-slate-300 px-3" value={name} onChange={(e) => setName(e.target.value)} /></label>
                    <label className="block space-y-1 text-sm"><span>{answer === 'NOTES' ? L('Notes', 'الملاحظات') : L('Note (optional)', 'ملاحظة (اختياري)')}</span><textarea className="min-h-24 w-full rounded-xl border border-slate-300 p-3" value={note} onChange={(e) => setNote(e.target.value)} /></label>
                    {err && <p role="alert" className="text-sm font-semibold text-rose-700">{err}</p>}
                    <div className="flex gap-2">
                      <button type="button" disabled={busy || name.trim().length < 3 || (answer === 'NOTES' && note.trim().length < 3)} onClick={send} className="min-h-11 flex-1 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white disabled:opacity-40">{L('Send', 'ابعت')}</button>
                      <button type="button" onClick={() => { setAnswer(null); setErr(null) }} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default function PackageOfferPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View token={token} /></I18nProvider>
}
