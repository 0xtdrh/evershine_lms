'use client'

/** A person's photo that falls back to an icon when the picture is missing or does not load (9/12: broken photos). */
import { useState } from 'react'
import type { LucideIcon } from 'lucide-react'
import { UserRound } from 'lucide-react'

export function FacePhoto({ src, size = 'h-12 w-12', icon: Icon = UserRound, tint = 'bg-slate-100 text-slate-400' }: { src?: string | null; size?: string; icon?: LucideIcon; tint?: string }) {
  const [broken, setBroken] = useState(false)
  if (src && !broken) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" onError={() => setBroken(true)} className={`${size} shrink-0 rounded-xl object-cover`} />
  }
  return <span className={`flex ${size} shrink-0 items-center justify-center rounded-xl ${tint}`}><Icon className="h-1/2 w-1/2" aria-hidden /></span>
}
