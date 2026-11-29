'use client'

/**
 * «قواعدي» (owner 29/11): everything a family needs in one place — the rules of each child's group (they differ from
 * group to group), the general rules (from today's settings), the policies agreed to, and how to use the app.
 * Search box, sections that open / close, phone first.
 */

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { BookOpenCheck, CheckCircle2, ChevronDown, Printer, Search } from 'lucide-react'

interface Line { en: string; ar: string }
interface Section { key: string; icon: string; en: string; ar: string; lines: Line[] }
interface GroupRules { groupId: string; studentId: string; child: string; group: string; place: string; level: string; items: (Line & { source: string })[]; acceptedAt: string | null; printHref: string }
interface Agreement { key: string; en: string; ar: string; bodyEn: string; bodyAr: string; publicHref: string | null; acceptedAt: string | null }
interface Data { general: Section[]; groups: GroupRules[]; agreements: Agreement[]; guide: { title: string; body: string; href?: string }[] }

const day = (d: string) => new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' })
const SOURCE: Record<string, [string, string]> = { GLOBAL: ['TechNova', 'TechNova'], CAMPUS: ['Branch', 'الفرع'], LEVEL: ['Level', 'المستوى'], GROUP: ['Group', 'الجروب'] }

function Fold({ title, icon, sub, children, open: start = false }: { title: string; icon?: React.ReactNode; sub?: React.ReactNode; children: React.ReactNode; open?: boolean }) {
  const [open, setOpen] = useState(start)
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-14 w-full items-center gap-3 px-4 text-start">
        {icon && <span className="text-xl" aria-hidden>{icon}</span>}
        <span className="min-w-0 flex-1"><span className="block font-semibold text-slate-900">{title}</span>{sub && <span className="block text-xs text-slate-500">{sub}</span>}</span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
      </button>
      {open && <div className="border-t border-slate-100 px-4 py-3">{children}</div>}
    </div>
  )
}

export default function MyRulesPage() {
  const { dir, locale } = useI18n()
  const ar = locale === 'ar'
  const [q, setQ] = useState('')
  const { data, isLoading } = useQuery({ queryKey: ['family-rules'], queryFn: () => fetchApi<Data>('/api/family/rules') })
  const t = (l: Line) => (ar ? l.ar : l.en)
  const needle = q.trim().toLowerCase()
  const hit = (s: string) => !needle || s.toLowerCase().includes(needle)
  const general = useMemo(() => (data?.general ?? []).map((s) => ({ ...s, lines: s.lines.filter((l) => hit(`${s.en} ${s.ar} ${l.en} ${l.ar}`)) })).filter((s) => s.lines.length), [data, needle]) // eslint-disable-line react-hooks/exhaustive-deps
  if (isLoading || !data) return <PageSkeleton variant="list" rows={6} />
  const groups = data.groups.map((g) => ({ ...g, items: g.items.filter((l) => hit(`${g.child} ${g.group} ${l.en} ${l.ar}`)) })).filter((g) => g.items.length)
  const agreements = data.agreements.filter((a) => hit(`${a.en} ${a.ar} ${a.bodyEn} ${a.bodyAr}`))
  const guide = data.guide.filter((s) => hit(`${s.title} ${s.body}`))
  const nothing = !general.length && !groups.length && !agreements.length && !guide.length
  return (
    <div className="mx-auto max-w-2xl space-y-4 pb-8" dir={dir}>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BookOpenCheck className="h-7 w-7 text-[#1E7FA0]" aria-hidden /> {L('My rules', 'قواعدي')}</h1>
        <p className="mt-1 text-sm text-slate-600">{L('Everything you need to know: your children\'s group rules, the general rules, the policies you agreed to, and how to use the app.', 'كل اللي محتاج تعرفه: قواعد جروبات أولادك، والقواعد العامة، والسياسات اللي وافقت عليها، وإزاي تستخدم الأبلكيشن.')}</p>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search: absence, refund, freeze, video…', 'دوّر: غياب، استرداد، تجميد، فيديو…')} className="h-11 ps-9" aria-label={L('Search the rules', 'دوّر في القواعد')} />
      </div>
      {nothing && <p className="py-6 text-center text-sm text-slate-500">{L('Nothing matches.', 'مفيش حاجة بالكلمة دي.')}</p>}

      {groups.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-500">{L('Your children\'s groups (they differ from group to group)', 'جروبات أولادك (بتختلف من جروب للتاني)')}</h2>
          {groups.map((g) => (
            <Fold key={`${g.groupId}-${g.studentId}`} open={!!needle || groups.length === 1} icon="👥" title={`${g.child} · ${g.group}`}
              sub={<>{[g.level, g.place].filter(Boolean).join(' · ')}{g.acceptedAt ? <span className="ms-1 inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="h-3 w-3" /> {L(`agreed ${day(g.acceptedAt)}`, `وافقت ${day(g.acceptedAt)}`)}</span> : <span className="ms-1 text-amber-700">{L('not agreed yet', 'لسه ماوافقتش')}</span>}</>}>
              <ul className="space-y-2 text-sm text-slate-800">
                {g.items.map((l, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1E7FA0]" aria-hidden /><span>{t(l)}{l.source !== 'AUTO' && SOURCE[l.source] && <span className="ms-1 text-xs text-slate-400">({L(SOURCE[l.source][0], SOURCE[l.source][1])})</span>}</span></li>)}
              </ul>
              <Link href={g.printHref} className="mt-3 inline-flex min-h-10 items-center gap-1 text-xs font-medium text-[#1E7FA0] underline"><Printer className="h-3.5 w-3.5" /> {L('Print / save as PDF', 'اطبع / احفظ PDF')}</Link>
            </Fold>
          ))}
        </section>
      )}

      {general.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-500">{L('General rules', 'القواعد العامة')}</h2>
          {general.map((s) => (
            <Fold key={s.key} open={!!needle} icon={s.icon} title={t(s)}>
              <ul className="space-y-2 text-sm text-slate-800">
                {s.lines.map((l, i) => <li key={i} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#1E7FA0]" aria-hidden /><span>{t(l)}</span></li>)}
              </ul>
            </Fold>
          ))}
        </section>
      )}

      {agreements.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-500">{L('Policies', 'السياسات')}</h2>
          {agreements.map((a) => (
            <Fold key={a.key} open={!!needle} icon="📄" title={ar ? a.ar : a.en} sub={a.acceptedAt ? L(`agreed ${day(a.acceptedAt)}`, `وافقت ${day(a.acceptedAt)}`) : undefined}>
              <div className="whitespace-pre-line text-sm leading-7 text-slate-800">{ar ? a.bodyAr : a.bodyEn}</div>
              {a.publicHref && <Link href={a.publicHref} className="mt-2 inline-block text-xs text-[#1E7FA0] underline">{L('Open as a page', 'افتحها كصفحة')}</Link>}
            </Fold>
          ))}
        </section>
      )}

      {guide.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-slate-500">{L('How to use the app', 'إزاي تستخدم الأبلكيشن')}</h2>
          <Fold icon="🧭" title={L('Step by step', 'خطوة بخطوة')} open={!!needle}>
            <ol className="space-y-3 text-sm">
              {guide.map((s, i) => (
                <li key={i}><p className="font-semibold text-slate-900">{s.title}</p><p className="text-slate-700">{s.body}</p>{s.href && <Link href={s.href} className="text-xs text-[#1E7FA0] underline">{L('Open', 'افتح')}</Link>}</li>
              ))}
            </ol>
          </Fold>
        </section>
      )}
    </div>
  )
}
