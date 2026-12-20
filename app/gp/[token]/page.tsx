'use client'

/**
 * S1331 (owner 18/12): the TechNova passport of a child after an event — /gp/<secret link>, no sign-in. The instructor's words
 * first, then what he did, the gift, the next step (tests, discount, trial, register), the map, the certificate picture and
 * «bring a friend». Our own students get the same page as a thank-you, without a gift or a discount. Light colours, phone first.
 * API /api/public/guest-passport/<token>.
 */
import { use, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, PhoneCall, Share2, Star } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { dayText } from '@/components/events/labels'
import { GiftCard } from '@/components/events/passport/GiftCard'
import { drawCard, shareOrSave } from '@/components/events/passport/share-image'
import type { PassportPage } from '@/lib/events/guest-passport'

type Ready = Extract<PassportPage, { state: 'READY' }>
type Say = (e: unknown) => void
const tx = (v: { en: string; ar: string }) => L(v.en || v.ar, v.ar || v.en)
const card = 'space-y-3 rounded-3xl bg-white p-4 shadow-sm'
const btn = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-center text-base font-bold active:scale-[0.98] disabled:opacity-60'

function View({ token }: { token: string }) {
  const { locale } = useI18n()
  const api = `/api/public/guest-passport/${token}`
  const qc = useQueryClient()
  const counted = useRef(false)
  const { data: p, isLoading, error } = useQuery({
    queryKey: ['guest-passport', token], retry: false, staleTime: 30_000,
    queryFn: () => { const seen = counted.current ? '' : '?seen=1'; counted.current = true; return fetchApi<PassportPage>(`${api}${seen}`) },
  })
  const [msg, setMsg] = useState<string | null>(null)
  const say = useCallback<Say>((e) => { const m = (e as Error).message; setMsg(m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m) }, [locale])
  const again = useCallback(() => void qc.invalidateQueries({ queryKey: ['guest-passport', token] }), [qc, token])
  useEffect(() => { if (p) document.title = `${p.name} · TechNova` }, [p])
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), 6000); return () => clearTimeout(t) }, [msg])

  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-indigo-100 via-slate-50 to-cyan-50 px-3 pb-10 pt-3">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto" />
          <LanguageSwitch />
        </div>
        {isLoading && <PageSkeleton variant="form" rows={5} />}
        {error && !p && (
          <div className={`${card} text-center text-slate-600`}>
            <p className="text-4xl">🎫</p>
            <p>{L('This page was not found, or its time ended. Call the branch for a new link.', 'الصفحة دي مش موجودة أو وقتها خلص. كلّم الفرع علشان لينك جديد.')}</p>
          </div>
        )}
        {p?.state === 'SOON' && (
          <div className={`${card} text-center`}>
            <p className="text-5xl">🎒</p>
            <h1 className="text-xl font-bold text-slate-900">{L(`${p.name}'s passport`, `باسبور ${p.name}`)}</h1>
            <p className="text-slate-600">{L('It is being prepared: the stamp, the certificate and the surprise will be here after the event.', 'بيتجهّز دلوقتي: الختم والشهادة والمفاجأة هيبقوا هنا بعد الفعالية.')}</p>
            <p className="text-sm font-semibold text-indigo-700">{tx(p.event.title)}</p>
          </div>
        )}
        {p?.state === 'READY' && <Passport p={p} api={api} token={token} say={say} again={again} />}
        <p className="text-center text-xs text-slate-500">TechNova · <Link href="/policies" className="underline">{L('Policies', 'السياسات')}</Link></p>
      </div>
      {msg && <p role="alert" className="fixed inset-x-3 bottom-4 z-50 mx-auto max-w-lg rounded-2xl bg-slate-900 p-3 text-center text-sm font-semibold text-white shadow-lg">{msg}</p>}
    </div>
  )
}

function Passport({ p, api, token, say, again }: { p: Ready; api: string; token: string; say: Say; again: () => void }) {
  const guest = p.kind === 'GUEST'
  const test = (slug: string) => `/t/${slug}?gp=${token}&back=${encodeURIComponent(`/gp/${token}`)}`
  const date = p.event.date ? dayText(p.event.date) : ''
  return (
    <>
      <header className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-800 to-cyan-700 p-5 text-white shadow-lg">
        <p className="text-xs font-semibold text-indigo-200">{L('TECHNOVA PASSPORT', 'باسبور TechNova')}</p>
        <h1 className={`mt-1 font-extrabold ${p.look === 'YOUNG' ? 'text-4xl' : 'text-3xl'}`}><bdi>{p.name}</bdi></h1>
        <p className="mt-1 inline-block rounded-full bg-white/15 px-3 py-1 text-sm font-semibold">⭐ {tx(p.title)}</p>
        <p className="mt-4 max-w-[62%] text-sm text-indigo-100">{tx(p.event.title)}<span className="block">{date}</span></p>
        {p.stamp && (
          <div role="img" aria-label={L('Event stamp', 'ختم الفعالية')} className="absolute bottom-4 end-4 flex h-24 w-24 -rotate-12 flex-col items-center justify-center rounded-full border-4 border-amber-300 bg-white/10 text-center">
            <span className="text-3xl">{/^[a-z]/i.test(p.stamp.icon) ? '🎪' : p.stamp.icon}</span>
            <span className="text-[10px] font-bold text-amber-200">{L('I WAS THERE', 'كنت هناك')}</span>
          </div>
        )}
      </header>

      {(p.note || p.noteVideo) && (
        <section className={card}>
          <h2 className="text-lg font-bold text-slate-900">💬 {p.note?.by ? L(`From your instructor ${p.note.by}`, `من مدرّبك ${p.note.by}`) : L('From your instructor', 'من مدرّبك')}</h2>
          {p.noteVideo && <video src={p.noteVideo} controls playsInline preload="metadata" controlsList="nodownload" className="max-h-96 w-full rounded-2xl bg-black" />}
          {p.note && <p className="rounded-2xl bg-indigo-50 p-3 text-lg text-slate-800">«{p.note.text}»</p>}
        </section>
      )}

      {(p.tried.length > 0 || p.photos.length > 0 || p.project) && (
        <section className={card}>
          <h2 className="text-lg font-bold text-slate-900">🛠️ {L(`What ${p.firstName} did`, `${p.firstName} عمل إيه`)}</h2>
          {p.tried.length > 0 && <div className="flex flex-wrap gap-2">{p.tried.map((x, i) => <span key={i} className="rounded-full bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-900">✓ {L(x.nameEn || x.nameAr, x.nameAr || x.nameEn)}</span>)}</div>}
          {p.photos.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {p.photos.map((m, i) => m && (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={i} src={m.url} alt={L(`${p.firstName} at the event`, `${p.firstName} في الفعالية`)} loading="lazy" className="aspect-square w-full rounded-2xl object-cover" />
              ))}
            </div>
          )}
          {p.project && <a href={p.project} target="_blank" rel="noopener noreferrer" className="block rounded-xl bg-slate-100 p-3 text-center font-semibold text-indigo-700">🚀 {L('Open my project', 'افتح مشروعي')}</a>}
        </section>
      )}

      {p.gift?.kind === 'PART' && <GiftCard gift={p.gift} api={api} onDone={again} say={say} />}
      {p.gift?.kind === 'COURSE' && <GiftCourse g={p.gift} api={api} say={say} again={again} />}
      {guest && !p.registered && <NextStep p={p} api={api} test={test} say={say} again={again} />}
      {guest && p.registered && (
        <section className={`${card} text-center`}>
          <p className="text-4xl">🎉</p>
          <p className="font-bold text-slate-900">{L(`${p.firstName} learns with us now!`, `${p.firstName} بقى بيتعلّم معانا!`)}</p>
          <Link href="/login" className={`${btn} bg-indigo-600 text-white`}>{L('Open the family account', 'افتح حساب العيلة')}</Link>
        </section>
      )}

      {p.map.levels.length > 0 && <Road p={p} />}
      <Share p={p} date={date} say={say} />
      <Friend p={p} />
      {p.rate.open && <Rate api={api} say={say} />}
    </>
  )
}

/** The event is the first station; the next level is lit, the rest is under clouds. */
function Road({ p }: { p: Ready }) {
  const dot = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-base font-bold'
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-slate-900">🗺️ {L("An inventor's road", 'طريق المخترع')}{p.map.track && <span className="font-normal text-slate-500"> · {p.map.track}</span>}</h2>
      <ol className="space-y-1">
        <li className="flex items-center gap-3"><span className={`${dot} bg-amber-400`}>⭐</span><div><p className="font-bold text-slate-900">{tx(p.event.title)}</p><p className="text-sm text-emerald-700">{L('You are here', 'إنت هنا')}</p></div></li>
        {p.map.levels.map((l, i) => (
          <li key={l.id}>
            <span aria-hidden className="ms-4 block h-4 border-s-4 border-dashed border-indigo-200" />
            <div className="flex items-center gap-3">
              <span className={`${dot} ${i === 0 ? 'bg-indigo-600 text-white' : 'bg-slate-100'}`}>{i === 0 ? '🚩' : '☁️'}</span>
              <div><p className={i === 0 ? 'font-semibold text-slate-900' : 'text-slate-600'}>{l.name}</p><p className="text-xs text-slate-500">{l.course}{i === 0 && <b className="text-indigo-700"> · {L('the next station', 'المحطة الجاية')}</b>}</p></div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function GiftCourse({ g, api, say, again }: { g: Extract<NonNullable<Ready['gift']>, { kind: 'COURSE' }>; api: string; say: Say; again: () => void }) {
  const [busy, setBusy] = useState(false)
  const ask = async () => { setBusy(true); try { await fetchApi(api, { method: 'POST', body: JSON.stringify({ action: 'course' }) }); again() } catch (e) { say(e) } finally { setBusy(false) } }
  return (
    <section id="gift" className={card}>
      <h2 className="text-lg font-bold text-slate-900">🎁 {L('Your gift: a full recorded course', 'هديتك: كورس مسجّل كامل')}</h2>
      {(g.title.ar || g.title.en) && <p className="text-slate-700">{tx(g.title)}</p>}
      {g.done ? <p className="rounded-xl bg-emerald-100 p-3 text-center font-semibold text-emerald-900">{L('Finished! Well done 🎉', 'خلّصته! برافو 🎉')}</p>
        : g.asked ? <p className="rounded-xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-900">{L('We got it. The branch sends you the link of your family account on WhatsApp.', 'وصلنا. الفرع هيبعتلكم لينك حساب العيلة على واتساب.')}</p>
        : <button type="button" disabled={busy} onClick={() => void ask()} className={`${btn} bg-amber-400 text-slate-900`}>{L('I want my gift', 'عايز هديتي')}</button>}
    </section>
  )
}

function NextStep({ p, api, test, say, again }: { p: Ready; api: string; test: (s: string) => string; say: Say; again: () => void }) {
  const [busy, setBusy] = useState(false)
  const ask = async (action: 'trial' | 'call') => { setBusy(true); try { await fetchApi(api, { method: 'POST', body: JSON.stringify({ action }) }); again() } catch (e) { say(e) } finally { setBusy(false) } }
  const r = p.reward, t = p.tests
  const days = r?.next ? Math.max(1, Math.ceil((new Date(r.next.at).getTime() - Date.now()) / 86_400_000)) : 0
  const result = t?.level ? { icon: t.level.emoji || '🎯', label: L('Your level', 'مستواك'), v: t.level } : t?.track ? { icon: t.track.emoji || '🧭', label: L('Your track', 'مسارك'), v: t.track } : null
  const nextTest = !t?.person || t.level ? null : t.track ? t.levelTest : t.trackTest
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-slate-900">🚀 {L('The next step', 'الخطوة الجاية')}</h2>
      {r && (
        <div className="rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50 p-3 text-center">
          {r.code ? (
            <>
              <p className="font-bold text-rose-900">{L(`${r.pct}% off your first month`, `خصم ${r.pct}% على أول شهر`)}</p>
              <p dir="ltr" className="my-1 select-all font-mono text-xl font-extrabold text-slate-900">{r.code}</p>
              {r.ends && <p className="text-sm text-rose-800">{L(`Until ${dayText(r.ends)}`, `لحد ${dayText(r.ends)}`)}</p>}
            </>
          ) : (
            <>
              <p className="font-bold text-rose-900">{L(`Finish the gift and get ${r.pct}% off your first month`, `خلّص الهدية وخد خصم ${r.pct}% على أول شهر`)}</p>
              {r.next && <p className="text-sm text-rose-800">⏳ {L(`In ${days} days it becomes ${r.next.pct}%`, `بعد ${arCount(days, AR_NOUN.day)} هيبقى ${r.next.pct}%`)}</p>}
            </>
          )}
        </div>
      )}
      {result && <p className="rounded-2xl bg-emerald-50 p-3 text-center font-semibold text-emerald-900">{result.icon} {result.label}: {tx(result.v)}</p>}
      {nextTest && <Link href={test(nextTest)} className={`${btn} border-2 border-indigo-200 bg-white text-indigo-700`}>{t?.track ? `🎯 ${L('Which level suits you?', 'أنهي مستوى يناسبك؟')}` : `🧭 ${L('Find the track that suits you', 'اعرف أنهي مسار يناسبك')}`}</Link>}
      {p.asked.trial
        ? <p className="rounded-2xl bg-cyan-50 p-3 text-center text-sm font-semibold text-cyan-900">{L('We got your trial request. The branch will call you with the time.', 'طلب حصة التجربة وصلنا. الفرع هيكلّمكم بالميعاد.')}</p>
        : <button type="button" disabled={busy} onClick={() => void ask('trial')} className={`${btn} bg-indigo-600 text-white`}>🤖 {L('Book a trial session', 'احجز حصة تجربة')}</button>}
      <div className="grid grid-cols-2 gap-2">
        <Link href={p.register ? `/register?course=${encodeURIComponent(p.register)}&src=EVENT_GUEST` : '/register?src=EVENT_GUEST'} className={`${btn} border border-slate-200 bg-white text-slate-800`}>{L('Register now', 'سجّل دلوقتي')}</Link>
        <button type="button" disabled={busy || p.asked.call} onClick={() => void ask('call')} className={`${btn} border border-slate-200 bg-white text-slate-800`}><PhoneCall className="h-4 w-4" />{p.asked.call ? L('We will call', 'هنكلّمكم') : L('Call me', 'كلّموني')}</button>
      </div>
    </section>
  )
}

function Share({ p, date, say }: { p: Ready; date: string; say: Say }) {
  const { locale } = useI18n()
  const [busy, setBusy] = useState(false)
  const make = async (shape: 'SQUARE' | 'STORY') => {
    setBusy(true)
    try {
      const blob = await drawCard({ name: p.firstName, title: tx(p.title), event: tx(p.event.title), date, line: L('A new inventor is on the way 🚀', 'مخترع جديد في الطريق 🚀'), color: p.stamp?.color ?? '#4f46e5' }, shape, locale === 'ar')
      await shareOrSave(blob, `technova-${shape.toLowerCase()}.png`)
    } catch { say(new Error('The picture could not be made. Try again · الصورة ماتعملتش. جرّب تاني')) } finally { setBusy(false) }
  }
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-slate-900">🏅 {L('The participation certificate', 'شهادة المشاركة')}</h2>
      <div className="rounded-2xl border-4 border-double border-indigo-200 p-4 text-center">
        <p className="text-xs text-slate-500">{L('Certificate of participation', 'شهادة مشاركة')}</p>
        <p className="my-1 text-2xl font-extrabold text-indigo-950"><bdi>{p.name}</bdi></p>
        <p className="text-sm text-slate-700">{tx(p.event.title)}</p>
        <p className="text-xs text-slate-500">{date}</p>
      </div>
      <p className="text-sm text-slate-600">{L('A picture ready to post, with the first name only:', 'صورة جاهزة للنشر، بالاسم الأول بس:')}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={() => void make('STORY')} className={`${btn} bg-fuchsia-700 text-white`}><Share2 className="h-4 w-4" />{L('For a story', 'للستوري')}</button>
        <button type="button" disabled={busy} onClick={() => void make('SQUARE')} className={`${btn} border border-slate-200 bg-white text-slate-800`}><Download className="h-4 w-4" />{L('Square', 'مربّعة')}</button>
      </div>
    </section>
  )
}

function Friend({ p }: { p: Ready }) {
  const n = p.friend.next
  if (!n && !p.friend.came) return null
  const invite = () => {
    const url = `${window.location.origin}/e/${n!.slug}?gp=${p.friend.code}`
    const text = L(`${p.firstName} invites you to «${n!.title.en || n!.title.ar}» at TechNova 🤖\n${url}`, `${p.firstName} عازمك على «${n!.title.ar}» في TechNova 🤖\n${url}`)
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-slate-900">🤝 {L('Bring a friend', 'هات صاحبك')}</h2>
      {p.friend.came > 0 && <p className="rounded-2xl bg-amber-100 p-3 text-center font-bold text-amber-900">🏵️ {L(`TechNova ambassador! Friends who came through you: ${p.friend.came}`, `سفير TechNova! صحاب جم عن طريقك: ${p.friend.came}`)}</p>}
      {n && (
        <>
          <p className="text-sm text-slate-600">{L('Invite a friend to', 'اعزم صاحبك على')} <b>{tx(n.title)}</b> · {dayText(n.date)} {n.start}. {L('When he books, you become a TechNova ambassador.', 'أول ما يحجز، تبقى سفير TechNova.')}</p>
          <button type="button" onClick={invite} className={`${btn} bg-emerald-700 text-white`}>{L('Invite on WhatsApp', 'ابعت الدعوة على واتساب')}</button>
        </>
      )}
    </section>
  )
}

function Rate({ api, say }: { api: string; say: Say }) {
  const [n, setN] = useState(0), [note, setNote] = useState(''), [done, setDone] = useState(false), [busy, setBusy] = useState(false)
  const send = async () => { setBusy(true); try { await fetchApi(api, { method: 'POST', body: JSON.stringify({ action: 'rate', rating: n, note: note || null }) }); setDone(true) } catch (e) { say(e) } finally { setBusy(false) } }
  if (done) return <p role="status" className={`${card} text-center font-semibold text-emerald-800`}>{L('Thank you!', 'شكرًا ليكم!')}</p>
  return (
    <section className={card}>
      <h2 className="text-lg font-bold text-slate-900">{L('How was the event?', 'الفعالية كانت عاملة إزاي؟')}</h2>
      <div className="flex justify-center gap-1">{[1, 2, 3, 4, 5].map((x) => <button key={x} type="button" aria-pressed={n === x} aria-label={L(`${x} of 5`, `${x} من 5`)} onClick={() => setN(x)} className="p-2"><Star className={`h-8 w-8 ${x <= n ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} /></button>)}</div>
      {n > 0 && (
        <>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} aria-label={L('A note', 'ملاحظة')} placeholder={L('Anything to tell us?', 'تحبوا تقولولنا حاجة؟')} className="w-full rounded-xl border border-slate-200 p-3 text-base" />
          <button type="button" disabled={busy} onClick={() => void send()} className={`${btn} bg-indigo-600 text-white`}>{L('Send', 'ابعت')}</button>
        </>
      )}
    </section>
  )
}

export default function GuestPassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><View token={token} /></I18nProvider>
}
