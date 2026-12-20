'use client'

/**
 * 6-1 forms: the public form, one step at a time on a phone (progress bar, «next» checks only this step, «back»).
 * Reads the source from the link (?src= &c= &ref=), reports the steps reached (S126), keeps the answers while the page is
 * open (sessionStorage, so a reload keeps them), and shows the thank-you screen (+ the password link of a new family account).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Loader2, PartyPopper } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { checkAnswers, isShown, stepsOf, type Answers, type FormField } from '@/lib/forms/rules'
import { FieldInput, type Prefill } from './FieldInput'
import { QRCodeSVG } from 'qrcode.react'

export type PublicForm = {
  slug: string; titleEn: string; titleAr: string; introEn: string | null; introAr: string | null; version: number
  fields: FormField[]; theme: 'PARENTS' | 'KIDS'; account: string; thanksEn: string; thanksAr: string; goal: string
}

const rid = () => Math.random().toString(36).slice(2, 12) + Date.now().toString(36)

export function FormRunner({ form, prefill, preview = false, placesLeft }: { form: PublicForm; prefill: Prefill; preview?: boolean; placesLeft?: number | null }) {
  const kids = form.theme === 'KIDS'
  const key = `tn_form_${form.slug}_v${form.version}`
  const [answers, setAnswers] = useState<Answers>({})
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [stepIdx, setStepIdx] = useState(0)
  const [sending, setSending] = useState(false)
  const [done, setDone] = useState<{ thanksEn: string; thanksAr: string; newAccount: boolean; eventBooking?: { ticket: string; status: string; total: number; slug: string } | null } | null>(null)
  const [serverError, setServerError] = useState<string | null>(null)
  const session = useRef<string>('')
  const query = useRef<Record<string, string>>({})
  const honey = useRef<HTMLInputElement>(null)

  // restore what was typed (same tab), fill the signed-in family, read the source
  useEffect(() => {
    try { const s = sessionStorage.getItem(key); if (s) setAnswers(JSON.parse(s)) } catch { /* ignore */ }
    try { session.current = sessionStorage.getItem(`${key}_s`) || rid(); sessionStorage.setItem(`${key}_s`, session.current) } catch { session.current = rid() }
    try { query.current = Object.fromEntries(new URLSearchParams(window.location.search)) } catch { /* ignore */ }
    if (prefill) {
      setAnswers((a) => {
        const next = { ...a }
        for (const f of form.fields) if (f.type === 'CONTACT' && !next[f.id]) next[f.id] = prefill.contact
        return next
      })
    }
    if (!preview) send('VIEW', 0)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => { try { sessionStorage.setItem(key, JSON.stringify(answers)) } catch { /* ignore */ } }, [answers, key])

  const steps = useMemo(() => stepsOf(form.fields, answers), [form.fields, answers])
  const step = steps[Math.min(stepIdx, steps.length - 1)] ?? 1
  const last = stepIdx >= steps.length - 1
  const shown = form.fields.filter((f) => f.step === step && isShown(f, answers))

  function send(kind: 'VIEW' | 'STEP', s: number) {
    if (preview) return
    fetch(`/api/public/forms/${form.slug}/event`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ session: session.current, kind, step: s, src: query.current.src ?? query.current.utm_source }), keepalive: true }).catch(() => {})
  }

  const next = () => {
    const r = checkAnswers(form.fields, answers, step)
    const mine = Object.fromEntries(Object.entries(r.errors).filter(([id]) => shown.some((f) => f.id === id)))
    setErrors(mine)
    if (Object.keys(mine).length) { document.querySelector(`[data-field="${Object.keys(mine)[0]}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }
    if (last) return submit()
    setStepIdx((i) => i + 1)
    send('STEP', steps[stepIdx + 1] ?? step + 1)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function submit() {
    if (preview) { setDone({ thanksEn: form.thanksEn, thanksAr: form.thanksAr, newAccount: false }); return }
    setSending(true); setServerError(null)
    try {
      const res = await fetch(`/api/public/forms/${form.slug}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers, website: honey.current?.value || '', session: session.current, q: query.current }),
      })
      const json = await res.json().catch(() => null)
      if (!res.ok || !json?.success) {
        const details = (json?.error?.details ?? []) as { field: string; message: string }[]
        if (details.length) {
          setErrors(Object.fromEntries(details.map((d) => [d.field, d.message])))
          const first = form.fields.find((f) => f.id === details[0].field)
          if (first) setStepIdx(Math.max(0, steps.indexOf(first.step)))
        }
        const m = String(json?.error?.message ?? 'Could not send · ماتبعتش')
        setServerError(m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m)
        return
      }
      try { sessionStorage.removeItem(key) } catch { /* ignore */ }
      setDone({ thanksEn: json.data.thanksEn, thanksAr: json.data.thanksAr, newAccount: !!json.data.newAccount, eventBooking: json.data.eventBooking ?? null })
      window.scrollTo({ top: 0 })
    } catch {
      setServerError(L('No connection — your answers are kept, try again', 'مفيش نت — إجاباتك محفوظة، جرّب تاني'))
    } finally { setSending(false) }
  }

  if (done) {
    return (
      <div className={`space-y-4 rounded-3xl bg-white p-6 text-center shadow-sm motion-safe:animate-in motion-safe:zoom-in-95 ${kids ? 'border-4 border-amber-200' : 'border border-slate-200'}`} role="status">
        <PartyPopper className={`mx-auto ${kids ? 'h-16 w-16' : 'h-12 w-12'} text-amber-500`} />
        <p className={`${kids ? 'text-2xl' : 'text-xl'} font-bold text-slate-900`}>{L('Sent!', 'اتبعت!')}</p>
        {/* 20/12: a family put on the waiting list was told «the booking is in, the ticket is below» and «you are waiting» together */}
        {done.eventBooking?.status !== 'WAITING' && <p className="whitespace-pre-line text-slate-600">{L(done.thanksEn || done.thanksAr || 'Thank you!', done.thanksAr || done.thanksEn || 'شكرًا!')}</p>}
        {done.eventBooking && (
          done.eventBooking.status === 'WAITING' ? (
            <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{L('The event is full: you are on the waiting list. We tell you as soon as a seat is free.', 'الفعالية كملت: انتو في قائمة الانتظار. هنبلّغكم أول ما مكان يفضى.')}</p>
          ) : (
            <div className="space-y-2 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-900">
              <div className="mx-auto w-fit rounded-lg bg-white p-2"><QRCodeSVG value={`EV-${done.eventBooking.ticket}`} size={140} /></div>
              <p>{L('Your ticket', 'تذكرتكم')}: <b dir="ltr">EV-{done.eventBooking.ticket}</b></p>
              <p className="text-xs">{L('Show it at the door. The pickup code and the reminders reach your family account.', 'ورّوها على الباب. كود الاستلام والتذكيرات بيوصلوا لحساب العيلة.')}{done.eventBooking.total > 0 ? L(` To pay: ${done.eventBooking.total} EGP.`, ` المطلوب: ${done.eventBooking.total} ج.`) : ''}</p>
              <a href={`/api/public/events/${done.eventBooking.slug}/ics`} className="inline-block text-xs font-medium text-indigo-700 underline">{L('Add to my calendar', 'ضيفها للتقويم')}</a>
            </div>
          )
        )}
        {done.newAccount && (
          <p className="rounded-2xl bg-indigo-50 p-3 text-sm leading-relaxed text-indigo-900">
            {L('We made a family account with your mobile number, to follow your child (sessions, invoices, reports). We will send you a WhatsApp link to choose its password.',
              'عملنالك حساب عيلة برقم موبايلك، تتابع منه ابنك (الحصص والفواتير والتقارير). هنبعتلك لينك على الواتساب تختار منه كلمة السر.')}
          </p>
        )}
      </div>
    )
  }

  const pct = steps.length > 1 ? Math.round((stepIdx / (steps.length - 1)) * 100) : 100
  return (
    <div className="space-y-4">
      {steps.length > 1 && (
        <div className="space-y-1" aria-label={L('Progress', 'التقدّم')}>
          <div className="flex justify-between text-xs text-slate-500"><span>{L(`Step ${stepIdx + 1} of ${steps.length}`, `خطوة ${stepIdx + 1} من ${steps.length}`)}</span>{placesLeft != null && <span className="font-semibold text-amber-700">{L(`${placesLeft} places left`, `فاضل ${arCount(placesLeft, AR_NOUN.place)}`)}</span>}</div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full transition-all duration-300 ${kids ? 'bg-gradient-to-r from-amber-400 to-pink-500' : 'bg-indigo-600'}`} style={{ width: `${Math.max(6, pct)}%` }} /></div>
        </div>
      )}
      <div key={step} className={`space-y-5 rounded-3xl bg-white p-4 shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 sm:p-6 ${kids ? 'border-4 border-indigo-100' : 'border border-slate-200'}`}>
        {shown.map((f) => (
          <FieldInput key={f.id} f={f} kids={kids} slug={form.slug} prefill={prefill} value={answers[f.id]} error={errors[f.id]}
            onChange={(v) => { setAnswers((a) => ({ ...a, [f.id]: v })); if (errors[f.id]) setErrors((e) => { const n = { ...e }; delete n[f.id]; return n }) }} />
        ))}
        {/* bots fill every field; people never see this one */}
        <input ref={honey} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 opacity-0" />
      </div>
      {serverError && <p className="rounded-xl bg-rose-50 p-3 text-sm font-medium text-rose-700" role="alert">{serverError}</p>}
      <div className="sticky bottom-0 -mx-4 flex gap-2 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-4">
        {stepIdx > 0 && (
          <button type="button" onClick={() => { setStepIdx((i) => i - 1); window.scrollTo({ top: 0 }) }} className="inline-flex min-h-12 items-center gap-1 rounded-xl border border-slate-200 bg-white px-4 font-semibold text-slate-700 active:scale-[0.98]">
            <ArrowRight className="h-4 w-4 ltr:rotate-180" />{L('Back', 'رجوع')}
          </button>
        )}
        <button type="button" onClick={next} disabled={sending} className={`inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl font-bold text-white shadow-lg transition active:scale-[0.98] disabled:opacity-60 ${kids ? 'bg-gradient-to-r from-amber-500 to-pink-500 text-lg' : 'bg-indigo-600'}`}>
          {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : last ? L('Send', 'ابعت') : <>{L('Next', 'التالي')}<ArrowLeft className="h-4 w-4 ltr:rotate-180" /></>}
        </button>
      </div>
    </div>
  )
}

