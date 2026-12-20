/** S1331 (8): the certificate as a picture to post — square, or tall for a story. Drawn on the phone itself (the browser shapes the Arabic). */

export interface ShareCard { name: string; title: string; event: string; date: string; line: string; color: string }

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })

/** Words on lines that fit the width. */
function lines(c: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = []
  for (const w of text.split(/\s+/)) {
    const last = out[out.length - 1]
    if (last !== undefined && c.measureText(`${last} ${w}`).width <= width) out[out.length - 1] = `${last} ${w}`
    else out.push(w)
  }
  return out.slice(0, max)
}

export async function drawCard(v: ShareCard, shape: 'SQUARE' | 'STORY', rtl: boolean): Promise<Blob> {
  const W = 1080, H = shape === 'STORY' ? 1920 : 1080
  const cv = document.createElement('canvas')
  cv.width = W; cv.height = H
  const c = cv.getContext('2d')!
  await document.fonts?.ready
  const family = getComputedStyle(document.body).fontFamily || 'Tahoma, Arial, sans-serif'
  const font = (size: number, bold = true) => `${bold ? 800 : 500} ${size}px ${family}`
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1e1b4b'); bg.addColorStop(0.6, '#4338ca'); bg.addColorStop(1, '#0891b2')
  c.fillStyle = bg; c.fillRect(0, 0, W, H)
  // confetti: always the same places for the same name
  let seed = [...v.name].reduce((s, x) => s + x.charCodeAt(0), 7)
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  c.globalAlpha = 0.75
  for (let i = 0; i < 60; i++) {
    c.fillStyle = ['#facc15', '#f472b6', '#34d399', '#60a5fa', '#fb923c'][i % 5]
    c.save(); c.translate(rnd() * W, rnd() * H); c.rotate(rnd() * 3); c.fillRect(-8, -4, 16, 8); c.restore()
  }
  c.globalAlpha = 1
  const pad = 70, boxTop = shape === 'STORY' ? 330 : 70, boxH = shape === 'STORY' ? 1260 : 940
  c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(pad, boxTop, W - pad * 2, boxH, 56); c.fill()
  c.textAlign = 'center'; c.direction = rtl ? 'rtl' : 'ltr'
  const mid = W / 2
  let y = boxTop + 35
  try { const logo = await load('/brand/bglogo.png'); const h = 230, w = (logo.width / logo.height) * h; c.drawImage(logo, mid - w / 2, y, w, h) } catch { /* the name on the stamp is enough */ }
  y += shape === 'STORY' ? 310 : 255
  c.fillStyle = '#64748b'; c.font = font(38, false); c.fillText(rtl ? 'شهادة مشاركة' : 'Certificate of participation', mid, y)
  y += shape === 'STORY' ? 150 : 115
  c.fillStyle = '#1e1b4b'
  let size = 104
  do { c.font = font(size); size -= 6 } while (c.measureText(v.name).width > W - pad * 2 - 100 && size > 40)
  c.fillText(v.name, mid, y)
  y += 90; c.fillStyle = v.color; c.font = font(44); c.fillText(`⭐ ${v.title}`, mid, y)
  y += shape === 'STORY' ? 130 : 95
  c.fillStyle = '#0f172a'; c.font = font(48)
  for (const l of lines(c, v.event, W - pad * 2 - 120, 2)) { c.fillText(l, mid, y); y += 64 }
  c.fillStyle = '#64748b'; c.font = font(34, false); c.fillText(v.date, mid, y + 6)
  if (shape === 'STORY') {
    y += 110; c.fillStyle = '#334155'; c.font = font(40, false)
    for (const l of lines(c, v.line, W - pad * 2 - 140, 3)) { c.fillText(l, mid, y); y += 58 }
  }
  // the stamp in the corner
  c.save()
  c.translate(W - pad - 150, boxTop + boxH - 130); c.rotate(-0.2)
  c.strokeStyle = v.color; c.fillStyle = v.color; c.globalAlpha = 0.85
  c.lineWidth = 8; c.beginPath(); c.arc(0, 0, 92, 0, Math.PI * 2); c.stroke()
  c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 76, 0, Math.PI * 2); c.stroke()
  c.direction = 'ltr'; c.font = font(26); c.fillText('TechNova', 0, 10)
  c.restore()
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/png'))
}

/** The phone's share sheet when it takes pictures, else the picture is saved. */
export async function shareOrSave(blob: Blob, name: string): Promise<'SHARED' | 'SAVED'> {
  const file = new File([blob], name, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return 'SHARED' } catch (e) { if ((e as Error).name === 'AbortError') return 'SHARED' }
  }
  savePicture(blob, name)
  return 'SAVED'
}
/** Straight to the downloads, never the share window. */
export function savePicture(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}
/** This phone / computer can send a picture to another app. */
export const canSharePicture = () => typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [new File([''], 'x.png', { type: 'image/png' })] })
