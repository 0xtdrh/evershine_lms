'use client'

/**
 * «The event guide» (S1265): a template printed for the instructor (or a partner later): the pieces with their minutes and
 * who runs them per age copy, the safety list, plan B, the tool bag, preparation and what we learned before. No money.
 */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { runSheet, type TemplateInput } from '@/lib/events/template-rules'
import { Printer } from 'lucide-react'

interface Detail { title: { en: string; ar: string }; summary: { en: string | null; ar: string | null }; kind: string; ageFrom: number | null; ageTo: number | null; seats: number | null; bands: string[]; version: number; input: TemplateInput; lessons: { text: string }[] }

const BLUE = '#1B4F8A'

function View({ id }: { id: string }) {
  const { pick, dir } = useI18n()
  const { data, error } = useQuery({ queryKey: ['event-template', id], queryFn: () => fetchApi<Detail>(`/api/event-templates/${id}`) })
  const band = (b: string) => (b === 'ALL' ? pick('All ages', 'كل الأعمار') : pick(`${b} years`, `${b} سنين`))
  const who = (w: string) => ({ MANAGER: pick('Manager', 'المسؤول'), INSTRUCTOR: pick('Instructor', 'المدرّب'), ASSISTANT: pick('Assistant', 'المساعد'), ANY: pick('Anyone', 'أي حد') } as Record<string, string>)[w] ?? w
  const H = ({ children }: { children: React.ReactNode }) => <h2 className="mb-2 mt-5 text-base font-bold" style={{ color: BLUE }}>{children}</h2>
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <style>{'@media print { @page { size: A4; margin: 14mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl justify-center gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()}><Printer className="me-2 h-4 w-4" />{pick('Print / save as PDF', 'اطبع / احفظ PDF')}</Button>
        <LanguageSwitch />
      </div>
      {error && <p className="text-center text-sm text-red-600">{(error as Error).message}</p>}
      {data && (
        <div className="mx-auto max-w-3xl bg-white p-8 text-sm text-black shadow print:shadow-none" data-document-page>
          <div className="mb-4 flex items-center justify-between border-b-4 pb-3" style={{ borderColor: BLUE }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/bglogo.png" alt="TechNova" className="h-10 w-auto" />
            <div className="text-end"><h1 className="text-lg font-bold" style={{ color: BLUE }}>{pick(data.title.en, data.title.ar)}</h1><p className="text-xs text-gray-600">{pick('Event guide', 'دليل الفعالية')} · v{data.version}</p></div>
          </div>
          {(data.summary.ar || data.summary.en) && <p className="leading-relaxed">{pick(data.summary.en ?? '', data.summary.ar ?? '')}</p>}
          <p className="mt-2 text-xs text-gray-700">{data.ageFrom != null || data.ageTo != null ? pick(`Ages ${data.ageFrom ?? '…'}–${data.ageTo ?? '…'}`, `السن ${data.ageFrom ?? '…'}–${data.ageTo ?? '…'}`) : pick('All ages', 'كل الأعمار')}{data.seats ? pick(` · ${data.seats} children`, ` · ${data.seats} طفل`) : ''}</p>

          {data.bands.map((b) => (
            <div key={b}>
              <H>{pick('The day', 'اليوم')}{data.bands.length > 1 ? ` — ${band(b)}` : ''}</H>
              <table className="w-full border-collapse text-xs">
                <thead><tr className="bg-gray-100"><th className="border p-1 text-start">{pick('From', 'من')}</th><th className="border p-1 text-start">{pick('Piece', 'الفقرة')}</th><th className="border p-1 text-start">{pick('Min', 'دقيقة')}</th><th className="border p-1 text-start">{pick('Runs it', 'بيمسكها')}</th></tr></thead>
                <tbody>{runSheet(data.input.pieces, '00:00', b as never).map((r) => <tr key={r.id}><td className="border p-1" dir="ltr">+{r.offset}′</td><td className="border p-1">{pick(r.title.en, r.title.ar)}</td><td className="border p-1">{r.minutes}</td><td className="border p-1">{who(r.who)}</td></tr>)}</tbody>
              </table>
            </div>
          ))}

          {!!data.input.safety.length && <><H>{pick('Safety — ticked before the door opens', 'الأمان — بيتعلّم قبل ما الباب يفتح')}</H><ul className="space-y-1">{data.input.safety.map((s, i) => <li key={i}>☐ {pick(s.en, s.ar)}</li>)}</ul></>}
          {!!data.input.planB.length && <><H>{pick('Plan B', 'الخطة البديلة')}</H><ul className="list-disc space-y-1 ps-5">{data.input.planB.map((p, i) => <li key={i}><b>{({ INTERNET: pick('Internet down', 'النت وقع'), RAIN: pick('Rain', 'مطر'), FEW: pick('Few children', 'العدد قليل'), TRAINER_ABSENT: pick('Instructor absent', 'المدرّب غاب'), POWER: pick('Power cut', 'الكهربا قطعت'), OTHER: pick('Other', 'حاجة تانية') } as Record<string, string>)[p.case]}:</b> {pick(p.action.en, p.action.ar)}</li>)}</ul></>}
          {!!data.input.kit.length && <><H>{pick('Tool bag', 'شنطة الأدوات')}</H><ul className="columns-2 space-y-1">{data.input.kit.map((k, i) => <li key={i}>☐ {k.name} × {k.qty}{k.perChild ? pick(' per child', ' لكل طفل') : ''}</li>)}</ul></>}
          {!!data.input.prep.length && <><H>{pick('Preparation', 'التجهيز')}</H><ul className="space-y-1">{data.input.prep.map((p, i) => <li key={i}>☐ {pick(p.title.en, p.title.ar)} — {pick(`${p.daysBefore} day(s) before`, `قبلها بـ${p.daysBefore} يوم`)}</li>)}</ul></>}
          {!!data.lessons.length && <><H>{pick('What we learned before', 'اتعلّمنا إيه قبل كده')}</H><ul className="list-disc space-y-1 ps-5">{data.lessons.map((l, i) => <li key={i}>{l.text}</li>)}</ul></>}
        </div>
      )}
    </div>
  )
}

export default function EventGuidePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider><View id={id} /></I18nProvider>
}
