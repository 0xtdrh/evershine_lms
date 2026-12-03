'use client'

/** Item 8-أ: one step of a live lesson (projector or a student device). Simple parts show here; parts that need the student's
 *  own account (interactive file, H5P, quiz, homework, protected video, tools) say where to open them. */
import { BlockView, type Block } from '@/components/curriculum/BlockView'
import { L, useI18n } from '@/lib/i18n/client'
import { MonitorPlay } from 'lucide-react'

const SIMPLE = new Set(['TEXT', 'IMAGE', 'FILE', 'LINK', 'CODE', 'EMBED'])

export function LiveStep({ block, big }: { block: Block; big?: boolean }) {
  const { pick } = useI18n()
  const d = block.data as Record<string, unknown>
  const simpleVideo = block.type === 'VIDEO' && !!d.mediaUrl && !d.protected && !d.interactive
  if (SIMPLE.has(block.type) || simpleVideo) return <div className={big ? '[&_*]:!text-[1.15em]' : ''}><BlockView block={block} /></div>
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
      <MonitorPlay className="h-8 w-8 text-indigo-500" />
      <p className="font-semibold text-slate-800">{pick(block.titleEn, block.titleAr) || block.type}</p>
      <p className="text-sm text-slate-600">{L('Look at the instructor’s screen — or open it from «My lessons» on your account.', 'بص على شاشة المدرب — أو افتحه من «دروسي» على حسابك.')}</p>
    </div>
  )
}
