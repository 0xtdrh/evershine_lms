'use client'

/**
 * Six phases 1-A: the family account inside "My children" — the people of the family (children not registered yet +
 * registered students), "add a child", then the booking journey of each one (owner 13/12): test → courses → course page → book
 * (components/portal/booking/*), the bookings and the e-mail confirmation. APIs /api/guardian-portal/family*.
 */

import { HealthField } from '@/components/portal/HealthNote'
import { ask } from '@/components/ui/confirm-dialog'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BirthDateSelect } from '@/components/ui/birth-date-select'
import { Plus, Sparkles, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { BookCourseDialog } from './BookCourseDialog'
import { PathCard } from './booking/PathCard'
import { CourseCards } from './booking/CourseCards'
import { CoursePage } from './booking/CoursePage'
import { MyBookings } from './booking/MyBookings'
import type { CourseCard, Person } from './booking/types'
import { ChildLogin } from './ChildLogin'
import { ParentLinkCard } from './ParentLinkCard'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

type Family = { account: { firstName: string; lastName?: string | null; email: string | null; emailVerified: boolean; selfAccount: boolean }; people: Person[]; settings: { unsuitable: string; emailCheck: boolean } }

const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm'

export function FamilyAccountCard() {
  useI18n()
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['family'], queryFn: () => fetchApi<Family>('/api/guardian-portal/family'), retry: false })
  const [sel, setSel] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [welcome, setWelcome] = useState(false)
  const [m, setM] = useState({ firstName: '', lastName: '', dob: '', gender: '', school: '', health: '' })
  const [busy, setBusy] = useState(false)
  /** the course page that is open / the children whose parent said «I know the course» */
  const [open, setOpen] = useState<string | null>(null)
  const [skipped, setSkipped] = useState<string[]>([])
  const [booking, setBooking] = useState<{ person: string; slug: string; link?: string | null } | null>(null)
  const [wantGroup, setWantGroup] = useState<string | null>(null)
  const [wantSlug, setWantSlug] = useState<string | null>(null)
  // S2145 (22/12): ?add=1 opens «add a child» at once; ?back=/dashboard/daily… returns there after adding (the brain gym's free week)
  const [backTo, setBackTo] = useState<string | null>(null)

  useEffect(() => {
    try {
      const sp = new URLSearchParams(location.search)
      setWelcome(sp.get('welcome') === '1')
      setWantSlug(sp.get('book'))
      setWantGroup(sp.get('group'))
      // «أولادي» (9/12, S616): «احجزله» on a child with no group opens the family on that child
      if (sp.get('person')) setSel(sp.get('person'))
      if (sp.get('add') === '1') setAdding(true)
      const b = sp.get('back')
      if (b && /^\/dashboard\/daily(\/|$|\?)/.test(b)) setBackTo(b)
    } catch { /* ignore */ }
  }, [])
  // S2146 (23/12): a new child usually carries the parent's family name — filled in once the form opens (still editable)
  const parentLast = data && !data.account.selfAccount ? (data.account.lastName ?? '').trim() : ''
  useEffect(() => { if (adding && parentLast) setM((x) => (x.lastName ? x : { ...x, lastName: parentLast })) }, [adding, parentLast])
  // S2147: say what is still missing instead of a grey button with no reason
  const missing = [!m.firstName.trim() && L('first name', 'الاسم الأول'), !m.lastName.trim() && L('family name', 'اسم العيلة'), !m.dob && L('date of birth', 'تاريخ الميلاد'), !m.gender && L('boy / girl', 'ولد / بنت')].filter(Boolean) as string[]
  const people = data?.people ?? []
  // C03 (11/12): after the first booking a child turns from m:<member> into s:<student> — stay on the same child (it jumped to the first one)
  const current = people.find((p) => p.key === sel) ?? (sel?.startsWith('m:') ? people.find((p) => p.memberId === sel.slice(2)) : undefined) ?? people[0] ?? null
  const courses = useQuery({ queryKey: ['family-courses', current?.key], queryFn: () => fetchApi<{ courses: CourseCard[]; unsuitable: string }>(`/api/guardian-portal/family/courses?person=${encodeURIComponent(current!.key)}`), enabled: !!current })
  // a course page sent the family here (?book=<course>): open the booking for the only child, or once one is chosen
  useEffect(() => {
    if (wantSlug && current && (people.length === 1 || sel)) { setBooking({ person: current.key, slug: wantSlug, link: wantGroup }); setWantSlug(null) }
  }, [wantSlug, wantGroup, current, people.length, sel])

  const list = courses.data?.courses ?? []
  // 13/12 (owner): the test comes BEFORE choosing; a child who already learns, a finished test or «I know the course» shows the courses
  const testFirst = !!current?.test && !current.path?.track && !skipped.includes(current.key) && !list.some((c) => c.fit === 'ENROLLED')

  if (error || isLoading || !data) return null // old accounts without a family record simply do not see the card

  const save = async () => {
    setBusy(true)
    try {
      const row = await fetchApi<{ id: string }>('/api/guardian-portal/family/members', { method: 'POST', body: JSON.stringify({ ...m, gender: m.gender || undefined, school: m.school || null, health: m.health || null }) })
      notify.success(L('Added', 'اتضاف'))
      setAdding(false); setM({ firstName: '', lastName: data.account.selfAccount ? '' : m.lastName, dob: '', gender: '', school: '', health: '' })
      await qc.invalidateQueries({ queryKey: ['family'] })
      setSel(`m:${row.id}`)
      if (backTo) location.assign(backTo)
    } catch (e) {
      notify.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (p: Person) => {
    if (!p.memberId || !(await ask(L(`Remove ${p.firstName}?`, `تشيل ${p.firstName}؟`)))) return
    try {
      await fetchApi(`/api/guardian-portal/family/members/${p.memberId}`, { method: 'DELETE' })
      setSel(null)
      void qc.invalidateQueries({ queryKey: ['family'] })
    } catch (e) { notify.error((e as Error).message) }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      {welcome ? (
        <div className="flex items-start gap-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          <Sparkles className="mt-0.5 h-5 w-5 flex-none" aria-hidden />
          <p>{data.account.selfAccount
            ? L(`Welcome ${data.account.firstName}! Your account is ready. See the courses that suit you and book.`, `أهلاً ${data.account.firstName}! حسابك جاهز. شوف الكورسات المناسبة ليك واحجز.`)
            : L(`Welcome ${data.account.firstName}! Your account is ready. Add your children, then see the courses that suit each one.`, `أهلاً ${data.account.firstName}! حسابك جاهز. ضيف ولادك وشوف الكورسات المناسبة لكل واحد.`)}</p>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-slate-900">{L('My family', 'عيلتي')}</h2>
        <button type="button" onClick={() => setAdding((x) => !x)} className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-sm font-semibold text-white">
          <Plus className="h-4 w-4" aria-hidden /> {data.account.selfAccount ? (people.some((x) => x.isSelf) ? L('Add a brother / sister', 'ضيف أخ / أخت') : L('Add myself', 'ضيف نفسي')) : L('Add a child', 'ضيف ابن / بنت')}
        </button>
      </div>

      {adding ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">{L('First name', 'الاسم الأول')}<input className={input} value={m.firstName} onChange={(e) => setM({ ...m, firstName: e.target.value })} /></label>
            <label className="text-sm">{L('Family name', 'اسم العيلة')}<input className={input} value={m.lastName} onChange={(e) => setM({ ...m, lastName: e.target.value })} /></label>
            <div className="text-sm">{L('Date of birth', 'تاريخ الميلاد')}<BirthDateSelect value={m.dob} onChange={(v) => setM({ ...m, dob: v })} className={input} /></div>
            <label className="text-sm">{L('Boy / girl', 'ولد / بنت')}<select className={input} value={m.gender} onChange={(e) => setM({ ...m, gender: e.target.value })}><option value="">—</option><option value="MALE">{L('Boy', 'ولد')}</option><option value="FEMALE">{L('Girl', 'بنت')}</option></select></label>
            <label className="text-sm sm:col-span-2">{L('School (optional)', 'المدرسة (اختياري)')}<input className={input} value={m.school} onChange={(e) => setM({ ...m, school: e.target.value })} /></label>
            <div className="sm:col-span-2"><HealthField value={m.health} onChange={(v) => setM({ ...m, health: v })} className={input} /></div>
          </div>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={busy || missing.length > 0} onClick={() => void save()} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? L('Saving…', 'بيتحفظ…') : L('Save', 'احفظ')}</button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-xl border border-slate-300 px-4 py-2 text-sm">{L('Cancel', 'إلغاء')}</button>
          </div>
          {missing.length > 0 && !busy ? <p className="mt-2 text-xs text-amber-700">{L('Missing: ', 'ناقص: ')}{missing.join(L(', ', '، '))}</p> : null}
        </div>
      ) : null}

      {/* C14 (11/12): asked right above the names (it sat 2 screens down, under the courses) */}
      {wantSlug && people.length > 1 && !sel ? <p role="status" className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm font-semibold text-blue-900">{L('Who are you booking for? Tap a name.', 'بتحجز لمين؟ دوس على الاسم.')}</p> : null}
      {people.length ? (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label={L('Family', 'العيلة')}>
          {people.map((p) => (
            <span key={p.key} className={`inline-flex items-center gap-1 rounded-full border-2 ${current?.key === p.key ? 'border-blue-600 bg-blue-50' : 'border-slate-200'}`}>
              <button type="button" role="tab" aria-selected={current?.key === p.key} onClick={() => setSel(p.key)} className="px-3 py-1.5 text-sm font-medium text-slate-900">
                {p.firstName}{p.age != null ? <span className="text-slate-500"> · {L(`${p.age} y`, arCount(p.age, AR_NOUN.year))}</span> : null}
                {p.registrationNumber ? <span className="ms-1 text-xs text-emerald-700">✓</span> : null}
              </button>
              {p.memberId && !p.studentId && !p.isSelf ? <button type="button" onClick={() => void remove(p)} aria-label={L(`Remove ${p.firstName}`, `شيل ${p.firstName}`)} className="pe-2 text-slate-400 hover:text-red-600"><X className="h-4 w-4" /></button> : null}
            </span>
          ))}
        </div>
      ) : !adding ? <p className="text-sm text-slate-600">{data?.account.selfAccount ? L('Start with “Add myself”.', 'ابدأ بـ «ضيف نفسي».') : L('No one added yet. Start with “Add a child”.', 'لسه مفيش حد. ابدأ بـ «ضيف ابن / بنت».')}</p> : null}

      {data?.account.selfAccount ? <ParentLinkCard studentName={data.account.firstName} /> : null}
      {current ? (
        <div className="space-y-4">
          {courses.isLoading ? <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p> : <>
            <PathCard person={current} courses={list} onOpen={setOpen} onSkip={() => setSkipped((x) => [...x, current.key])} />
            {testFirst ? null : !list.length ? (
              <p className="text-sm text-slate-600">{L('No courses are open on the website yet.', 'مفيش كورسات متاحة لسه.')}</p>
            ) : <>
              <h3 className="text-lg font-bold text-slate-900">{L(`Courses for ${current.firstName}`, `كورسات ${current.firstName}`)}</h3>
              <CourseCards courses={list} best={current.path?.track?.courseSlug ?? null} name={current.firstName} onOpen={setOpen} />
            </>}
          </>}
        </div>
      ) : null}

      <MyBookings />

      {current?.username && !data?.account.selfAccount ? <ChildLogin person={current.key} firstName={current.firstName} username={current.username} /> : null}

      {open && current ? <CoursePage person={current} slug={open} onClose={() => setOpen(null)} onBook={() => { setBooking({ person: current.key, slug: open }); setOpen(null) }} /> : null}
      {booking ? <BookCourseDialog person={booking.person} slug={booking.slug} link={booking.link} onClose={() => { setBooking(null); void qc.invalidateQueries({ queryKey: ['family-bookings'] }) }} /> : null}
      {wantSlug && !people.length ? <p className="rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{L('Add your child first, then the booking opens.', 'ضيف ابنك الأول وبعدها الحجز هيفتح.')}</p> : null}

      {data.settings.emailCheck && !data.account.emailVerified ? <EmailConfirm email={data.account.email} /> : null}
    </section>
  )
}

function EmailConfirm({ email }: { email: string | null }) {
  const qc = useQueryClient()
  const [mail, setMail] = useState(email ?? '')
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const send = async () => {
    try { await fetchApi('/api/guardian-portal/family/email', { method: 'POST', body: JSON.stringify({ action: 'send', email: mail }) }); setSent(true) } catch (e) { notify.error((e as Error).message) }
  }
  const check = async () => {
    try { await fetchApi('/api/guardian-portal/family/email', { method: 'POST', body: JSON.stringify({ action: 'check', code }) }); notify.success(L('E-mail confirmed', 'الإيميل اتأكد')); void qc.invalidateQueries({ queryKey: ['family'] }) } catch (e) { notify.error((e as Error).message) }
  }
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="font-semibold text-amber-900">{L('Confirm your e-mail', 'أكد الإيميل بتاعك')}</p>
      {!sent ? (
        <div className="mt-2 flex flex-wrap gap-2"><input dir="ltr" type="email" className={`${input} max-w-xs`} value={mail} onChange={(e) => setMail(e.target.value)} /><button type="button" onClick={() => void send()} className="rounded-xl bg-amber-600 px-3 py-2 font-semibold text-white">{L('Send a code', 'ابعت كود')}</button></div>
      ) : (
        <div className="mt-2 flex flex-wrap gap-2"><input dir="ltr" inputMode="numeric" maxLength={6} className={`${input} max-w-[10rem]`} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456" /><button type="button" onClick={() => void check()} className="rounded-xl bg-amber-600 px-3 py-2 font-semibold text-white">{L('Confirm', 'أكّد')}</button></div>
      )}
    </div>
  )
}
