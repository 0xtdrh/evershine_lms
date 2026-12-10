'use client'
/**
 * S709 (owner 11/12): a square picture (1080×1080) of a certificate the family downloads and posts (Facebook / Instagram).
 * Drawn in the browser on a canvas — brand colours, the logo, the name, what it is for, the date and the QR (proof link).
 * Nothing is uploaded; only open (revealed, paid) certificates have it.
 */
import { useState } from 'react'
import { ImageDown, Loader2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export interface SquareData { title: string; studentName: string | null; course: string | null; number: string; issuedDate: string; qr: string | null }

const load = (src: string) => new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src })

/** Splits a line that is too wide into two (Arabic names can be long). */
function lines(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  if (ctx.measureText(text).width <= max) return [text]
  const words = text.split(' ')
  let a = ''
  for (const w of words) { if (ctx.measureText(`${a} ${w}`.trim()).width > max) break; a = `${a} ${w}`.trim() }
  return a ? [a, text.slice(a.length).trim()] : [text]
}

export async function drawSquare(d: SquareData): Promise<Blob | null> {
  const S = 1080
  const c = document.createElement('canvas'); c.width = S; c.height = S
  const ctx = c.getContext('2d')!
  const g = ctx.createLinearGradient(0, 0, S, S); g.addColorStop(0, '#0b1f4d'); g.addColorStop(1, '#1d4ed8')
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S)
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.roundRect(60, 60, S - 120, S - 120, 48); ctx.fill()
  ctx.strokeStyle = '#f59e0b'; ctx.lineWidth = 10; ctx.beginPath(); ctx.roundRect(84, 84, S - 168, S - 168, 36); ctx.stroke()
  await document.fonts?.ready
  try { const logo = await load('/brand/bglogo.png'); const h = 110, w = (logo.width / logo.height) * h; ctx.drawImage(logo, (S - w) / 2, 130, w, h) } catch { /* no logo = still fine */ }
  ctx.direction = 'rtl'; ctx.textAlign = 'center'; ctx.fillStyle = '#0b1f4d'
  ctx.font = 'bold 64px "Cairo", "Segoe UI", Tahoma, sans-serif'; ctx.fillText('🎉 شهادة', S / 2, 330)
  ctx.font = '40px "Cairo", "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#334155'
  for (const [i, l] of lines(ctx, d.title, S - 260).entries()) ctx.fillText(l, S / 2, 400 + i * 50)
  ctx.font = 'bold 76px "Cairo", "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#1d4ed8'
  for (const [i, l] of lines(ctx, d.studentName ?? '', S - 240).entries()) ctx.fillText(l, S / 2, 530 + i * 86)
  if (d.course) { ctx.font = '38px "Cairo", "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#475569'; ctx.fillText(d.course, S / 2, 690) }
  ctx.font = '30px "Segoe UI", Tahoma, sans-serif'; ctx.fillStyle = '#64748b'
  ctx.fillText(new Date(d.issuedDate).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }), S / 2, 750)
  if (d.qr) { try { const q = await load(d.qr); ctx.drawImage(q, S / 2 - 95, 780, 190, 190) } catch { /* no QR */ } }
  ctx.direction = 'ltr'; ctx.font = '24px monospace'; ctx.fillStyle = '#94a3b8'; ctx.fillText(d.number, S / 2, 1000)
  return await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/png'))
}

export function SquareButton({ data }: { data: SquareData }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      const blob = await drawSquare(data)
      if (!blob) throw new Error('no picture')
      const file = new File([blob], `${data.number}.png`, { type: 'image/png' })
      // a phone shares the picture straight to the apps; a computer downloads it
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: data.title }).catch(() => undefined)
      else { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
    } catch { notify.error(L('Could not make the picture', 'معرفتش أعمل الصورة')) }
    setBusy(false)
  }
  return (
    <button type="button" onClick={go} disabled={busy} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 text-sm">
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImageDown className="h-4 w-4" />}{L('Picture to post', 'صورة للنشر')}
    </button>
  )
}
