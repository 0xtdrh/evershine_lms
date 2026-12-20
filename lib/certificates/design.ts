/**
 * 9-ب batch 3 (10/12) — certificate DESIGN, pure (tests: tests/certificates-batch3.test.ts).
 *
 * Owner 10/12: a design per track / course / level / branch (organised, no mistakes) · one, two or three signatures ·
 * the back is optional and its design is controlled too · Arabic only, English only, or both · easy printing.
 *
 * - A template has a TYPE (or every type), a SCOPE (company / branch / track / course / level), a LANGUAGE, up to 3
 *   signatures, a FRONT (background + fields) and an optional BACK (background + its own fields).
 * - `pickTemplate`: the most specific scope wins (level > course > track > branch > company), a template of the same
 *   certificate type wins over «every type», then the default. Two templates for the same scope + type = a clash the
 *   designer refuses (`clashes`), so the choice is never a coin toss.
 * - Positions are in % of the page (x, y = the anchor point), so the same layout prints on any size.
 */

import { certTitleIn, levelNameIn } from './title'

export const FIELD_KEYS = [
  'studentName', 'studentNameAr', 'studentNameEn', 'title', 'courseName', 'levelName', 'trackName', 'campusName',
  'issueDate', 'certificateId', 'qrCode', 'finalScore', 'signature1', 'signature2', 'signature3', 'text',
  'partnerLine', // S1129: «in cooperation with <school>» — empty at our own branch
] as const
export type FieldKey = (typeof FIELD_KEYS)[number]

export const FIELD_LABELS: Record<FieldKey, [string, string]> = {
  studentName: ['Student name (by language)', 'اسم الطالب (حسب اللغة)'],
  studentNameAr: ['Student name — Arabic', 'اسم الطالب — عربي'],
  studentNameEn: ['Student name — English', 'اسم الطالب — إنجليزي'],
  title: ['Certificate title', 'عنوان الشهادة'],
  courseName: ['Course', 'الكورس'],
  levelName: ['Level', 'الليفل'],
  trackName: ['Track', 'المسار'],
  campusName: ['Branch / place', 'الفرع / المكان'],
  issueDate: ['Issue date', 'تاريخ الإصدار'],
  certificateId: ['Certificate number', 'رقم الشهادة'],
  qrCode: ['QR code', 'كود QR'],
  finalScore: ['Final score', 'الدرجة النهائية'],
  signature1: ['Signature 1', 'التوقيع 1'],
  signature2: ['Signature 2', 'التوقيع 2'],
  signature3: ['Signature 3', 'التوقيع 3'],
  text: ['Free text', 'نص حر'],
  partnerLine: ['«In cooperation with» the partner', '«بالتعاون مع» الشريك'],
}

/**
 * S890 (owner 13/12): Arabic only · English only · TWO = two separate certificates (an Arabic copy and an English copy,
 * the same number) · BOTH = the two languages on the same certificate.
 */
export type Lang = 'AR' | 'EN' | 'BOTH' | 'TWO'
export const LANGS: Lang[] = ['AR', 'EN', 'TWO', 'BOTH']
export const LANG_LABELS: Record<Lang, [string, string]> = {
  AR: ['Arabic only', 'عربي بس'],
  EN: ['English only', 'إنجليزي بس'],
  TWO: ['Two certificates (Arabic + English)', 'شهادتين (عربي + إنجليزي)'],
  BOTH: ['Arabic + English on one certificate', 'عربي + إنجليزي في نفس الشهادة'],
}

export interface LayoutItem {
  key: FieldKey
  x: number // 0-100 % of the width (anchor)
  y: number // 0-100 % of the height (anchor)
  /** text size in % of the page height (prints the same on any size); QR / signature = box size in % of the height */
  size: number
  color: string
  align: 'left' | 'center' | 'right'
  bold: boolean
  /** free text (key «text»), may hold {name} {course} {level} {date} */
  text?: string
}

export interface Signature { name: string; title: string; imageUrl?: string | null }

export interface Side {
  backgroundUrl: string | null
  /** language TWO: the picture of the English copy (none = the same picture as the Arabic one) */
  backgroundUrlEn?: string | null
  layout: LayoutItem[]
}

export interface TemplateDesign {
  language: Lang
  /** null = every certificate type */
  certType: string | null
  scopeType: 'COMPANY' | 'CAMPUS' | 'TRACK' | 'COURSE' | 'LEVEL'
  scopeId: string | null
  orientation: 'landscape' | 'portrait'
  signatures: Signature[]
  front: Side
  back: Side | null
}

const clamp = (n: unknown, lo: number, hi: number, d: number) => {
  const v = Number(n)
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d
}
const color = (c: unknown) => (typeof c === 'string' && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(c) ? c : '#1e293b')
const safeUrl = (u: unknown): string | null => {
  const s = typeof u === 'string' ? u.trim() : ''
  if (/^\/api\/certificate-assets\/[a-z0-9]{10,40}$/.test(s)) return s // our own stored image
  // old templates live on our Cloudinary; nothing else (a design must never load pictures from a stranger's site)
  return /^https:\/\/res\.cloudinary\.com\/[^\s"'<>]+$/.test(s) && s.length <= 500 ? s : null
}

export function cleanLayout(raw: unknown): LayoutItem[] {
  if (!Array.isArray(raw)) return []
  const out: LayoutItem[] = []
  for (const x of raw.slice(0, 40)) {
    if (!x || typeof x !== 'object') continue
    const r = x as Record<string, unknown>
    // old layouts: fontSizePx on a 1131-px-high page → % of the height
    const key = (r.key === 'certificateId' || FIELD_KEYS.includes(r.key as FieldKey) ? r.key : null) as FieldKey | null
    if (!key) continue
    const size = r.size != null ? clamp(r.size, 0.5, 40, 3) : clamp((Number(r.fontSizePx) || 34) / 11.31, 0.5, 40, 3)
    out.push({
      key, x: clamp(r.x, 0, 100, 50), y: clamp(r.y, 0, 100, 50), size, color: color(r.color),
      align: r.align === 'left' || r.align === 'right' ? r.align : 'center', bold: !!r.bold,
      ...(key === 'text' ? { text: String(r.text ?? '').slice(0, 300) } : {}),
    })
  }
  return out
}

export function cleanSignatures(raw: unknown): Signature[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 3).map((x) => {
    const r = (x ?? {}) as Record<string, unknown>
    return { name: String(r.name ?? '').trim().slice(0, 80), title: String(r.title ?? '').trim().slice(0, 80), imageUrl: safeUrl(r.imageUrl) }
  }).filter((s) => s.name || s.imageUrl)
}

export function cleanSide(raw: unknown): Side | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const en = safeUrl(r.backgroundUrlEn)
  return { backgroundUrl: safeUrl(r.backgroundUrl), ...(en ? { backgroundUrlEn: en } : {}), layout: cleanLayout(r.layout) }
}

/** What the designer may save. Problems come back as [en, ar] (nothing saved when any). */
export function checkDesign(d: TemplateDesign): [string, string][] {
  const p: [string, string][] = []
  if (!d.front.backgroundUrl) p.push(['Upload the front design', 'ارفع تصميم الوش'])
  const keys = d.front.layout.map((f) => f.key)
  if (!keys.some((k) => k.startsWith('studentName'))) p.push(['The front needs the student name', 'الوش لازم يكون فيه اسم الطالب'])
  if (!keys.includes('certificateId') && !keys.includes('qrCode') && !(d.back?.layout ?? []).some((f) => f.key === 'qrCode' || f.key === 'certificateId'))
    p.push(['Put the number or the QR on one side (so it can be checked)', 'حط رقم الشهادة أو الـ QR على وش من الاتنين (علشان تتأكد)'])
  const sigUsed = [...d.front.layout, ...(d.back?.layout ?? [])].filter((f) => f.key.startsWith('signature')).map((f) => Number(f.key.slice(-1)))
  for (const n of sigUsed) if (!d.signatures[n - 1]) p.push([`Signature ${n} is placed but not filled in`, `التوقيع ${n} متحط في التصميم بس مش متكتب`])
  if (d.back && !d.back.backgroundUrl && !d.back.layout.length) p.push(['The back is on but empty — upload it or switch it off', 'الضهر شغال بس فاضي — ارفعه أو اقفله'])
  if (d.scopeType !== 'COMPANY' && !d.scopeId) p.push(['Pick which branch / track / course / level', 'اختار أنهي فرع / مسار / كورس / ليفل'])
  return p
}

// ── the certificates that come out of one design ─────────────────────────────────────────────────────────────

/** One design per printed copy: TWO gives an Arabic copy then an English copy, every other language gives itself. */
export function copiesOf(d: TemplateDesign): TemplateDesign[] {
  if (d.language !== 'TWO') return [d]
  const en = (s: Side): Side => ({ ...s, backgroundUrl: s.backgroundUrlEn || s.backgroundUrl })
  return [{ ...d, language: 'AR' }, { ...d, language: 'EN', front: en(d.front), back: d.back ? en(d.back) : null }]
}

/** The same design in another language (the print page lets the team choose for one print). */
export const inLanguage = (d: TemplateDesign, lang: Lang | null): TemplateDesign => (lang ? { ...d, language: lang } : d)

/** No design saved for a certificate → a clean built-in frame in the language of the settings. */
export function plainDesign(lang: Lang): TemplateDesign {
  return {
    language: lang, certType: null, scopeType: 'COMPANY', scopeId: null, orientation: 'landscape', signatures: [],
    front: { backgroundUrl: null, layout: starterLayout(lang, 0) }, back: null,
  }
}

// ── which template prints a certificate ──────────────────────────────────────────────────────────────────────

export interface TemplateRow { id: string; isDefault: boolean; design: Pick<TemplateDesign, 'certType' | 'scopeType' | 'scopeId'> }
export interface CertPlace { type: string; campusId?: string | null; trackId?: string | null; courseId?: string | null; levelId?: string | null }

const RANK: Record<TemplateDesign['scopeType'], number> = { LEVEL: 5, COURSE: 4, TRACK: 3, CAMPUS: 2, COMPANY: 1 }

function scopeMatches(t: TemplateRow['design'], p: CertPlace) {
  switch (t.scopeType) {
    case 'COMPANY': return true
    case 'CAMPUS': return !!t.scopeId && t.scopeId === p.campusId
    case 'TRACK': return !!t.scopeId && t.scopeId === p.trackId
    case 'COURSE': return !!t.scopeId && t.scopeId === p.courseId
    case 'LEVEL': return !!t.scopeId && t.scopeId === p.levelId
  }
}

/** The template a certificate prints with, and why (shown in «which design will print», S681). */
export function pickTemplate<T extends TemplateRow>(templates: T[], p: CertPlace): { template: T | null; why: string } {
  let best: T | null = null
  let score = -1
  for (const t of templates) {
    if (t.design.certType && t.design.certType !== p.type) continue
    if (!scopeMatches(t.design, p)) continue
    const s = RANK[t.design.scopeType] * 10 + (t.design.certType ? 5 : 0) + (t.isDefault ? 1 : 0)
    if (s > score) { score = s; best = t }
  }
  if (best) return { template: best, why: `${best.design.scopeType}${best.design.certType ? `+${best.design.certType}` : ''}` }
  const def = templates.find((t) => t.isDefault) ?? null
  return { template: def, why: def ? 'DEFAULT' : 'NONE' }
}

/** Two templates for exactly the same scope + type → the second is refused (so the choice is never random). */
export function clashes(templates: TemplateRow[], d: Pick<TemplateDesign, 'certType' | 'scopeType' | 'scopeId'>, selfId?: string): TemplateRow | null {
  return templates.find((t) => t.id !== selfId && t.design.scopeType === d.scopeType && (t.design.scopeId ?? null) === (d.scopeId ?? null) && (t.design.certType ?? null) === (d.certType ?? null)) ?? null
}

// ── the words printed ────────────────────────────────────────────────────────────────────────────────────────

export interface PrintData {
  number: string
  title: string
  nameAr: string | null
  nameEn: string
  course: string | null
  level: string | null
  track: string | null
  campus: string | null
  /** S1129: the partner body of the place the child learned at (null = TechNova's own branch) */
  partner?: string | null
  issuedOn: string // YYYY-MM-DD
  finalScore: number | null
}

const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function dateText(ymd: string, lang: Lang): string {
  const [y, m, d] = ymd.split('-').map(Number)
  if (!y || !m || !d) return ymd
  const ar = `${d} ${MONTHS_AR[m - 1]} ${y}`
  const en = `${d} ${MONTHS_EN[m - 1]} ${y}`
  return lang === 'AR' ? ar : lang === 'EN' ? en : `${en} · ${ar}`
}

/** Free text may hold both languages: «We certify that || نشهد أن» → each copy takes its side. */
function freeParts(free: string): { ar: string; en: string } {
  const parts = free.split('||').map((p) => p.trim()).filter(Boolean)
  const ar = parts.find((p) => /[\u0600-\u06FF]/.test(p))
  const en = parts.find((p) => !/[\u0600-\u06FF]/.test(p))
  return { ar: ar ?? en ?? '', en: en ?? ar ?? '' }
}
const uniq = (a: string[]) => [...new Set(a.filter(Boolean))]

/** The text of one field (signatures and the QR are drawn, not written: they return ''). */
export function fieldText(key: FieldKey, d: PrintData, lang: Lang, free?: string): string {
  const name = lang === 'AR' ? d.nameAr || d.nameEn : lang === 'EN' ? d.nameEn : [d.nameEn, d.nameAr].filter(Boolean).join(' — ')
  const level = !d.level ? '' : lang === 'AR' ? levelNameIn(d.level, 'ar') : lang === 'EN' ? levelNameIn(d.level, 'en') : uniq([levelNameIn(d.level, 'en'), levelNameIn(d.level, 'ar')]).join(' · ')
  switch (key) {
    case 'studentName': return name
    case 'studentNameAr': return d.nameAr || d.nameEn
    case 'studentNameEn': return d.nameEn
    case 'title': return lang === 'AR' ? certTitleIn(d.title, 'ar') : lang === 'EN' ? certTitleIn(d.title, 'en') : uniq([certTitleIn(d.title, 'ar'), certTitleIn(d.title, 'en')]).join(' · ')
    case 'courseName': return d.course ?? ''
    case 'levelName': return level
    case 'trackName': return d.track ?? ''
    case 'campusName': return d.campus ?? ''
    case 'partnerLine': return !d.partner ? '' : lang === 'AR' ? `بالتعاون مع ${d.partner}` : lang === 'EN' ? `In cooperation with ${d.partner}` : `In cooperation with ${d.partner} · بالتعاون مع ${d.partner}`
    case 'issueDate': return dateText(d.issuedOn, lang)
    case 'certificateId': return d.number
    case 'finalScore': return d.finalScore != null ? `${Math.round(d.finalScore)}%` : ''
    case 'text': {
      const f = String(free ?? '')
      const p = f.includes('||') ? freeParts(f) : null
      return (p ? (lang === 'AR' ? p.ar : lang === 'EN' ? p.en : uniq([p.ar, p.en]).join(' · ')) : f)
        .split('{name}').join(name).split('{course}').join(d.course ?? '').split('{level}').join(level)
        .split('{date}').join(dateText(d.issuedOn, lang)).split('{number}').join(d.number)
    }
    default: return ''
  }
}

/** The lines drawn: with both languages on one certificate, a title / free text takes two lines so it never runs off the page. */
export function fieldLines(key: FieldKey, d: PrintData, lang: Lang, free?: string): string[] {
  if ((lang === 'BOTH' || lang === 'TWO') && (key === 'title' || (key === 'text' && String(free ?? '').includes('||')))) {
    return uniq([fieldText(key, d, 'AR', free), fieldText(key, d, 'EN', free)])
  }
  const t = fieldText(key, d, lang, free)
  return t ? [t] : []
}

/** A ready-made layout for a new template (the owner can drag everything after). */
export function starterLayout(lang: Lang, signatures: number): LayoutItem[] {
  const base: LayoutItem[] = [
    { key: 'title', x: 50, y: 30, size: 4.2, color: '#1e3a8a', align: 'center', bold: true },
    { key: lang === 'AR' ? 'studentNameAr' : lang === 'EN' ? 'studentNameEn' : 'studentName', x: 50, y: 45, size: 5.5, color: '#0f172a', align: 'center', bold: true },
    { key: 'courseName', x: 50, y: 56, size: 3, color: '#334155', align: 'center', bold: false },
    { key: 'levelName', x: 50, y: 62, size: 2.6, color: '#475569', align: 'center', bold: false },
    { key: 'issueDate', x: 50, y: 69, size: 2.2, color: '#475569', align: 'center', bold: false },
    { key: 'partnerLine', x: 50, y: 74, size: 2, color: '#475569', align: 'center', bold: false },
    { key: 'qrCode', x: 90, y: 84, size: 14, color: '#000000', align: 'center', bold: false },
    { key: 'certificateId', x: 90, y: 94, size: 1.6, color: '#475569', align: 'center', bold: false },
  ]
  const xs = signatures === 1 ? [50] : signatures === 2 ? [30, 70] : [22, 50, 78]
  return [...base, ...xs.slice(0, signatures).map((x, i) => ({ key: `signature${i + 1}` as FieldKey, x, y: 84, size: 9, color: '#0f172a', align: 'center' as const, bold: false }))]
}
