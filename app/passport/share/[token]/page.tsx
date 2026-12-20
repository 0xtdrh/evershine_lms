'use client'

/** P1: public passport page of a parent's share link (identity, stamps, certificates; projects / photo if chosen). */

import { certTitleIn } from '@/lib/certificates/title'
import { use, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { StampBadge } from '@/components/passport/StampBadge'
import { BookStats, DataPage, VisasPage, type BookFields, type Look, type Visa } from '@/components/passport/PassportBook'

interface Shared {
  number: string; name: string; campus: string; joinedAt: string | null; photo: string | null; expiresAt: string
  book: BookFields | null; look: Look; visas: Visa[]; edition: { edition: number }
  stamps: { nameEn: string; nameAr: string; icon: string; shape: string; color: string; label: string | null; awardedAt: string }[]
  certificates: { title: string; number: string; issuedAt: string }[]
  projects: { titleEn: string; titleAr: string }[] | null
  skills?: { course: string; scores: { nameEn: string; nameAr: string; percent: number | null }[] }[] | null
}
const day = (d: string, ar: boolean) => new Date(d).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function SharedView({ token }: { token: string }) {
  const { locale, dir } = useI18n()
  const ar = locale === 'ar'
  const { data, error, isLoading } = useQuery({
    queryKey: ['passport-share', token],
    queryFn: async () => { const r = await fetch(`/api/passport/public/${token}`); const j = await r.json(); if (!r.ok) throw new Error(j?.error?.message || L('Not found', 'اللينك مش موجود')); return j.data as Shared },
    retry: false,
  })
  // S36 (28/11): the tab title in the page's language
  useEffect(() => { if (data) document.title = ar ? `جواز ${data.name} · TechNova` : `${data.name}'s passport · TechNova` }, [data, ar])
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-6" dir={dir}>
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-10 w-auto" />
          <LanguageSwitch />
        </div>
        {isLoading ? <p className="text-sm text-slate-500">{L('Loading…', 'جاري التحميل…')}</p> : error || !data ? (
          <p className="rounded-xl bg-white p-6 text-center text-slate-600">{L('This link has ended or was stopped.', 'اللينك ده خلص أو اتوقف.')}</p>
        ) : (
          <>
            {/* S49: the same data page as the passport, with only the fields the owner allows in share links */}
            <DataPage look={data.look} ar={ar} name={data.name} nameAr={null} number={data.number} edition={data.edition.edition} reg={null} joinedAt={data.joinedAt} photo={data.photo} book={data.book ? { ...data.book, showPhoto: !!data.photo } : null} />
            <BookStats book={data.book} stamps={data.stamps.length} />
            {data.visas.length > 0 && <VisasPage visas={data.visas} ar={ar} name={data.name} />}
            <div className="rounded-2xl bg-white p-4">
              <p className="mb-3 font-semibold text-slate-800">{L('Stamps', 'الأختام')} ({data.stamps.length})</p>
              {/* P04 (28/11): a grid that follows the screen, so stamps never overlap on a phone */}
              <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">{data.stamps.map((s, i) => <StampBadge key={i} stamp={{ ...s, date: s.awardedAt }} ar={ar} fluid />)}</div>
            </div>
            {data.certificates.length > 0 && (
              <div className="space-y-1 rounded-2xl bg-white p-4 text-sm">
                <p className="font-semibold text-slate-800">{L('Certificates', 'الشهادات')}</p>
                {data.certificates.map((c) => <p key={c.number}>{certTitleIn(c.title, ar ? 'ar' : 'en')} · <a className="font-mono text-indigo-700 underline" href={`/verify/${c.number}`}>{c.number}</a> · {day(c.issuedAt, ar)}</p>)}
              </div>
            )}
            {data.projects && data.projects.length > 0 && (
              <div className="rounded-2xl bg-white p-4 text-sm">
                <p className="mb-2 font-semibold text-slate-800">{L('Projects', 'المشاريع')}</p>
                <div className="flex flex-wrap gap-2">{data.projects.map((x, i) => <span key={i} className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs text-orange-800">🖼️ {ar ? x.titleAr : x.titleEn}</span>)}</div>
              </div>
            )}
            {data.skills && data.skills.length > 0 && (
              <div className="grid gap-4 rounded-2xl bg-white p-4 text-xs md:grid-cols-2">
                {data.skills.map((s) => (
                  <div key={s.course} className="space-y-1"><p className="font-semibold text-slate-800">{s.course}</p>
                    {s.scores.map((k, i) => <div key={i} className="flex items-center gap-2"><span className="w-28 truncate">{(ar && k.nameAr) || k.nameEn}</span><div className="h-2 flex-1 rounded bg-slate-100"><div className="h-2 rounded bg-indigo-500" style={{ width: `${k.percent}%` }} /></div><span className="w-10 text-end">{k.percent}%</span></div>)}
                  </div>
                ))}
              </div>
            )}
            <p className="text-center text-xs text-slate-400">{L('Shared by the parent · open until', 'شاركه ولي الأمر · مفتوح لحد')} {day(data.expiresAt, ar)}</p>
          </>
        )}
      </div>
    </div>
  )
}

export default function SharedPassportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider><SharedView token={token} /></I18nProvider>
}
