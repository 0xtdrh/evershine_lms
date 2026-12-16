'use client'

/**
 * Schools pack B piece 2: the papers for the school bags — a card per child of the class with the family code + a QR to
 * /activate/<code> + 3 steps. Only children whose family did not activate yet. A4, 8 cards a page. Staff only (the API checks).
 */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'

interface Inv { id: string; name: string; code: string; status: string }

export default function ClassInvitesPrint({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = use(params)
  useI18n()
  const { data, error } = useQuery<Inv[]>({ queryKey: ['class-invites-print', groupId], queryFn: () => fetchApi(`/api/class-lists/invites?groupId=${groupId}`) })
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  if (error) return <p className="p-6 text-rose-700">{(error as Error).message}</p>
  if (!data) return <p className="p-6 text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const open = data.filter((i) => i.status === 'OPEN')
  return (
    <main className="keep-light mx-auto max-w-[210mm] bg-white p-4 text-slate-900" dir="rtl">
      <style>{'@media print { .no-print { display: none } @page { size: A4; margin: 8mm } } .tn-card { break-inside: avoid }'}</style>
      <div className="no-print mb-3 flex items-center justify-between">
        <p className="text-sm">{L(`${open.length} paper(s) — families who did not activate yet`, `${open.length} ورقة — العيلات اللي لسه مافعّلتش`)}</p>
        <button className="rounded bg-indigo-600 px-3 py-1.5 text-sm text-white" onClick={() => window.print()}>{L('Print', 'اطبع')}</button>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {open.map((i) => (
          <div key={i.id} className="tn-card flex gap-3 rounded-lg border-2 border-dashed border-slate-400 p-3">
            <QRCodeSVG value={`${origin}/activate/${i.code}`} size={96} />
            <div className="space-y-1 text-[12px] leading-snug">
              <p className="text-sm font-bold">أهلاً بعيلة {i.name} 👋</p>
              <p>تابع حصص ابنك في TechNova من موبايلك:</p>
              <p>1. صوّر الكود ده بالموبايل (أو افتح <span dir="ltr">{origin.replace(/^https?:\/\//, '')}/activate</span>)</p>
              <p>2. اكتب رقم موبايلك واختار باسورد</p>
              <p>3. خلاص! هتشوف الحضور والدروس</p>
              <p className="pt-1 font-mono text-base font-bold" dir="ltr">{i.code}</p>
            </div>
          </div>
        ))}
      </div>
    </main>
  )
}
