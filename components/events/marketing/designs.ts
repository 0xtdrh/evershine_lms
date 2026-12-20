/**
 * S1268: the event's designs, drawn on the phone itself (the browser shapes the Arabic) in TechNova's fixed identity: a square
 * post, a story, A4, A5 and a roll-up. Never a price. The QR goes to the channel's own link.
 */
import QRCode from 'qrcode'

export type Shape = 'SQUARE' | 'STORY' | 'A4' | 'A5' | 'ROLLUP'
export const SHAPES: Record<Shape, { w: number; h: number; en: string; ar: string; hint: string }> = {
  SQUARE: { w: 1080, h: 1080, en: 'Post', ar: 'بوست', hint: '1080 × 1080' },
  STORY: { w: 1080, h: 1920, en: 'Story', ar: 'ستوري', hint: '1080 × 1920' },
  A4: { w: 1654, h: 2339, en: 'A4 poster', ar: 'بوستر A4', hint: 'A4' },
  A5: { w: 1240, h: 1754, en: 'A5 flyer', ar: 'فلاير A5', hint: 'A5' },
  ROLLUP: { w: 1700, h: 4000, en: 'Roll-up', ar: 'رول أب', hint: '85 × 200 cm' },
}
export interface Design {
  kind: string; icon: string; headline: string; when: string; place: string; ages: string
  /** «only 3 seats left», the early offer … */
  ribbon: string | null
  call: string; link: string | null; photo: string | null
  /** S1248: up to two partners beside our logo (no logo = its name on a line) */
  partners?: { name: string; logo: string | null }[]
  /** a family's own invitation: «Kero invites you» + the code */
  invite?: { line: string; code: string; offer: string | null } | null
}

const load = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src })
const COLORS: Record<string, [string, string, string]> = {
  WORKSHOP: ['#1e1b4b', '#4338ca', '#0891b2'], CAMP: ['#064e3b', '#059669', '#0891b2'], COMPETITION: ['#4c0519', '#be123c', '#7c3aed'], OPEN_DAY: ['#172554', '#2563eb', '#0891b2'],
  TRIP: ['#083344', '#0e7490', '#059669'], TALK: ['#1e293b', '#4338ca', '#6d28d9'], ONLINE: ['#2e1065', '#6d28d9', '#2563eb'],
}

/** Words on lines that fit the width; the last line ends with … when there is more. */
function wrap(c: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const out: string[] = []
  for (const w of text.split(/\s+/)) {
    const last = out[out.length - 1]
    if (last !== undefined && c.measureText(`${last} ${w}`).width <= width) out[out.length - 1] = `${last} ${w}`
    else out.push(w)
  }
  if (out.length > max) { out.length = max; out[max - 1] += '…' }
  return out
}

/** Draws one design; `scale` < 1 makes a light preview of the same picture. */
export async function drawDesign(d: Design, shape: Shape, rtl: boolean, scale = 1): Promise<HTMLCanvasElement> {
  const { w: W, h: H } = SHAPES[shape]
  const cv = document.createElement('canvas')
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale)
  const c = cv.getContext('2d')!
  c.scale(scale, scale)
  await document.fonts?.ready
  const family = getComputedStyle(document.body).fontFamily || 'Tahoma, Arial, sans-serif'
  const u = W / 1080
  const font = (size: number, bold = true) => { c.font = `${bold ? 800 : 500} ${Math.round(size * u)}px ${family}` }
  const tall = H / W > 1.3, mid = W / 2, pad = 64 * u, inner = W - pad * 2
  const theirs = (await Promise.all((d.partners ?? []).map(async (p) => ({ name: p.name, pic: p.logo ? await load(p.logo).catch(() => null) : null }))))
  const [photo, logo, qr] = await Promise.all([
    d.photo ? load(d.photo).catch(() => null) : null, load('/brand/bglogo.png').catch(() => null),
    d.link ? QRCode.toDataURL(d.link, { margin: 1, width: 600, errorCorrectionLevel: 'M' }).then(load).catch(() => null) : null,
  ])

  const [a, b, e] = COLORS[d.kind] ?? COLORS.WORKSHOP
  const bg = c.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, a); bg.addColorStop(0.6, b); bg.addColorStop(1, e)
  c.fillStyle = bg; c.fillRect(0, 0, W, H)
  // quiet circles so the plain part is not empty
  c.globalAlpha = 0.08; c.fillStyle = '#fff'
  for (const [x, y, r] of [[0.9, 0.12, 0.3], [0.05, 0.5, 0.22], [0.85, 0.75, 0.35]]) { c.beginPath(); c.arc(W * x, H * y, W * r, 0, Math.PI * 2); c.fill() }
  c.globalAlpha = 1

  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.direction = rtl ? 'rtl' : 'ltr'
  // ── the top: logo on white, what it is
  const logoH = (tall ? 130 : 96) * u
  let y = (tall ? (shape === 'STORY' ? 130 : 90) : 44) * u
  if (logo) {
    // the file has a wide empty margin: draw only the mark itself
    const k = logo.width / 500, lw = (256 / 172) * logoH
    // a partner's logo keeps its own shape, never wider than twice its height
    const pics = theirs.filter((p) => p.pic).map((p) => { const s = Math.min(logoH / p.pic!.height, (logoH * 2) / p.pic!.width); return { pic: p.pic!, w: p.pic!.width * s, h: p.pic!.height * s } })
    const gap = 40 * u, all = lw + pics.reduce((s, p) => s + p.w + gap, 0)
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(mid - all / 2 - 28 * u, y, all + 56 * u, logoH + 20 * u, 28 * u); c.fill()
    let x = mid - all / 2
    c.drawImage(logo, 123 * k, 173 * k, 256 * k, 172 * k, x, y + 10 * u, lw, logoH)
    x += lw
    for (const p of pics) {
      c.fillStyle = '#cbd5e1'; c.fillRect(x + gap / 2 - u, y + 24 * u, 2 * u, logoH - 28 * u)
      c.drawImage(p.pic, x + gap, y + 10 * u + (logoH - p.h) / 2, p.w, p.h); x += gap + p.w
    }
  }
  y += logoH + (tall ? 80 : 40) * u

  // ── the bottom part is measured first, so the photo takes exactly what is left
  const facts = [`📅 ${d.when}`, d.place && `📍 ${d.place}`, d.ages && `👧👦 ${d.ages}`, theirs.length > 0 && `🤝 ${theirs.map((p) => p.name).join(rtl ? ' و' : ' & ')}`].filter(Boolean) as string[]
  const factSize = tall ? 44 : 34, factStep = (tall ? 70 : 50) * u
  const qrSize = qr ? (tall ? 250 : 180) * u : 0
  const foot = (qr ? qrSize + 44 * u : 110 * u) + (shape === 'STORY' ? 150 : tall ? 70 : 34) * u
  const ribbonH = d.ribbon ? (tall ? 96 : 70) * u : 0
  font(tall ? 92 : 68)
  const head = wrap(c, d.headline, inner, 3)
  const headStep = (tall ? 112 : 80) * u
  const inviteH = d.invite ? (tall ? 170 : 108) * u : 0
  const fixed = head.length * headStep + facts.length * factStep + ribbonH + inviteH + (tall ? 130 : 60) * u
  const room = H - y - foot - fixed

  if (d.invite) {
    c.fillStyle = '#fde047'; font(tall ? 54 : 40); c.fillText(d.invite.line, mid, y + 44 * u)
    c.fillStyle = '#fff'; font(tall ? 38 : 28, false); c.fillText(d.invite.offer ?? '', mid, y + (tall ? 106 : 84) * u)
    y += inviteH
  }
  if (photo && room > 160 * u) {
    const ph = Math.min(room, inner * 1.05), r = Math.max(inner / photo.width, ph / photo.height)
    c.save(); c.beginPath(); c.roundRect(pad, y, inner, ph - 24 * u, 44 * u); c.clip()
    c.drawImage(photo, pad + (inner - photo.width * r) / 2, y + (ph - photo.height * r) / 2, photo.width * r, photo.height * r); c.restore()
    c.strokeStyle = '#fff'; c.lineWidth = 8 * u; c.beginPath(); c.roundRect(pad, y, inner, ph - 24 * u, 44 * u); c.stroke()
    y += ph + Math.max(0, room - ph) / 2
  } else if (room > 120 * u) {
    const s = Math.min(room * 0.72, (tall ? 420 : 200) * u)
    c.font = `${Math.round(s)}px ${family}`; c.fillStyle = '#fff'; c.fillText(d.icon, mid, y + room / 2 + s * 0.35)
    y += room
  } else y += Math.max(0, room)

  // ── the words
  y += (tall ? 90 : 62) * u
  c.fillStyle = '#fff'; font(tall ? 92 : 68)
  for (const l of head) { c.fillText(l, mid, y); y += headStep }
  y -= (tall ? 20 : 18) * u
  c.fillStyle = '#e0e7ff'; font(factSize)
  for (const f of facts) {
    let size = factSize
    while (c.measureText(f).width > inner && size > 20) { size -= 2; font(size) }
    c.fillText(f, mid, y); font(factSize); y += factStep
  }
  if (d.ribbon) {
    font(tall ? 48 : 36)
    const rw = Math.min(inner, c.measureText(d.ribbon).width + 80 * u)
    c.fillStyle = '#facc15'; c.beginPath(); c.roundRect(mid - rw / 2, y - 26 * u, rw, ribbonH - 8 * u, 40 * u); c.fill()
    c.fillStyle = '#422006'; c.fillText(d.ribbon, mid, y - 26 * u + (ribbonH - 8 * u) / 2 + (tall ? 17 : 13) * u, inner - 40 * u)
  }

  // ── the foot: QR + what to do
  const fy = H - foot
  if (qr) {
    c.fillStyle = '#fff'; c.beginPath(); c.roundRect(pad, fy, inner, qrSize + 36 * u, 36 * u); c.fill()
    const qx = rtl ? W - pad - 18 * u - qrSize : pad + 18 * u
    c.drawImage(qr, qx, fy + 18 * u, qrSize, qrSize)
    const cx = rtl ? pad + (inner - qrSize - 18 * u) / 2 : pad + qrSize + 18 * u + (inner - qrSize - 18 * u) / 2
    const room2 = inner - qrSize - 70 * u
    c.fillStyle = a; font(tall ? 56 : 42); c.fillText(d.call, cx, fy + qrSize * 0.45, room2)
    c.fillStyle = '#475569'; font(tall ? 34 : 26, false)
    c.direction = 'ltr'; c.fillText(d.invite ? d.invite.code : d.link!.replace(/^https?:\/\//, ''), cx, fy + qrSize * 0.78, room2); c.direction = rtl ? 'rtl' : 'ltr'
  } else {
    c.fillStyle = '#fff'; font(tall ? 60 : 46); c.fillText(d.call, mid, fy + 70 * u, inner)
  }
  return cv
}

export const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob>((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('image'))), 'image/png'))
