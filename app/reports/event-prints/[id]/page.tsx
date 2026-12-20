'use client'

/**
 * S1275: what is printed for an event, one part at a time — name tags (10 on an A4), station signs (one A4 each), hand-over
 * cards for the door (who is collected by whom; the code itself is never here, the family has it) — and one press for all the
 * certificates. ?part=tags|signs|pickup
 */
import { use, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Award, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import type { printsOf } from '@/lib/events/prints'

type Data = Awaited<ReturnType<typeof printsOf>>
type Part = 'tags' | 'signs' | 'pickup'
// the file has a wide empty margin: show only the mark itself
const Logo = ({ h }: { h: string }) => (
  <span className={`relative block aspect-[256/172] overflow-hidden ${h}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/bglogo.png" alt="TechNova" className="absolute left-[-48%] top-[-100.6%] w-[195.3%] max-w-none" />
  </span>
)

/** S1232: the partners' logos beside ours. */
const Logos = ({ h, list }: { h: string; list: Data['partners'] }) => (
  <div className="flex items-center justify-center gap-3"><Logo h={h} />{list.filter((p) => p.logo).slice(0, 3).map((p) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img key={p.name} src={p.logo!} alt={p.name} className={`${h} w-auto max-w-[35mm] object-contain`} />
  ))}</div>
)

function View({ id }: { id: string }) {
  const { pick, dir } = useI18n()
  const [part, setPart] = useState<Part>('tags')
  const { data: d, error, isLoading } = useQuery({ queryKey: ['event-prints', id], queryFn: () => fetchApi<Data>(`/api/events/${id}/prints`) })
  const kids = d?.people.filter((p) => p.kind === 'CHILD') ?? []
  const tags = d ? [...kids.map((p) => ({ id: p.id, name: p.name, role: '' })), ...d.team.map((t) => ({ ...t, role: pick('Team', 'فريق العمل') }))] : []
  const tabs: { key: Part; text: string; n: number }[] = [
    { key: 'tags', text: pick('Name tags', 'بادجات الأسماء'), n: tags.length }, { key: 'signs', text: pick('Station signs', 'لافتات المحطات'), n: d?.stations.length ?? 0 }, { key: 'pickup', text: pick('Hand-over cards', 'كروت التسليم'), n: kids.length },
  ]
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <style>{'@media print { @page { size: A4; margin: 10mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 max-w-3xl space-y-2 px-4 print:hidden">
        <div className="flex flex-wrap justify-center gap-2">{tabs.map((t) => <button key={t.key} type="button" aria-pressed={part === t.key} onClick={() => setPart(t.key)} className={`min-h-11 rounded-xl border px-3 text-sm ${part === t.key ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>{t.text} ({t.n})</button>)}</div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => window.print()} disabled={!tabs.find((t) => t.key === part)!.n}><Printer className="me-2 h-4 w-4" />{pick('Print / save as PDF', 'اطبع / احفظ PDF')}</Button>
          {!!d?.certificates.length && <a href={`/reports/certificates?ids=${d.certificates.slice(0, 300).join(',')}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md border border-slate-300 bg-white px-3 text-sm font-medium"><Award className="me-2 h-4 w-4" />{pick(`All certificates (${d.certificates.length})`, `كل الشهادات (${d.certificates.length})`)}</a>}
          <LanguageSwitch />
        </div>
      </div>
      {error && <p className="text-center text-sm text-red-600">{(error as Error).message}</p>}
      {isLoading && <p className="text-center text-sm text-slate-500">{pick('Loading…', 'بيحمّل…')}</p>}
      {d && !tabs.find((t) => t.key === part)!.n && <p className="mx-auto max-w-md rounded-xl bg-white p-6 text-center text-slate-600 print:hidden">{part === 'signs' ? pick('This event has no stations in its run sheet.', 'الفعالية دي مالهاش محطات في جدول اليوم.') : pick('No confirmed bookings yet.', 'لسه مفيش حجوزات مؤكدة.')}</p>}

      {d && part === 'tags' && tags.length > 0 && (
        <div data-document-page className="mx-auto grid max-w-[190mm] grid-cols-2 gap-[3mm] bg-white p-4 print:p-0">
          {tags.map((t) => (
            <div key={t.id} className="flex h-[51mm] break-inside-avoid flex-col items-center justify-center gap-1 overflow-hidden rounded-xl border-2 border-dashed border-slate-300 px-2 text-center">
              <Logos h="h-8" list={d.partners} />
              <p className="w-full break-words text-3xl font-extrabold leading-tight text-indigo-900">{t.name.split(/\s+/).slice(0, 2).join(' ')}</p>
              {t.role && <p className="rounded-full bg-indigo-600 px-3 text-sm font-semibold text-white print:border print:border-indigo-600 print:bg-white print:text-indigo-700">{t.role}</p>}
              <p className="line-clamp-1 text-xs text-slate-500">{pick(d.title.en, d.title.ar)}</p>
            </div>
          ))}
        </div>
      )}
      {d && part === 'signs' && d.stations.map((s, i) => (
        <div key={s.id} data-document-page className="mx-auto mb-4 flex h-[270mm] max-w-[190mm] break-after-page flex-col items-center justify-between overflow-hidden rounded-3xl border-8 border-indigo-600 bg-white p-10 text-center last:break-after-auto print:mb-0">
          <Logos h="h-24" list={d.partners} />
          <div><p className="text-[110px] font-extrabold leading-none text-indigo-600">{i + 1}</p><p className="mt-6 break-words text-6xl font-extrabold leading-tight text-slate-900">{pick(s.title.en || s.title.ar || '', s.title.ar || s.title.en || '')}</p></div>
          <p className="text-2xl text-slate-500">{pick(d.title.en, d.title.ar)}</p>
        </div>
      ))}
      {d && part === 'pickup' && kids.length > 0 && (
        <div data-document-page className="mx-auto grid max-w-[190mm] grid-cols-2 gap-[3mm] bg-white p-4 print:p-0">
          {kids.map((p) => (
            <div key={p.id} className="h-[51mm] break-inside-avoid space-y-1 overflow-hidden rounded-xl border-2 border-dashed border-slate-300 p-3 text-sm">
              <p className="text-xl font-bold text-slate-900">{p.name}</p>
              <p>{pick('Collected by', 'هيستلمه')}: <b>{p.parent}</b></p>
              <p dir="ltr" className="text-start">{p.phone} · EV-{p.ticket}</p>
              <p className="rounded bg-amber-50 p-1 text-xs text-amber-900">{pick('Ask the family for its pickup code, then press «Hand over».', 'اسأل العيلة على كود الاستلام، وبعدها دوس «سلّم الأطفال».')}</p>
              <p className="pt-1 text-xs text-slate-600">{pick('Signature', 'التوقيع')}: ____________________</p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function EventPrintsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider><View id={id} /></I18nProvider>
}
