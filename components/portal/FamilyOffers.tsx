'use client'

/**
 * 6-7 on the parent home: «How was the first session?» (first-session guarantee, 3 answers) and «A gift for <child>»
 * (the gift course for children not learning yet; progress, the reward code, the placement test link).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Countdown } from '@/components/spotlight/SpotlightView'

type Q = { studentId: string; firstName: string; groupName: string; sessionDate: string; until: string }
type Gift = { levelId: string; title: string; lessons: number | null; seatsLeft: number | null; endsAt: string | null; opened: boolean; progress: number; rewardCode: string | null; testSlug: string | null; rewardPercent: number | null }

export function GuaranteeCard() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['guarantee-q'], queryFn: () => fetchApi<{ refundTo: string; items: Q[] }>('/api/guardian-portal/guarantee'), staleTime: 60_000, retry: false })
  const [open, setOpen] = useState<{ q: Q; answer: 'CHANGE' | 'UNHAPPY' } | null>(null)
  const [wish, setWish] = useState('TIME')
  const [note, setNote] = useState('')
  const [to, setTo] = useState<'WALLET' | 'CASH'>('WALLET')
  const send = useMutation({
    mutationFn: (b: object) => fetchApi('/api/guardian-portal/guarantee', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: () => { setOpen(null); qc.invalidateQueries({ queryKey: ['guarantee-q'] }); notify.success(L('Thank you — we got it', 'شكراً — وصلتنا')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.items.length) return null
  return (
    <section className="space-y-2">
      {data.items.map((q) => (
        <div key={q.studentId} className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="font-bold text-indigo-950">{L(`How was ${q.firstName}'s first session?`, `أول حصة لـ ${q.firstName} كانت إزاي؟`)}</p>
          <p className="text-xs text-indigo-900/80">{q.groupName} · {L('First-session guarantee', 'ضمان أول حصة')}</p>
          {open?.q.studentId === q.studentId ? (
            <div className="space-y-2">
              {open.answer === 'CHANGE' && (
                <div className="grid grid-cols-2 gap-2">
                  {([['TIME', L('The time', 'المعاد')], ['GROUP', L('The group', 'الجروب')], ['LEVEL', L('The level', 'المستوى')], ['OTHER', L('Something else', 'حاجة تانية')]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={wish === k} onClick={() => setWish(k)} className={`min-h-11 rounded-xl border text-sm font-semibold ${wish === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{t}</button>)}
                </div>
              )}
              {open.answer === 'UNHAPPY' && data.refundTo === 'CHOICE' && (
                <div className="grid grid-cols-2 gap-2">
                  {([['WALLET', L('Money to the wallet', 'الفلوس في المحفظة')], ['CASH', L('Cash back', 'كاش')]] as const).map(([k, t]) => <button key={k} type="button" aria-pressed={to === k} onClick={() => setTo(k)} className={`min-h-11 rounded-xl border text-sm font-semibold ${to === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{t}</button>)}
                </div>
              )}
              <textarea aria-label={L('Tell us more (optional)', 'قولنا أكتر (اختياري)')} placeholder={L('Tell us more (optional)', 'قولنا أكتر (اختياري)')} className="min-h-16 w-full rounded-xl border border-slate-200 p-3 text-sm" value={note} onChange={(e) => setNote(e.target.value)} />
              <div className="flex gap-2">
                <button type="button" onClick={() => setOpen(null)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
                <button type="button" disabled={send.isPending} onClick={() => send.mutate({ studentId: q.studentId, answer: open.answer, wish: open.answer === 'CHANGE' ? wish : null, note: note || null, refundTo: open.answer === 'UNHAPPY' ? to : null })} className="min-h-11 flex-1 rounded-xl bg-indigo-600 text-sm font-bold text-white">{L('Send', 'ابعت')}</button>
              </div>
            </div>
          ) : (
            <div className="grid gap-2">
              <button type="button" disabled={send.isPending} onClick={() => send.mutate({ studentId: q.studentId, answer: 'HAPPY' })} className="min-h-12 rounded-xl bg-emerald-600 font-semibold text-white">😊 {L('Happy — we continue', 'مبسوطين وهنكمّل')}</button>
              <button type="button" onClick={() => { setOpen({ q, answer: 'CHANGE' }); setNote('') }} className="min-h-12 rounded-xl border border-amber-300 bg-white font-semibold text-amber-900">🙂 {L('Happy, but we need a change', 'مبسوطين بس محتاجين تغيير')}</button>
              <button type="button" onClick={() => { setOpen({ q, answer: 'UNHAPPY' }); setNote('') }} className="min-h-12 rounded-xl border border-slate-200 bg-white font-semibold text-slate-700">😕 {L('Not happy — money back', 'مش مبسوطين — رجّعوا الفلوس')}</button>
            </div>
          )}
        </div>
      ))}
    </section>
  )
}

export function GiftCards() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['family-gifts'], queryFn: () => fetchApi<{ person: string; firstName: string; age: number | null; studentId: string | null; items: Gift[] }[]>('/api/guardian-portal/gifts'), staleTime: 60_000, retry: false })
  const open = useMutation({
    mutationFn: (v: { person: string; levelId: string }) => fetchApi('/api/guardian-portal/gifts', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['family-gifts'] }); notify.success(L('Opened! Find it in the lessons', 'اتفتح! هتلاقيه في الدروس')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  return (
    <section className="space-y-2">
      {data.flatMap((p) => p.items.map((g) => (
        <div key={`${p.person}:${g.levelId}`} className="space-y-2 rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-pink-50 p-4">
          <p className="font-bold text-amber-950">🎁 {L(`A gift for ${p.firstName}`, `هدية لـ ${p.firstName}`)}</p>
          <p className="text-sm text-slate-700">{g.title}{g.lessons ? L(` · ${g.lessons} lessons`, ` · ${arCount(g.lessons, AR_NOUN.lesson)}`) : ''}</p>
          {!g.opened && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {g.seatsLeft != null && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">{L(`${g.seatsLeft} seats left`, `فاضل ${arCount(g.seatsLeft, AR_NOUN.place)}`)}</span>}
              {g.endsAt && <Countdown to={g.endsAt} />}
            </div>
          )}
          {g.opened ? (
            <>
              <div className="h-2 overflow-hidden rounded-full bg-white"><div className="h-full rounded-full bg-amber-500" style={{ width: `${g.progress}%` }} /></div>
              <p className="text-xs text-slate-600">{L(`${g.progress}% done`, `خلّص ${g.progress}%`)}</p>
              {g.rewardCode && <p className="rounded-xl bg-white p-2 text-sm font-semibold text-emerald-800">🎉 {L('Your code for the full course:', 'كودك للكورس الكامل:')} <span className="font-mono" dir="ltr">{g.rewardCode}</span></p>}
              {g.progress >= 100 && g.testSlug && <Link href={`/t/${g.testSlug}?src=gift`} className="inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white">🎯 {L('Placement test', 'اختبار تحديد المستوى')}</Link>}
              <Link href="/dashboard/my-children?tab=sessions" className="inline-flex min-h-10 items-center text-sm font-semibold text-amber-800">{L('Open the lessons', 'افتح الدروس')}</Link>
            </>
          ) : (
            <button type="button" disabled={open.isPending} onClick={() => open.mutate({ person: p.person, levelId: g.levelId })} className="min-h-12 w-full rounded-xl bg-amber-500 font-bold text-white">{L('Open the gift', 'افتح الهدية')}</button>
          )}
          {!g.opened && g.rewardPercent ? <p className="text-xs text-slate-600">{L(`Finish it and get ${g.rewardPercent}% off the full course`, `خلّصه وخد خصم ${g.rewardPercent}% على الكورس الكامل`)}</p> : null}
        </div>
      )))}
    </section>
  )
}

/** 6-8: «complete your child's file» — school and experience, after the fast registration (never blocks it). */
export function ProfileGapsCard() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['profile-gaps'], queryFn: () => fetchApi<{ person: string; firstName: string; missing: string[] }[]>('/api/guardian-portal/profile-gaps'), staleTime: 300_000, retry: false })
  const [open, setOpen] = useState<string | null>(null)
  const [v, setV] = useState({ school: '', experience: '', nameEn: '' })
  const save = useMutation({
    mutationFn: (person: string) => fetchApi('/api/guardian-portal/profile-gaps', { method: 'POST', body: JSON.stringify({ person, school: v.school || null, experience: v.experience || null, nameEn: v.nameEn || null }) }),
    onSuccess: () => { setOpen(null); setV({ school: '', experience: '', nameEn: '' }); qc.invalidateQueries({ queryKey: ['profile-gaps'] }); notify.success(L('Saved — thank you', 'اتحفظ — شكراً')) },
    onError: (e: Error) => notify.error(e.message),
  })
  // «Later» hides it for 14 days on this phone (it must never nag)
  const [later, setLater] = useState(() => { try { return Date.now() - Number(localStorage.getItem('tn_gaps_later') || 0) < 14 * 86_400_000 } catch { return false } })
  if (!data?.length || later) return null
  return (
    <section className="space-y-2">
      {data.slice(0, 1).map((p) => (
        <div key={p.person} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="font-bold text-slate-900">📝 {L(`Complete ${p.firstName}'s file`, `كمّل ملف ${p.firstName}`)}</p>
          <p className="text-xs text-slate-500">{L('It helps the instructor know the child — one minute.', 'بيساعد المدرب يعرف الطفل — دقيقة واحدة.')}</p>
          {open === p.person ? (
            <div className="space-y-2">
              {p.missing.includes('nameEn') && (
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-slate-600">{L(`${p.firstName}'s full name in English (for the certificate)`, `اسم ${p.firstName} الكامل بالإنجليزي (للشهادة)`)}</span>
                  <input dir="ltr" lang="en" autoCapitalize="words" aria-label={L('Name in English', 'الاسم بالإنجليزي')} placeholder={L("Youssef Ahmed Mohamed", "مثلاً: Youssef Ahmed Mohamed")} className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={v.nameEn} onChange={(e) => setV({ ...v, nameEn: e.target.value })} />
                </label>
              )}
              {p.missing.includes('school') && <input aria-label={L('School', 'المدرسة')} placeholder={L('School name', 'اسم المدرسة')} className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={v.school} onChange={(e) => setV({ ...v, school: e.target.value })} />}
              {p.missing.includes('experience') && <textarea aria-label={L('Experience', 'الخبرة')} placeholder={L('Did they learn coding / robotics before? (optional)', 'اتعلم برمجة أو روبوتات قبل كده؟ (اختياري)')} className="min-h-16 w-full rounded-xl border border-slate-200 p-3 text-sm" value={v.experience} onChange={(e) => setV({ ...v, experience: e.target.value })} />}
              <div className="flex gap-2">
                <button type="button" onClick={() => { setOpen(null); setLater(true); try { localStorage.setItem('tn_gaps_later', String(Date.now())) } catch { /* private mode */ } }} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700">{L('Later', 'بعدين')}</button>
                <button type="button" disabled={save.isPending || (!v.school.trim() && !v.experience.trim() && !v.nameEn.trim())} onClick={() => save.mutate(p.person)} className="min-h-11 flex-1 rounded-xl bg-indigo-600 text-sm font-bold text-white disabled:opacity-40">{L('Save', 'احفظ')}</button>
              </div>
            </div>
          ) : <button type="button" onClick={() => setOpen(p.person)} className="min-h-11 w-full rounded-xl border border-indigo-200 bg-indigo-50 text-sm font-semibold text-indigo-700">{L('Complete it', 'كمّله')}</button>}
        </div>
      ))}
    </section>
  )
}
