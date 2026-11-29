'use client'

/**
 * S75 (owner 29/11): a lesson video with questions / notes / chapters inside it. Works with:
 * - the protected player (encrypted video: the layer sits inside its box, so it stays in full screen),
 * - an uploaded file (<video>; the browser's own full screen is off, the block's «full screen» is used instead),
 * - YouTube (driven through its embed messages: pause / play / jump / time; its own full screen is off).
 * Vimeo has no questions yet (shown as a plain video).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useWatchReport } from './useWatchReport'
import { ProtectedPlayer } from './ProtectedPlayer'
import { useVideoInteractions, videoCtlOf, type VideoCtl } from './VideoInteractions'
import { parseInteractive, stripInteractive, type StudentInteractive } from '@/lib/videos/interactive'
import type { Block } from '@/components/curriculum/BlockView'

export function InteractiveVideoBlock({ block, embed, groupId, fill }: { block: Block; embed: string | null; groupId?: string | null; fill: boolean }) {
  const { data: session } = useSession()
  const student = session?.user?.role === 'STUDENT'
  const d = block.data
  // the student gets it already stripped by the server; staff (editor / preview) strip it here
  const iv = useMemo<StudentInteractive | null>(() => {
    const raw = d.interactive as Record<string, unknown> | undefined
    if (!raw) return null
    if (Array.isArray(raw.items) && (raw.items as Record<string, unknown>[]).every((i) => !('accepted' in i) && !('explainEn' in i))) return raw as unknown as StudentInteractive
    const p = parseInteractive(raw)
    return p ? stripInteractive(p) : null
  }, [d.interactive])
  const [ctl, setCtl] = useState<VideoCtl | null>(null)
  const onVideo = useCallback((v: HTMLVideoElement | null) => setCtl(videoCtlOf(v)), [])
  const ref = d.videoRef as { g?: string; s?: string } | undefined
  const yt = !d.protected && !d.mediaUrl && embed && /youtube(-nocookie)?\.com\/embed\//.test(embed) ? embed : null

  const { overlay, panel } = useVideoInteractions({ ctl, data: iv ?? { noSkip: false, showScore: false, items: [] }, blockId: block.id, groupId, student })
  if (!iv) return null

  let player: React.ReactNode
  if (d.protected) player = <ProtectedPlayer blockId={block.id} g={ref?.g} s={ref?.s} groupId={groupId} onVideo={onVideo} overlay={overlay} />
  else if (d.mediaUrl) player = <FileVideo src={d.mediaUrl as string} blockId={block.id} groupId={groupId} onVideo={onVideo} overlay={overlay} fill={fill} />
  else if (yt) player = <YouTubeVideo src={yt} onCtl={setCtl} overlay={overlay} fill={fill} title={block.titleEn ?? 'video'} />
  else player = <div className={`overflow-hidden rounded-lg ${fill ? 'h-full w-full' : 'aspect-video w-full max-w-3xl'}`}><iframe src={embed!} className="h-full w-full" allow="encrypted-media; fullscreen" allowFullScreen title={block.titleEn || 'video'} /></div>
  return <div className={`space-y-2 ${fill ? 'h-full' : ''}`}>{player}{(d.protected || d.mediaUrl || yt) && <div className="max-w-3xl">{panel}</div>}</div>
}

function FileVideo({ src, blockId, groupId, onVideo, overlay, fill }: { src: string; blockId: string; groupId?: string | null; onVideo: (v: HTMLVideoElement | null) => void; overlay: React.ReactNode; fill: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useWatchReport(ref, blockId, groupId)
  useEffect(() => { onVideo(ref.current); return () => onVideo(null) }, [onVideo])
  return (
    <div className={`relative overflow-hidden rounded-lg bg-black ${fill ? 'h-full w-full' : 'w-full max-w-3xl'}`}>
      <video ref={ref} src={src} controls playsInline controlsList="nodownload noplaybackrate nofullscreen" disablePictureInPicture onContextMenu={(e) => e.preventDefault()} className="h-full w-full" />
      {overlay}
    </div>
  )
}

/** YouTube through its embed messages (no outside script): time, pause, play, jump. */
function YouTubeVideo({ src, onCtl, overlay, fill, title }: { src: string; onCtl: (c: VideoCtl | null) => void; overlay: React.ReactNode; fill: boolean; title: string }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const st = useRef({ time: 0, at: 0, duration: 0, state: -1 })
  const url = useMemo(() => `${src}${src.includes('?') ? '&' : '?'}enablejsapi=1&fs=0&playsinline=1&origin=${encodeURIComponent(typeof window !== 'undefined' ? window.location.origin : '')}`, [src])
  useEffect(() => {
    const post = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return
      let m: { event?: string; info?: { currentTime?: number; duration?: number; playerState?: number } | number } | null = null
      try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
      const info = m?.info
      if (info && typeof info === 'object') {
        if (typeof info.currentTime === 'number') { st.current.time = info.currentTime; st.current.at = performance.now() }
        if (typeof info.duration === 'number' && info.duration > 0) st.current.duration = info.duration
        if (typeof info.playerState === 'number') st.current.state = info.playerState
      } else if (m?.event === 'onStateChange' && typeof info === 'number') st.current.state = info
    }
    window.addEventListener('message', onMsg)
    const listen = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'tn', channel: 'widget' }), '*')
    const f = frame.current
    f?.addEventListener('load', listen)
    const again = setInterval(listen, 1500) // until the player answers
    const ctl: VideoCtl = {
      // between two time messages the time moves on by itself while playing
      time: () => st.current.state === 1 ? st.current.time + (performance.now() - st.current.at) / 1000 : st.current.time,
      duration: () => st.current.duration,
      paused: () => st.current.state !== 1,
      play: () => post('playVideo'),
      pause: () => { post('pauseVideo'); st.current.time = ctl.time(); st.current.at = performance.now(); st.current.state = 2 },
      seek: (t) => { post('seekTo', [t, true]); st.current.time = t; st.current.at = performance.now() },
    }
    onCtl(ctl)
    const stop = setTimeout(() => clearInterval(again), 15000)
    return () => { window.removeEventListener('message', onMsg); f?.removeEventListener('load', listen); clearInterval(again); clearTimeout(stop); onCtl(null) }
  }, [onCtl, url])
  return (
    <div className={`relative overflow-hidden rounded-lg bg-black ${fill ? 'h-full w-full' : 'aspect-video w-full max-w-3xl'}`}>
      <iframe ref={frame} src={url} className="h-full w-full" allow="encrypted-media" title={title} />
      {overlay}
    </div>
  )
}
