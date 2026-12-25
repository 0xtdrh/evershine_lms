'use client'

/**
 * S2776 (owner 25/12): «I solved today's puzzle» — a picture to share with NO name, photo, school or score of the child, and a
 * «try it» link (/a/puzzle). Who registers through it is a customer with the source «a shared puzzle».
 */
import { useRef, useState } from 'react'
import { Share2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export function PuzzleShare({ title, days }: { title: string; days?: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const link = typeof window === 'undefined' ? '' : `${window.location.origin}/a/puzzle`
  const words = L(`We solved today's TechNova puzzle 🧠 Can you? ${link}`, `حلّينا لغز TechNova بتاع النهارده 🧠 تقدر تحلّه؟ ${link}`)
  const share = async () => {
    if (busy || !ref.current) return
    setBusy(true)
    try {
      const { html2canvasSafe } = await import('@/lib/html2canvas-safe')
      const canvas = await html2canvasSafe(ref.current, { scale: 2, backgroundColor: '#ffffff' })
      const blob: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), 'image/png'))
      const file = blob && new File([blob], 'technova-puzzle.png', { type: 'image/png' })
      if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: words }).catch(() => undefined); return }
      if (blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'technova-puzzle.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000) }
      window.open(`https://wa.me/?text=${encodeURIComponent(words)}`, '_blank', 'noopener')
    } catch { notify.error(L('Could not make the picture — try again', 'ماعرفناش نعمل الصورة — جرّب تاني')) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-2" data-testid="puzzle-share">
      <div ref={ref} className="keep-light mx-auto max-w-xs space-y-2 rounded-3xl bg-gradient-to-br from-indigo-600 to-sky-500 p-5 text-center text-white">
        <p className="text-4xl">🧠✨</p>
        <p className="text-xl font-extrabold">{L("I solved today's puzzle!", 'حلّيت لغز النهارده!')}</p>
        <p className="text-sm opacity-90">«{title}»</p>
        {!!days && days > 1 && <p className="text-sm font-bold">🔥 {L(`${days} days in a row`, `${days} يوم ورا بعض`)}</p>}
        <p className="rounded-xl bg-white/20 px-2 py-1 text-xs">{L('Try it too — TechNova brain gym', 'جرّبه انت كمان — جيم المخ من TechNova')}</p>
      </div>
      <button type="button" disabled={busy} onClick={share} className="mx-auto flex min-h-11 items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-5 text-sm font-bold text-emerald-800 disabled:opacity-60" data-testid="puzzle-share-btn"><Share2 className="h-4 w-4" />{busy ? L('One moment…', 'لحظة…') : L('Share it (without your name)', 'شاركه (من غير اسمك)')}</button>
    </div>
  )
}
