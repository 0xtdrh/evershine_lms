'use client'
/** 2-د (S2783): the cover of each session's printed file: whose it is, which session, when, and the code that opens its guide once. ?n=1,2,3 */
import { use, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, L } from '@/lib/i18n/client'
import { GuideSheet } from '@/components/lesson-plan/GuideSheet'
import type { LessonPlan } from '@/lib/lesson-plan/rules'
import type { WeekFiles } from '@/components/guide-access/WeekFilesPanel'
import { Printer } from 'lucide-react'

export default function Page({ params }: { params: Promise<{ groupId: string }> }) { return <I18nProvider><Covers groupId={use(params).groupId} /></I18nProvider> }
function Covers({ groupId }: { groupId: string }) {
  const { data, error } = useQuery({ queryKey: ['week-files', groupId], queryFn: () => fetchApi<WeekFiles>(`/api/week-files?groupId=${groupId}`), retry: false })
  const [qr, setQr] = useState<Record<string, string>>({}), [want, setWant] = useState<number[] | null>(null)
  useEffect(() => { const n = new URLSearchParams(window.location.search).get('n'); setWant(n ? n.split(',').map(Number) : []) }, [])
  const rows = (data?.sessions ?? []).filter((s) => s.code && !s.openedAt && (!want?.length || want.includes(s.number)))
  const guides = useQuery({ queryKey: ['week-guides', groupId, want?.join()], enabled: want !== null, queryFn: () => fetchApi<{ number: number; titleAr: string; titleEn: string; plan: LessonPlan }[]>(`/api/week-files?groupId=${groupId}&guides=${want!.join(',')}`), retry: false })
  const codes = rows.map((s) => s.code!).join()
  useEffect(() => { void Promise.all(codes.split(',').filter(Boolean).map(async (c) => [c, await QRCode.toDataURL(`${window.location.origin}/dashboard/week-file?code=${c}`, { margin: 1, width: 320 })] as const)).then((r) => setQr(Object.fromEntries(r))) }, [codes])
  if (error) return <p className="p-8 text-center">{(error as Error).message}</p>
  return (
    <div className="keep-light mx-auto max-w-[210mm] bg-white p-4 text-black" dir="rtl">
      <div className="mb-3 flex justify-between print:hidden"><p className="text-sm">{L(`${rows.length} file(s)`, `${rows.length} ملف`)}</p><Button onClick={() => window.print()}><Printer className="me-1 h-4 w-4" />{L('Print', 'اطبع')}</Button></div>
      <div className="grid grid-cols-2 gap-3" data-document-page>{rows.map((s) => (
        <div key={s.number} className="rounded-lg border-2 border-slate-700 p-4 text-center" style={{ breakInside: 'avoid' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="mx-auto h-8" />
          <p className="mt-2 text-lg font-bold">حصة {s.number}: {s.titleAr || s.titleEn}</p>
          <p className="text-sm">{data!.place} · {data!.group}</p>
          {s.date && <p className="text-sm">{new Date(s.date).toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {qr[s.code!] && <img src={qr[s.code!]} alt={s.code!} className="mx-auto h-36 w-36" />}
          <p className="font-mono text-sm" dir="ltr">{s.code}</p>
          <p className="mt-1 text-xs">امسح الكود من حسابك: بيفتح دليل الحصة مرة واحدة. الملف ده لجروبك بس.</p>
        </div>
      ))}</div>
      {guides.data?.map((s) => <GuideSheet key={s.number} {...s} sub={`${data?.place ?? ''} · ${data?.group ?? ''}`} />)}
    </div>
  )
}
