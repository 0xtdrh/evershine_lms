'use client'

/**
 * 6-1-ب (owner 1/12): registration in 3 screens — «who?» → «what and when?» → «confirm». One wizard for the website
 * visitor (/register), a signed-in family, and the branch desk (/dashboard/register). Rules: lib/register/rules.ts.
 */
import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { Check, ChevronDown, MapPin, Plus, Trash2, Users } from 'lucide-react'
import { DuplicateHint } from '@/components/students/DuplicateHint'
import { fetchApi } from '@/lib/api-client'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { commonGroup, dobFrom, type Card } from '@/lib/register/rules'
import { cityLabel } from '@/lib/places/egypt'
import { useRegisterTexts } from './useRegisterTexts'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { PATH_MIN_AGE } from '@/lib/tests/rules'

type Mode = 'PUBLIC' | 'FAMILY' | 'STAFF'
type Path = { token: string; titleEn: string; titleAr: string; emoji: string | null; courseSlug: string | null }
type Person = { key: string; firstName: string; lastName: string; age: number | null; registrationNumber: string | null; path?: Path | null }
type Kid = { person?: string; firstName: string; lastName: string; d: string; m: string; y: string; gender: '' | 'MALE' | 'FEMALE' }
type Suggest = { age: number | null; top: Card[]; all: Card[]; courses: { slug: string; title: { en: string; ar: string } }[]; branches: { id: string; name: string }[]; area?: { city: string | null; covered: boolean; branchIds: string[] } | null }
type Done = { newAccount: boolean; pay: string; holdHours: number | null; results: { child: number; ok: boolean; status?: string; error?: string }[] }

const inp = 'h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100'
const EMPTY_KID: Kid = { firstName: '', lastName: '', d: '', m: '', y: '', gender: '' }
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const money = (n: number | null) => (n == null ? '' : `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`)
const fmtDay = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' }) : '')
const to12 = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? L('AM', 'ص') : L('PM', 'م')}` }

export function RegisterWizard({ mode, slug }: { mode: Mode; slug?: string | null }) {
  const { locale } = useI18n()
  const { t } = useRegisterTexts()
  const [trackTest, setTrackTest] = useState<{ slug: string } | null>(null)
  useEffect(() => { fetchApi<{ slug: string } | null>('/api/public/tests/default?kind=TRACK').then(setTrackTest).catch(() => {}) }, [])
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const [step, setStep] = useState(1)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // screen 1
  const [parent, setParent] = useState({ firstName: '', lastName: '', phone: '', email: '', city: '' })
  const [kids, setKids] = useState<Kid[]>([{ ...EMPTY_KID }])
  const [family, setFamily] = useState<{ guardianId: string; name?: string; people: Person[] } | null>(null)
  const [looked, setLooked] = useState(false)
  // screen 2
  const [campusId, setCampusId] = useState('')
  const [sug, setSug] = useState<Suggest[]>([])
  const [pick, setPick] = useState<(Card | null)[]>([])
  const [more, setMore] = useState<number | null>(null)
  const [together, setTogether] = useState(true)
  // Registration د1: the family's city has no branch → online first; «show the branches anyway» / «tell me when you open»
  const [showAll, setShowAll] = useState(false)
  const [told, setTold] = useState(false)
  // د3 «discover your path» (8+): skipped per child («I know what I want»); a path course with no group open → all courses
  const [skipPath, setSkipPath] = useState<string[]>([])
  const [pathOff, setPathOff] = useState<boolean[]>([])
  const [resume, setResume] = useState(false)
  // screen 3
  const [pay, setPay] = useState<'BRANCH' | 'ACCOUNT'>('BRANCH')
  const [code, setCode] = useState('')
  const [agree, setAgree] = useState(false)
  const [done, setDone] = useState<Done | null>(null)
  const [hp, setHp] = useState('')

  // a signed-in family sees its children at once
  useEffect(() => {
    if (mode !== 'FAMILY') return
    fetchApi<{ guardianId: string; people: Person[] }>('/api/register/family').then((f) => {
      setFamily(f)
      // د3: back from «discover your path» (?kids=<keys>) → the same children, straight to «what and when?»
      const back = new URLSearchParams(window.location.search).get('kids')?.split(',').filter((k) => f.people.some((p) => p.key === k)) ?? []
      setKids(back.length ? back.map((k) => ({ ...EMPTY_KID, person: k })) : f.people.length ? [] : [{ ...EMPTY_KID }])
      if (back.length) setResume(true)
    }).catch(() => {})
  }, [mode])

  const lookUp = async () => {
    setErr(null)
    try {
      const f = await fetchApi<{ guardianId: string; name: string; people: Person[] } | null>(`/api/register/family?phone=${encodeURIComponent(parent.phone)}`)
      setFamily(f); setLooked(true)
      if (f) setKids([])
    } catch (e) { setErr(bi((e as Error).message)) }
  }

  const kidDob = (k: Kid) => dobFrom(Number(k.d), Number(k.m), Number(k.y))
  const kidOk = (k: Kid) => !!k.person || (k.firstName.trim().length >= 2 && !!kidDob(k) && !!k.gender)
  const parentOk = mode === 'FAMILY' || (mode === 'STAFF' && family) || (parent.firstName.trim().length >= 2 && parent.lastName.trim().length >= 2 && parent.phone.replace(/\D/g, '').length >= 10)
  const step1Ok = parentOk && kids.length > 0 && kids.every(kidOk) && (mode !== 'STAFF' || looked)

  // 6-8: the funnel — one id per visit; each step reached is told (the mobile too, so a stop can be followed up)
  const [sid] = useState(() => (typeof window === 'undefined' ? '' : `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`))
  const track = (n: number) => {
    if (!sid) return
    fetch('/api/public/register/progress', { method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true, body: JSON.stringify({ sid, step: n, phone: mode === 'FAMILY' ? null : parent.phone || null, name: mode === 'FAMILY' ? null : `${parent.firstName} ${parent.lastName}`.trim() || null, source: typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('src') : null, mode }) }).catch(() => {})
  }
  useEffect(() => { track(1) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const pathOf = (k: Kid) => (k.person ? family?.people.find((p) => p.key === k.person)?.path ?? null : null)
  const loadCards = async (cid = campusId, all = showAll) => {
    setBusy(true); setErr(null)
    try {
      const base = mode === 'PUBLIC' ? '/api/public/register/suggest' : '/api/register/suggest'
      const one = (k: Kid, kslug: string | null) => {
        const q = new URLSearchParams()
        if (k.person) q.set('person', k.person); else q.set('dob', kidDob(k)!)
        if (family?.guardianId && mode === 'STAFF') q.set('guardianId', family.guardianId)
        if (cid) q.set('campusId', cid)
        if (kslug) q.set('slug', kslug)
        if (all) q.set('all', '1')
        return fetchApi<Suggest>(`${base}?${q}`)
      }
      const off: boolean[] = []
      const res = await Promise.all(kids.map(async (k, i) => {
        // د3: the child's path result picks the course when the page did not (owner: the result is used as it is)
        const fromPath = !slug ? pathOf(k)?.courseSlug ?? null : null
        const r = await one(k, slug ?? fromPath)
        if (fromPath && !r.all.length) { off[i] = true; return one(k, null) }
        return r
      }))
      setPathOff(off)
      setSug(res)
      setPick(res.map((r) => r.top[0] ?? null))
      setStep(2)
      track(2)
    } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }

  useEffect(() => { if (resume && kids.length && kids.every((k) => k.person)) { setResume(false); loadCards() } }, [resume, kids]) // eslint-disable-line react-hooks/exhaustive-deps
  const pathHref = (person: string) => {
    if (!trackTest || typeof window === 'undefined') return '#'
    const here = new URLSearchParams(window.location.search)
    here.set('kids', kids.map((k) => k.person).filter(Boolean).join(','))
    return `/t/${trackTest.slug}?src=register&person=${encodeURIComponent(person)}&back=${encodeURIComponent(`${window.location.pathname}?${here}`)}`
  }

  const shared = useMemo(() => (sug.length > 1 ? commonGroup(sug.map((s) => s.all)) : null), [sug])
  useEffect(() => { if (shared && together) setPick((p) => p.map(() => shared)) }, [shared, together])

  const submit = async () => {
    setBusy(true); setErr(null)
    try {
      const body = {
        parent: mode === 'FAMILY' || (mode === 'STAFF' && family) ? undefined : { ...parent, email: parent.email || null, city: parent.city || null },
        children: kids.map((k) => (k.person ? { person: k.person } : { firstName: k.firstName.trim(), lastName: k.lastName.trim() || null, dob: kidDob(k), gender: k.gender })),
        choices: pick.map((c, i) => ({ child: i, slug: c!.slug, mode: c!.mode, groupId: c!.groupId, campusId: c!.campusId, plan: c!.plan ?? null })),
        pay, code: code.trim() || null, agree: true, website: hp, sid,
        source: typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('src') : null,
      }
      const url = mode === 'PUBLIC' ? '/api/public/register' : '/api/register'
      if (mode === 'STAFF' && family) Object.assign(body, { guardianId: family.guardianId })
      setDone(await fetchApi<Done>(url, { method: 'POST', body: JSON.stringify(body) }))
      setStep(4)
    } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }

  const kidName = (i: number) => {
    const k = kids[i]
    return k?.person ? family?.people.find((p) => p.key === k.person)?.firstName ?? '' : k?.firstName ?? ''
  }
  const total = pick.reduce((s, c) => s + (c?.price ?? 0), 0)

  return (
    <div className="mx-auto w-full max-w-xl space-y-4">
      {step < 4 && (
        <ol className="flex items-center gap-2 text-xs font-semibold" aria-label={L('Steps', 'الخطوات')}>
          {[L('Who?', 'مين؟'), L('What and when?', 'إيه وإمتى؟'), L('Confirm', 'تأكيد')].map((t, i) => (
            <li key={i} className={`flex flex-1 items-center gap-1.5 rounded-full px-3 py-2 ${step === i + 1 ? 'bg-indigo-600 text-white' : step > i + 1 ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400'}`}>
              <span className="grid h-5 w-5 place-items-center rounded-full bg-white/25">{step > i + 1 ? <Check className="h-3 w-3" /> : i + 1}</span>{t}
            </li>
          ))}
        </ol>
      )}
      {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}{mode === 'PUBLIC' && (err.includes('ادخل') || err.toLowerCase().includes('sign in')) ? <> — <Link href="/login?callbackUrl=%2Fregister" className="font-bold underline">{L('Sign in', 'ادخل')}</Link></> : null}</p>}

      {step === 1 && (
        <section className="space-y-4">
          {mode === 'STAFF' && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <label className="block space-y-1 text-sm font-semibold text-slate-700">{L('Family mobile', 'موبايل العيلة')}
                <div className="flex gap-2"><input className={inp} dir="ltr" inputMode="tel" value={parent.phone} onChange={(e) => { setParent({ ...parent, phone: e.target.value }); setLooked(false); setFamily(null) }} /><button type="button" onClick={lookUp} disabled={parent.phone.replace(/\D/g, '').length < 10} className="min-h-12 shrink-0 rounded-xl bg-slate-900 px-4 font-semibold text-white disabled:opacity-40">{L('Look up', 'دوّر')}</button></div>
              </label>
              {looked && <p className="text-sm text-slate-600">{family ? L(`Known family: ${family.name}`, `عيلة معروفة: ${family.name}`) : L('New family — write the parent below.', 'عيلة جديدة — اكتب بيانات ولي الأمر تحت.')}</p>}
            </div>
          )}
          {(mode === 'PUBLIC' || (mode === 'STAFF' && looked && !family)) && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">{L('Parent', 'ولي الأمر')}</h2>
              <div className="grid grid-cols-2 gap-2">
                <input aria-label={L('First name', 'الاسم الأول')} placeholder={L('First name', 'الاسم الأول')} className={inp} value={parent.firstName} onChange={(e) => setParent({ ...parent, firstName: e.target.value })} />
                <input aria-label={L('Family name', 'اسم العيلة')} placeholder={L('Family name', 'اسم العيلة')} className={inp} value={parent.lastName} onChange={(e) => setParent({ ...parent, lastName: e.target.value })} />
              </div>
              {mode === 'PUBLIC' && <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Mobile (WhatsApp)', 'الموبايل (واتساب)')}<input className={inp} dir="ltr" inputMode="tel" autoComplete="tel" value={parent.phone} onChange={(e) => setParent({ ...parent, phone: e.target.value })} /></label>}
              <input aria-label={L('E-mail (optional)', 'الإيميل (اختياري)')} placeholder={L('E-mail (optional)', 'الإيميل (اختياري)')} className={inp} dir="ltr" inputMode="email" value={parent.email} onChange={(e) => setParent({ ...parent, email: e.target.value })} />
              <input aria-hidden tabIndex={-1} autoComplete="off" className="hidden" value={hp} onChange={(e) => setHp(e.target.value)} name="website" />
            </div>
          )}
          {family && family.people.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">{L('Who are you registering?', 'هتسجّل مين؟')}</h2>
              {family.people.map((p) => {
                const on = kids.some((k) => k.person === p.key)
                return (
                  <button key={p.key} type="button" aria-pressed={on} onClick={() => setKids(on ? kids.filter((k) => k.person !== p.key) : [...kids, { ...EMPTY_KID, person: p.key }])} className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-start ${on ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200'}`}>
                    <span className={`grid h-6 w-6 place-items-center rounded-md border ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{on && <Check className="h-4 w-4" />}</span>
                    <span className="flex-1 font-semibold text-slate-800">{p.firstName} {p.lastName}</span>
                    {p.age != null && <span className="text-sm text-slate-500">{L(`${p.age} years`, arCount(p.age, AR_NOUN.year))}</span>}
                  </button>
                )
              })}
            </div>
          )}
          {(mode !== 'STAFF' || looked) && kids.map((k, i) => k.person ? null : (
            <div key={i} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex items-center justify-between"><h2 className="font-bold text-slate-900">{L('Child', 'الطفل')}{kids.filter((x) => !x.person).length > 1 ? ` ${i + 1}` : ''}</h2>
                {(kids.length > 1 || family) && <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setKids(kids.filter((_, j) => j !== i))} className="rounded-full p-2 text-slate-400 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>}</div>
              <input aria-label={L('Child first name', 'اسم الطفل')} placeholder={L('Child first name', 'اسم الطفل')} className={inp} value={k.firstName} onChange={(e) => setKids(kids.map((x, j) => (j === i ? { ...x, firstName: e.target.value } : x)))} />
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">{L('Date of birth', 'تاريخ الميلاد')}</p>
                <div className="grid grid-cols-[1fr_1.4fr_1.2fr] gap-2" dir="ltr">
                  <select aria-label={L('Day', 'اليوم')} className={inp} value={k.d} onChange={(e) => setKids(kids.map((x, j) => (j === i ? { ...x, d: e.target.value } : x)))}><option value="">{L('Day', 'يوم')}</option>{Array.from({ length: 31 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</select>
                  <select aria-label={L('Month', 'الشهر')} className={inp} value={k.m} onChange={(e) => setKids(kids.map((x, j) => (j === i ? { ...x, m: e.target.value } : x)))}><option value="">{L('Month', 'شهر')}</option>{MONTHS_EN.map((mo, n) => <option key={n} value={n + 1}>{L(mo, MONTHS_AR[n])}</option>)}</select>
                  <select aria-label={L('Year', 'السنة')} className={inp} value={k.y} onChange={(e) => setKids(kids.map((x, j) => (j === i ? { ...x, y: e.target.value } : x)))}><option value="">{L('Year', 'سنة')}</option>{Array.from({ length: 60 }, (_, n) => new Date().getFullYear() - 3 - n).map((y) => <option key={y} value={y}>{y}</option>)}</select>
                </div>
                {k.d && k.m && k.y && !kidDob(k) && <p className="mt-1 text-xs text-rose-600">{L('This day does not exist', 'اليوم ده مش موجود')}</p>}
              </div>
              {mode === 'STAFF' && <DuplicateHint firstName={k.firstName} lastName={family ? family.name.split(' ').slice(1).join(' ') : parent.lastName} dateOfBirth={kidDob(k) ? String(kidDob(k)) : null} phones={[parent.phone]} />}
              <div className="grid grid-cols-2 gap-2">
                {(['MALE', 'FEMALE'] as const).map((gd) => <button key={gd} type="button" aria-pressed={k.gender === gd} onClick={() => setKids(kids.map((x, j) => (j === i ? { ...x, gender: gd } : x)))} className={`min-h-12 rounded-xl border font-semibold ${k.gender === gd ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-700'}`}>{gd === 'MALE' ? L('Boy', 'ولد') : L('Girl', 'بنت')}</button>)}
              </div>
            </div>
          ))}
          {(mode !== 'STAFF' || looked) && kids.length < 4 && (
            <button type="button" onClick={() => setKids([...kids, { ...EMPTY_KID }])} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-4 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{family?.people.length ? L('A new child', 'طفل جديد') : L('Another child', 'طفل كمان')}</button>
          )}
          <button type="button" disabled={!step1Ok || busy} onClick={() => loadCards()} className="min-h-12 w-full rounded-xl bg-indigo-600 text-base font-bold text-white disabled:opacity-40">{busy ? L('Finding the best groups…', 'بندوّر على أنسب جروبات…') : L('Next: choose the course', 'التالي: اختار الكورس')}</button>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-4">
          {sug[0]?.area && !sug[0].area.covered && !showAll && (
            <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
              <p className="font-bold">{L(`We have no branch in ${cityLabel(sug[0].area.city, false)} yet`, `لسه مفيش فرع لينا في ${cityLabel(sug[0].area.city, true)}`)}</p>
              <p>{L('These are the ways that work for you from home (online / recorded).', 'دي الطرق اللي تنفعك من البيت (أونلاين / مسجّل).')}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={told} onClick={async () => { try { await fetchApi('/api/register/notify-city', { method: 'POST' }); setTold(true) } catch (e) { setErr(bi((e as Error).message)) } }} className="min-h-11 rounded-xl bg-sky-700 px-4 font-semibold text-white disabled:opacity-60">{told ? L('Done — we will tell you ✓', 'تمام — هنبلّغك ✓') : L('Tell me when you open here', 'بلّغني لما تفتحوا عندنا')}</button>
                <button type="button" onClick={() => { setShowAll(true); loadCards(campusId, true) }} className="min-h-11 rounded-xl border border-sky-300 px-4 font-semibold text-sky-800">{L('Show your branches anyway', 'اعرض فروعكم برضه')}</button>
              </div>
            </div>
          )}
          {sug[0]?.branches.length > 0 && (
            <label className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm font-medium text-slate-700"><MapPin className="h-4 w-4 shrink-0 text-slate-400" />{L('Nearest branch', 'أقرب فرع')}
              <select className="h-10 flex-1 rounded-lg border border-slate-200 bg-white px-2" value={campusId} onChange={(e) => { setCampusId(e.target.value); loadCards(e.target.value) }}><option value="">{L('Any', 'أي فرع')}</option>{sug[0].branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
            </label>
          )}
          {shared && (
            <button type="button" aria-pressed={together} onClick={() => { setTogether(!together); if (together) setPick(sug.map((s) => s.top[0] ?? null)) }} className={`flex w-full items-center gap-3 rounded-2xl border p-3 text-start ${together ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
              <Users className="h-5 w-5 shrink-0 text-emerald-700" />
              <span className="flex-1 text-sm"><b>{L('Together in one group', 'مع بعض في جروب واحد')}</b><br /><span className="text-slate-600">{shared.groupName} · {shared.campusName}</span></span>
              <span className={`grid h-6 w-6 place-items-center rounded-md border ${together ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-300'}`}>{together && <Check className="h-4 w-4" />}</span>
            </button>
          )}
          {trackTest && (mode === 'PUBLIC' || (mode === 'FAMILY' && kids.some((k) => !k.person))) && <Link href={`/t/${trackTest.slug}?src=register`} className="flex min-h-12 items-center gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 text-sm font-semibold text-indigo-800">🧭 {L('Not sure which course? Take the short test', 'مش عارف تختار؟ اعمل الاختبار القصير')}</Link>}
          {sug.map((s, i) => (
            <div key={i} className="space-y-2">
              <h2 className="font-bold text-slate-900">{kidName(i)}{s.age != null ? <span className="font-normal text-slate-500"> · {L(`${s.age} years`, arCount(s.age, AR_NOUN.year))}</span> : null}</h2>
              {mode === 'FAMILY' && trackTest && kids[i]?.person && s.age != null && s.age >= PATH_MIN_AGE && (() => {
                const pth = pathOf(kids[i]); const person = kids[i].person!
                if (pth) return (
                  <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
                    <span className="flex-1">🧭 {L(`${kidName(i)}'s path: `, `مسار ${kidName(i)}: `)}<b>{L(pth.titleEn || pth.titleAr, pth.titleAr || pth.titleEn)} {pth.emoji ?? ''}</b>{pathOff[i] ? <span className="block text-xs text-violet-700">{L('No group of this course is open now — all the choices are below.', 'مفيش جروب للكورس ده مفتوح دلوقتي — كل الاختيارات تحت.')}</span> : null}</span>
                    <Link href={pathHref(person)} className="text-xs font-semibold text-violet-700 underline">{L('Take it again', 'اعمله تاني')}</Link>
                  </div>
                )
                if (skipPath.includes(person)) return null
                return (
                  <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-3">
                    <p className="text-sm text-indigo-900"><b>{L(`Not sure what suits ${kidName(i)}?`, `مش متأكد إيه اللي يناسب ${kidName(i)}؟`)}</b> {L('A few fun questions with Nova — the result chooses the course.', 'كام سؤال لطيف مع نوفا — والنتيجة بتختار الكورس.')}</p>
                    <div className="flex flex-wrap gap-2">
                      <Link href={pathHref(person)} className="inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white">🧭 {L(`Discover ${kidName(i)}'s path`, `اكتشف مسار ${kidName(i)}`)}</Link>
                      <button type="button" onClick={() => setSkipPath([...skipPath, person])} className="min-h-11 rounded-xl border border-indigo-200 bg-white px-4 text-sm font-semibold text-indigo-800">{L('I know what I want', 'أنا عارف عايز إيه')}</button>
                    </div>
                  </div>
                )
              })()}
              {!s.all.length ? (
                <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{L('No course is open for this age right now. Send the request and we will call you.', 'مفيش كورس مفتوح للسن ده دلوقتي. كلّمنا وهنرتّب لك.')}</p>
              ) : (
                <>
                  {(more === i ? s.all : s.top).map((c) => <CardView key={c.key} c={c} on={pick[i]?.key === c.key} onPick={() => { setPick(pick.map((p, j) => (j === i ? c : p))); if (together && sug.length > 1) setTogether(false) }} />)}
                  {s.all.length > s.top.length && <button type="button" onClick={() => setMore(more === i ? null : i)} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-indigo-700"><ChevronDown className={`h-4 w-4 transition ${more === i ? 'rotate-180' : ''}`} />{more === i ? L('Fewer choices', 'اختيارات أقل') : L(`Other choices (${s.all.length - s.top.length})`, `اختيارات تانية (${s.all.length - s.top.length})`)}</button>}
                </>
              )}
            </div>
          ))}
          <div className="flex gap-2">
            <button type="button" onClick={() => setStep(1)} className="min-h-12 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
            <button type="button" disabled={pick.some((p) => !p)} onClick={() => { setStep(3); track(3) }} className="min-h-12 flex-1 rounded-xl bg-indigo-600 text-base font-bold text-white disabled:opacity-40">{L('Next: confirm', 'التالي: التأكيد')}</button>
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="space-y-4">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            {pick.map((c, i) => c && (
              <div key={i} className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 last:border-0 last:pb-0">
                <div className="min-w-0 text-sm"><p className="font-bold text-slate-900">{kidName(i)} — {L(c.title.en, c.title.ar)}</p><p className="text-slate-600">{modeText(c)}{c.waiting ? ` · ${L('waiting list', 'قائمة انتظار')}` : ''}</p></div>
                <span className="shrink-0 text-sm font-semibold text-slate-800">{money(c.price)}</span>
              </div>
            ))}
            {pick.length > 1 && <p className="flex justify-between border-t border-slate-200 pt-2 font-bold"><span>{L('Total', 'الإجمالي')}</span><span>{money(total)}</span></p>}
            <p className="text-xs text-slate-500">{L('Discounts (brothers and sisters, codes) are taken off the invoice.', 'الخصومات (الإخوات والأكواد) بتتخصم في الفاتورة.')}</p>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-bold text-slate-700">{L('How will you pay?', 'هتدفع إزاي؟')}</p>
            <PayOption on={pay === 'BRANCH'} onClick={() => setPay('BRANCH')} title={t('payTitle')} text={t('payText')} />
            {mode === 'FAMILY' && <PayOption on={pay === 'ACCOUNT'} onClick={() => setPay('ACCOUNT')} title={L('From my account', 'من حسابي')} text={L('Wallet balance pays it at once; otherwise pay from the invoice.', 'رصيد المحفظة بيدفع على طول، وإلا ادفع من الفاتورة.')} />}
          </div>
          <input aria-label={L('Enrolment code (optional)', 'كود التسجيل (اختياري)')} placeholder={L('Enrolment code (optional)', 'كود التسجيل (اختياري)')} className={inp} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} />
          <label className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-indigo-600" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span>{L('I agree to the ', 'موافق على ')}<Link href="/policies" target="_blank" className="font-semibold text-indigo-700 underline">{L('TechNova policies', 'سياسات TechNova')}</Link>{L(' (payment, refund, attendance).', ' (الدفع والاسترداد والحضور).')}</span>
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => setStep(2)} className="min-h-12 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
            <button type="button" disabled={!agree || busy} onClick={submit} className="min-h-12 flex-1 rounded-xl bg-emerald-600 text-base font-bold text-white disabled:opacity-40">{busy ? L('Registering…', 'بنسجّل…') : L('Register', 'سجّل')}</button>
          </div>
        </section>
      )}

      {step === 4 && done && (
        <section className="space-y-4 rounded-3xl border border-emerald-200 bg-emerald-50 p-5 text-center motion-safe:animate-in motion-safe:zoom-in-95">
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-600 text-white"><Check className="h-8 w-8" /></div>
          <h2 className="text-xl font-bold text-emerald-900">{L('Registered!', 'اتسجّل!')}</h2>
          <ul className="space-y-1 text-sm text-emerald-900">
            {done.results.map((r, i) => <li key={i}>{kidName(r.child)}: {r.ok ? (r.status === 'REVIEW' || r.status === 'PLACEMENT' ? L('waiting for TechNova to confirm', 'مستني تأكيد TechNova') : L('seat held', 'المكان محجوز')) : <span className="text-rose-700">{bi(r.error ?? '')}</span>}</li>)}
          </ul>
          {done.pay === 'BRANCH' && <p className="text-sm text-emerald-900">{t('donePay')}</p>}
          {mode === 'PUBLIC' && <p className="rounded-xl bg-white p-3 text-sm text-slate-700">{t('doneContact')}</p>}
          {mode === 'FAMILY' && <Link href="/dashboard/my-children" className="inline-flex min-h-12 items-center rounded-xl bg-emerald-600 px-5 font-bold text-white">{L('My children', 'أولادي')}</Link>}
          {mode === 'STAFF' && <div className="flex flex-wrap justify-center gap-2"><Link href="/dashboard/family-accounts?tab=bookings" className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-4 font-bold text-white">{L('Bookings', 'الحجوزات')}</Link><button type="button" onClick={() => window.location.reload()} className="min-h-11 rounded-xl border border-emerald-300 bg-white px-4 font-semibold text-emerald-800">{L('Register another family', 'سجّل عيلة تانية')}</button></div>}
        </section>
      )}
    </div>
  )
}

function modeText(c: Card) {
  if (c.mode === 'RECORDED') return `🎬 ${L('Recorded', 'مسجّل')}${c.days ? ` · ${L(`${c.days} days`, `${c.days} يوم`)}` : ''}`
  const days = c.slots.map((s) => `${dayName(s.dayOfWeek)} ${to12(s.time)}`).join(' · ')
  return `${c.mode === 'ONLINE' ? `💻 ${L('Live online', 'أونلاين لايف')}` : `🏫 ${c.campusName}${c.partnerPlace ? ` (${L('partner place', 'مكان شريك')})` : ''}`}${c.groupName ? ` · ${c.groupName}` : ''}${days ? ` · ${days}` : ''}`
}

function CardView({ c, on, onPick }: { c: Card; on: boolean; onPick: () => void }) {
  const few = c.free != null && c.free > 0 && c.free <= 3
  return (
    <button type="button" aria-pressed={on} onClick={onPick} className={`w-full space-y-1.5 rounded-2xl border-2 bg-white p-4 text-start transition active:scale-[0.99] ${on ? 'border-indigo-600 shadow-md' : 'border-slate-200'}`}>
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1 font-bold text-slate-900">{L(c.title.en, c.title.ar)}<span className="block text-xs font-normal text-slate-500">{c.course} · {c.levelName}</span></span>
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300'}`}>{on && <Check className="h-4 w-4" />}</span>
      </div>
      <p className="text-sm text-slate-700">{modeText(c)}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {!c.nextSession && !c.waiting && c.mode !== 'RECORDED' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{L('Start date: we will call you', 'ميعاد البداية: هنكلّمك')}</span>}
        {c.nextSession && !c.waiting && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-700">{L('Starts', 'يبدأ')} {fmtDay(c.nextSession)}</span>}
        {c.waiting ? <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{L('Full — waiting list', 'كامل — قائمة انتظار')}</span>
          : few ? <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">{L(`${c.free} seats left`, `فاضل ${c.free} أماكن`)}</span> : null}
        {c.price != null && <span className="ms-auto text-sm font-bold text-slate-900">{money(c.price)}<span className="text-xs font-normal text-slate-500">{c.mode === 'RECORDED' ? '' : c.perMonth ? L(' / month', ' / شهر') : L(' / level', ' / مستوى')}</span></span>}
      </div>
    </button>
  )
}

function PayOption({ on, onClick, title, text }: { on: boolean; onClick: () => void; title: string; text: string }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className={`flex w-full items-center gap-3 rounded-2xl border-2 bg-white p-3 text-start ${on ? 'border-indigo-600' : 'border-slate-200'}`}>
      <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${on ? 'border-indigo-600' : 'border-slate-300'}`}>{on && <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />}</span>
      <span className="text-sm"><b className="text-slate-900">{title}</b><br /><span className="text-slate-600">{text}</span></span>
    </button>
  )
}
