'use client'

/** The words of a course page: names, short description, and the written sections (outcomes, level projects, needs, questions). */
import { L } from '@/lib/i18n/client'
import { SECTION_LABEL, type SectionKey, type Sections } from '@/lib/site/courses'
import type { CoursePage } from '@/lib/site/course-page'
import { novaPage, pageIsEmpty } from '@/lib/site/nova-pages'
import type { HubItem } from '@/lib/courses/hub-engine'
import { Plus, X } from 'lucide-react'
import { Field, field, Panel, soft } from './parts'

type Bi = { en?: string; ar?: string }
const area = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm'
const empty: Bi = { en: '', ar: '' }

/** Arabic is what families read, so it is the big box; English sits under it. */
function Both({ v, onChange, label, onRemove, rows = 1, disabled }: { v: Bi; onChange: (v: Bi) => void; label: string; onRemove?: () => void; rows?: number; disabled?: boolean }) {
  const box = (lang: 'ar' | 'en') => rows > 1
    ? <textarea rows={rows} maxLength={400} disabled={disabled} dir={lang === 'ar' ? 'rtl' : 'ltr'} aria-label={`${label} — ${lang}`} placeholder={lang === 'ar' ? 'عربي' : 'English'} className={area} value={v[lang] ?? ''} onChange={(e) => onChange({ ...v, [lang]: e.target.value })} />
    : <input maxLength={400} disabled={disabled} dir={lang === 'ar' ? 'rtl' : 'ltr'} aria-label={`${label} — ${lang}`} placeholder={lang === 'ar' ? 'عربي' : 'English'} className={field} value={v[lang] ?? ''} onChange={(e) => onChange({ ...v, [lang]: e.target.value })} />
  return (
    <div className="flex items-start gap-2">
      <div className="grid flex-1 gap-2 md:grid-cols-2">{box('ar')}{box('en')}</div>
      {onRemove && !disabled && <button type="button" aria-label={L('Remove', 'شيل')} onClick={onRemove} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700"><X className="h-4 w-4" /></button>}
    </div>
  )
}

export function PageWords({ item, page, setPage, disabled }: { item: HubItem; page: CoursePage; setPage: (p: CoursePage) => void; disabled: boolean }) {
  const s = page.sections
  const setSection = <K extends SectionKey>(k: K, v: Partial<NonNullable<Sections[K]>>) => setPage({ ...page, sections: { ...s, [k]: { ...(s[k] ?? {}), ...v } } as Sections })
  const set = (k: 'titleAr' | 'titleEn' | 'summaryAr' | 'summaryEn') => (e: { target: { value: string } }) => setPage({ ...page, [k]: e.target.value || null })
  const add = (onClick: () => void, label: string) => !disabled && <button type="button" className={`${soft} mt-3`} onClick={onClick}><Plus className="h-4 w-4" />{label}</button>
  const levels = item.levels.filter((l) => l.isActive)
  const projects = s.levelProjects?.items ?? []
  const project = (id: string) => projects.find((p) => p.levelId === id) ?? { levelId: id, title: empty, text: empty }
  const list = (k: 'outcomes' | 'requirements') => {
    const items = (s[k]?.items ?? []) as Bi[]
    const label = L(SECTION_LABEL[k].en, SECTION_LABEL[k].ar)
    return (
      <Panel title={label}>
        <div className="space-y-2">{items.map((it, i) => <Both key={i} disabled={disabled} label={`${label} ${i + 1}`} v={it} onChange={(v) => setSection(k, { items: items.map((x, j) => (j === i ? v : x)) } as never)} onRemove={() => setSection(k, { items: items.filter((_, j) => j !== i) } as never)} />)}</div>
        {items.length < 20 && add(() => setSection(k, { items: [...items, empty] } as never), L('Add a line', 'ضيف سطر'))}
      </Panel>
    )
  }
  const faq = s.faq?.items ?? []
  const ready = !disabled && pageIsEmpty(page) ? novaPage(item.name, levels.map((l) => l.id), page) : null
  return (
    <div className="space-y-4">
      {ready && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="min-w-0 flex-1 basis-60 text-sm text-slate-700"><b className="block text-slate-900">{L('The page is empty. There is a ready draft from the curriculum.', 'الصفحة فاضية، وفيه مسودة جاهزة من المنهج.')}</b>{L('It fills the words only. Families see nothing until you publish.', 'بتملا الكلام بس، والأهالي مش هيشوفوا حاجة غير لما تنشر.')}</p>
          <button type="button" className={soft} onClick={() => setPage(ready)}>{L('Fill from the draft', 'املا من المسودة')}</button>
        </div>
      )}
      <Panel title={L('The name and the short description', 'الاسم والوصف القصير')}>
        <div className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={L('Name in Arabic', 'الاسم بالعربي')} hint={L(`Empty = ${item.name}`, `فاضي = ${item.name}`)}><input dir="rtl" maxLength={160} disabled={disabled} className={field} value={page.titleAr ?? ''} onChange={set('titleAr')} /></Field>
            <Field label={L('Name in English', 'الاسم بالإنجليزي')}><input dir="ltr" maxLength={160} disabled={disabled} className={field} value={page.titleEn ?? ''} onChange={set('titleEn')} /></Field>
          </div>
          <Field label={L('Short description in Arabic', 'الوصف القصير بالعربي')} hint={L('Two short sentences work best: what the child makes, and what they learn from it.', 'جملتين قصيرين أحسن حاجة: ابنه هيعمل إيه، وهيتعلم منه إيه.')}><textarea rows={3} maxLength={4000} dir="rtl" disabled={disabled} className={area} value={page.summaryAr ?? ''} onChange={set('summaryAr')} /></Field>
          <Field label={L('Short description in English', 'الوصف القصير بالإنجليزي')}><textarea rows={3} maxLength={4000} dir="ltr" disabled={disabled} className={area} value={page.summaryEn ?? ''} onChange={set('summaryEn')} /></Field>
        </div>
      </Panel>
      {list('outcomes')}
      {levels.length > 0 && (
        <Panel title={L(SECTION_LABEL.levelProjects.en, SECTION_LABEL.levelProjects.ar)}>
          <div className="space-y-4">
            {levels.map((l) => {
              const p = project(l.id)
              const save = (v: Partial<typeof p>) => setSection('levelProjects', { items: [...projects.filter((x) => x.levelId !== l.id && levels.some((y) => y.id === x.levelId)), { ...p, ...v }].filter((x) => x.title.ar || x.title.en || x.text.ar || x.text.en) })
              const name = item.courses.length > 1 ? `${l.course} · ${l.name}` : l.name
              return (
                <div key={l.id} className="space-y-2">
                  <p className="text-sm font-bold text-slate-800">{name}</p>
                  <Both disabled={disabled} label={`${name} — ${L('project name', 'اسم المشروع')}`} v={p.title} onChange={(title) => save({ title })} />
                  <Both disabled={disabled} rows={2} label={`${name} — ${L('what it does', 'بيعمل إيه')}`} v={p.text} onChange={(text) => save({ text })} />
                </div>
              )
            })}
          </div>
        </Panel>
      )}
      {list('requirements')}
      <Panel title={L("Parents' questions", 'أسئلة الأهالي')}>
        <div className="space-y-4">
          {faq.map((it, i) => (
            <div key={i} className="space-y-2">
              <Both disabled={disabled} label={L(`Question ${i + 1}`, `سؤال ${i + 1}`)} v={it.q} onChange={(q) => setSection('faq', { items: faq.map((x, j) => (j === i ? { ...x, q } : x)) })} onRemove={() => setSection('faq', { items: faq.filter((_, j) => j !== i) })} />
              <Both disabled={disabled} rows={2} label={L(`Answer ${i + 1}`, `إجابة ${i + 1}`)} v={it.a} onChange={(a) => setSection('faq', { items: faq.map((x, j) => (j === i ? { ...x, a } : x)) })} />
            </div>
          ))}
        </div>
        {faq.length < 30 && add(() => setSection('faq', { items: [...faq, { q: empty, a: empty }] }), L('Add a question', 'ضيف سؤال'))}
      </Panel>
      <Panel title={L(SECTION_LABEL.preview.en, SECTION_LABEL.preview.ar)}>
        <Field label={L('Video link (YouTube or mp4)', 'لينك الفيديو (يوتيوب أو mp4)')}><input dir="ltr" maxLength={500} disabled={disabled} placeholder="https://" className={field} value={s.preview?.videoUrl ?? ''} onChange={(e) => setSection('preview', { videoUrl: e.target.value })} /></Field>
      </Panel>
    </div>
  )
}
