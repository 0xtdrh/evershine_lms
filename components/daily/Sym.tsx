'use client'

/** S1917: one symbol of a game — an emoji / a word as it is, or a picture of the library («img:<id>»); + the picture and the voice of the task. */
import { useEffect, useRef, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export const mediaUrl = (id: string) => `/api/public/daily/media/${id}`

export function Sym({ s, big }: { s: string; big?: boolean }) {
  if (!s.startsWith('img:')) return <>{s}</>
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={mediaUrl(s.slice(4))} alt={L('picture', 'صورة')} draggable={false} className={`inline-block rounded-lg object-contain align-middle ${big ? 'h-16 w-16' : 'h-10 w-10'}`} />
}

/** above the game: its picture and a big «listen» button (children who cannot read yet) */
export function GameIntro({ imageId, voiceId }: { imageId?: string | null; voiceId?: string | null }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [on, setOn] = useState(false)
  useEffect(() => { const a = audio.current; return () => { a?.pause() } }, [])
  if (!imageId && !voiceId) return null
  return (
    <div className="mb-3 space-y-2" data-testid="game-intro">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {imageId && <img src={mediaUrl(imageId)} alt="" className="mx-auto max-h-48 rounded-2xl object-contain" />}
      {voiceId && <>
        <audio ref={audio} src={mediaUrl(voiceId)} preload="none" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => setOn(false)} />
        <button type="button" onClick={() => { const a = audio.current; if (!a) return; if (on) a.pause(); else { a.currentTime = 0; void a.play().catch(() => setOn(false)) } }} data-testid="game-listen"
          className={`mx-auto flex min-h-14 items-center gap-2 rounded-2xl px-6 text-lg font-bold ${on ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-800'}`}><Volume2 className="h-6 w-6" />{L('Listen', 'اسمع')}</button>
      </>}
    </div>
  )
}
