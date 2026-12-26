'use client'

/**
 * LMS L1: shows one curriculum content block (used by the editor preview, and later by the instructor / student
 * session pages). Markdown is rendered WITHOUT raw HTML (react-markdown default), so lesson text cannot run scripts.
 * Media comes as a signed link made by the server; video download / right-click is switched off.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useWatchReport } from '@/components/videos/useWatchReport'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { useI18n } from '@/lib/i18n/client'
import { videoEmbedUrl } from '@/lib/curriculum/blocks'
import { Watermark } from './Watermark'
import { H5PFrame } from './H5PFrame'
import { HtmlFrame } from './HtmlFrame'
import { ProtectedPlayer } from '@/components/videos/ProtectedPlayer'
import { InteractiveVideoBlock } from '@/components/videos/InteractiveVideoBlock'
import { L } from '@/lib/i18n/client'
import { useEffect, useRef, useState } from 'react'
import { ClipboardList, ListChecks, ExternalLink, FileText, Hourglass, Maximize2, X, ZoomIn, ZoomOut } from 'lucide-react'

export interface Block {
  id: string; type: string; audience: string; titleEn: string | null; titleAr: string | null
  data: Record<string, unknown> & { mediaUrl?: string }
}

export function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-2 text-sm leading-relaxed text-slate-700 [&_a]:text-indigo-600 [&_a]:underline [&_blockquote]:border-s-4 [&_blockquote]:border-slate-200 [&_blockquote]:ps-3 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:text-lg [&_h2]:font-bold [&_h3]:font-semibold [&_li]:ms-5 [&_ol]:list-decimal [&_table]:w-full [&_td]:border [&_td]:border-slate-200 [&_td]:p-1 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:p-1 [&_ul]:list-disc">
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer">{children}</a> }}>
        {text}
      </ReactMarkdown>
    </div>
  )
}

const noMenu = (e: React.MouseEvent) => e.preventDefault()

const FILL_TYPES = ['VIDEO', 'EMBED', 'FILE', 'TOOL']
const ZOOM_TYPES = ['TEXT', 'CODE', 'IMAGE']

export function BlockView({ block, watermark, groupId, exam }: { block: Block; watermark?: string | null; groupId?: string | null; exam?: boolean }) {
  const { pick, t } = useI18n()
  const [full, setFull] = useState(false)
  const [zoom, setZoom] = useState(1)
  const box = useRef<HTMLDivElement>(null)
  const d = block.data
  const title = pick(block.titleEn, block.titleAr)

  const open = () => {
    setZoom(1)
    setFull(true)
    // real full screen where the browser allows it (iPhone falls back to the full-page view)
    requestAnimationFrame(() => { box.current?.requestFullscreen?.().catch(() => undefined) })
  }
  const close = () => {
    setFull(false)
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined)
  }
  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onFs = () => { if (!document.fullscreenElement) setFull(false) }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFs)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('fullscreenchange', onFs); document.body.style.overflow = '' }
  }, [full])

  const fill = full && FILL_TYPES.includes(block.type)
  let body: React.ReactNode = null
  switch (block.type) {
    case 'TEXT':
      body = <Markdown text={pick(d.textEn as string, d.textAr as string)} />
      break
    case 'IMAGE':
      body = d.mediaUrl ? (
        <figure className="space-y-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img loading="lazy" decoding="async" src={d.mediaUrl} alt={title || ''} className={`rounded-lg border border-slate-100 ${full ? 'mx-auto max-h-[85vh]' : 'max-h-[480px] cursor-zoom-in'}`} onClick={full ? undefined : open} onContextMenu={noMenu} draggable={false} />
          {(d.captionEn || d.captionAr) && <figcaption className="text-xs text-slate-500">{pick(d.captionEn as string, d.captionAr as string)}</figcaption>}
        </figure>
      ) : <p className="text-xs text-slate-400">{L('Image not available', 'الصورة مش متاحة')}</p>
      break
    case 'VIDEO': {
      const embed = d.url ? videoEmbedUrl(d.url as string) : null
      const ref = d.videoRef as { g?: string; s?: string } | undefined
      // S75: questions / notes / chapters inside the video
      if (d.interactive && (d.protected || d.mediaUrl || embed)) { body = <InteractiveVideoBlock block={block} embed={embed} groupId={groupId} fill={fill} />; break }
      body = d.protected ? (
        <ProtectedPlayer blockId={block.id} g={ref?.g} s={ref?.s} groupId={groupId} />
      ) : d.mediaUrl ? (
        <TrackedVideo src={d.mediaUrl as string} blockId={block.id} groupId={groupId} onContextMenu={noMenu} className={`rounded-lg bg-black ${fill ? 'h-full w-full' : 'w-full max-w-3xl'}`} />
      ) : embed ? (
        <div className={`overflow-hidden rounded-lg ${fill ? 'h-full w-full' : 'aspect-video w-full max-w-3xl'}`}><iframe loading="lazy" src={embed} className="h-full w-full" allow="encrypted-media; fullscreen" allowFullScreen title={title || 'video'} /></div>
      ) : <p className="text-xs text-slate-400">{L('Video not available', 'الفيديو مش متاح')}</p>
      break
    }
    case 'FILE': {
      const m = { ...(d.media as { originalName?: string; format?: string } | undefined), ...(d.mediaFormat ? { format: d.mediaFormat as string } : {}) }
      const name = m?.originalName || title || 'File'
      body = d.mediaUrl ? (
        m?.format === 'pdf' && !d.downloadable
          ? <iframe loading="lazy" src={`${d.mediaUrl}#toolbar=0`} className={`w-full rounded-lg border border-slate-200 ${fill ? 'h-full' : 'h-[560px]'}`} title={name} />
          : <a href={d.mediaUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"><FileText className="h-4 w-4" /> {name}</a>
      ) : <p className="text-xs text-slate-400">{L('File not available', 'الملف مش متاح')}</p>
      break
    }
    case 'LINK':
      body = <a href={d.url as string} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-indigo-600 underline"><ExternalLink className="h-4 w-4" /> {title || (d.url as string)}</a>
      break
    case 'CODE':
      body = <pre dir="ltr" className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-relaxed text-white/90"><code>{d.code as string}</code></pre>
      break
    case 'EMBED':
      body = <iframe loading="lazy" src={d.url as string} style={fill ? undefined : { height: Number(d.height) || 480 }} className={`w-full rounded-lg border border-slate-200 ${fill ? 'h-full' : ''}`} sandbox="allow-scripts allow-same-origin allow-popups allow-forms" allow="fullscreen" allowFullScreen title={title || 'embed'} />
      break
    case 'H5P':
      body = <H5PFrame blockId={block.id} groupId={groupId} height={Number(d.height) || 640} />
      break
    case 'HTML':
      body = <HtmlFrame blockId={block.id} groupId={groupId} height={Number(d.height) || 640} doneButton={d.doneButton !== false} exam={exam} />
      break
    case 'TOOL': {
      const name = pick(d.toolNameEn as string, d.toolNameAr as string) || (d.url as string)
      const instructions = pick(d.instructionsEn as string, d.instructionsAr as string)
      body = (
        <div className="space-y-2">
          {instructions && <Markdown text={instructions} />}
          {d.mode === 'INLINE' && d.embedUrl ? (
            <iframe loading="lazy" src={d.embedUrl as string} style={fill ? undefined : { height: Number(d.height) || 600 }} className={`w-full rounded-lg border border-slate-200 ${fill ? 'h-full' : ''}`} sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-modals allow-downloads" allow="fullscreen; clipboard-write; usb; serial" allowFullScreen title={name} />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-100 bg-indigo-50/50 p-3">
              <span className="text-sm text-slate-700">{L(`${name} opens in a new tab. When you finish, copy the link of your project and hand it in with the homework.`, `${name} بيتفتح في تاب جديد. لما تخلص انسخ لينك مشروعك وسلّمه مع الواجب.`)}</span>
              <a href={d.url as string} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"><ExternalLink className="h-4 w-4" /> {L('Open', 'افتح')} {name}</a>
            </div>
          )}
        </div>
      )
      break
    }
    case 'QUIZ': {
      const qn = ((d.questions as unknown[] | undefined)?.length ?? 0) + ((d.bank as { count?: number } | null)?.count ?? 0) + (Number(d.questionCount) || 0)
      body = (
        <div className="space-y-1 rounded-lg border border-sky-100 bg-sky-50/40 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase text-sky-700"><ListChecks className="h-4 w-4" /> {d.kind === 'FINAL' ? t('qz.final') : t('qz.quiz')}</p>
          <Markdown text={pick(d.instructionsEn as string, d.instructionsAr as string)} />
          <p className="text-xs text-slate-500">{L(`${qn} question(s)`, arCount(qn, AR_NOUN.question))}{Number(d.timeLimitMin) ? ` · ${L(`${d.timeLimitMin} min`, arCount(Number(d.timeLimitMin), AR_NOUN.minute))}` : ''}</p>
        </div>
      )
      break
    }
    case 'ASSIGNMENT': {
      const qs = (d.questions as unknown[] | undefined)?.length ?? 0
      body = (
        <div className="space-y-2 rounded-lg border border-violet-100 bg-violet-50/40 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold uppercase text-violet-700"><ClipboardList className="h-4 w-4" /> {t('hw.homework')}{d.finalProject ? ` · ${t('hw.finalProject')}` : ''}</p>
          <Markdown text={pick(d.instructionsEn as string, d.instructionsAr as string)} />
          <p className="text-xs text-slate-500">{[(d.kinds as string[] | undefined)?.join(', '), qs ? `${L(`${qs} question(s)`, arCount(qs, AR_NOUN.question))}` : '', d.gradingMode as string].filter(Boolean).join(' · ')}</p>
        </div>
      )
      break
    }
    default:
      body = <p className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 p-3 text-xs text-slate-500"><Hourglass className="h-4 w-4" /> {block.type} — {t('cur.coming')}</p>
  }
  const canExpand = !['LINK', 'H5P', 'HTML', 'QUIZ', 'ASSIGNMENT'].includes(block.type) && !(block.type === 'TOOL' && d.mode !== 'INLINE') && !(block.type === 'FILE' && ((d.media as { format?: string } | undefined)?.format ?? d.mediaFormat) !== 'pdf')
  const btn = 'inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'

  if (full) {
    return (
      <div ref={box} className="fixed inset-0 z-[100] flex flex-col bg-white" role="dialog" aria-modal="true">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-2">
          <span className="truncate font-semibold text-slate-800">{title}</span>
          <span className="flex items-center gap-1">
            {ZOOM_TYPES.includes(block.type) && (
              <>
                <button type="button" className={btn} onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))} aria-label={L('Smaller', 'أصغر')}><ZoomOut className="h-4 w-4" /></button>
                <span className="w-12 text-center text-xs text-slate-500">{Math.round(zoom * 100)}%</span>
                <button type="button" className={btn} onClick={() => setZoom((z) => Math.min(3, z + 0.25))} aria-label={L('Bigger', 'أكبر')}><ZoomIn className="h-4 w-4" /></button>
              </>
            )}
            <button type="button" className={btn} onClick={close} aria-label={L('Close', 'اقفل')}><X className="h-4 w-4" /></button>
          </span>
        </div>
        <div className={`flex-1 overflow-auto p-4 ${fill ? 'flex' : ''}`}>
          <div className={fill ? 'flex-1' : 'mx-auto max-w-5xl text-base'} style={ZOOM_TYPES.includes(block.type) ? { zoom } : undefined}><div className={`relative ${fill ? 'h-full' : ''}`}>{body}{watermark && !d.protected && <Watermark text={watermark} moving={FILL_TYPES.includes(block.type)} />}</div></div>
        </div>
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {(title && block.type !== 'LINK') || canExpand ? (
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-semibold text-slate-800">{block.type !== 'LINK' ? title : ''}</h3>
          {canExpand && <button type="button" className={btn} onClick={open} aria-label={L('Full screen', 'ملء الشاشة')} title={L('Full screen', 'ملء الشاشة')}><Maximize2 className="h-4 w-4" /></button>}
        </div>
      ) : null}
      <div className="relative">{body}{watermark && !d.protected && <Watermark text={watermark} moving={FILL_TYPES.includes(block.type)} />}</div>
    </div>
  )
}

/** Six phases 2: a lesson video file — counts the minutes really watched and resumes where the student stopped. */
function TrackedVideo({ src, blockId, groupId, className, onContextMenu }: { src: string; blockId: string; groupId?: string | null; className: string; onContextMenu: (e: React.MouseEvent) => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  useWatchReport(ref, blockId, groupId)
  return <video ref={ref} src={src} controls controlsList="nodownload noplaybackrate" disablePictureInPicture onContextMenu={onContextMenu} className={className} />
}
