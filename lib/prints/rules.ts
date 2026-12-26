/**
 * S2765 (owner 25/12): one place for every paper that leaves TechNova. Pure: the list of papers, who signs what, the check sheet.
 * `sign` = the paper has a place for the company signature (certificates keep their own design; hand-signed papers have none).

 * S2794 (owner 26/12): each paper is made to measure on its own: one or two signatures, the stamp, their size and place, and a line of text.
 * `hand` = signed with a pen, so only the line of text; `design` = the paper has its own designer / settings page. */
import { z } from 'zod'

export type PaperGroup = 'MONEY' | 'FAMILY' | 'LEARNING' | 'TEAM' | 'PARTNERS' | 'EVENTS' | 'LABELS'
export interface Paper { key: string; group: PaperGroup; en: string; ar: string; from: string; sign?: boolean; hand?: boolean; design?: string; qr?: boolean; family?: boolean }
export const PAPERS: Paper[] = [
  { key: 'receipt', group: 'MONEY', en: 'Payment receipt', ar: 'إيصال دفع', from: '/dashboard/accountant/fees', sign: true, family: true },
  { key: 'refund', group: 'MONEY', en: 'Refund receipt', ar: 'إيصال استرداد', from: '/dashboard/refunds', sign: true, family: true },
  { key: 'topup', group: 'MONEY', en: 'Wallet top-up receipt', ar: 'إيصال شحن المحفظة', from: '/dashboard/wallet', sign: true, family: true },
  { key: 'walletStatement', group: 'MONEY', en: 'Wallet statement', ar: 'كشف المحفظة', from: '/dashboard/wallet', sign: true, family: true },
  { key: 'monthReport', group: 'MONEY', en: 'Closed-month report', ar: 'تقرير الشهر المقفول', from: '/dashboard/month-close', sign: true },
  { key: 'cashDay', group: 'MONEY', en: 'Daily cash sheet (signed by hand)', ar: 'ورقة الخزنة اليومية (بتتمضي بالإيد)', from: '/dashboard/treasury', hand: true },
  { key: 'booking', group: 'FAMILY', en: 'Booking summary', ar: 'ملخص الحجز', from: '/dashboard/family-accounts', sign: true, family: true },
  { key: 'groupRules', group: 'FAMILY', en: 'Group rules (signed by hand)', ar: 'قواعد الجروب (بتتمضي بالإيد)', from: '/dashboard/groups', hand: true, family: true },
  { key: 'classInvites', group: 'FAMILY', en: 'Invitations for a class', ar: 'دعوات الفصل', from: '/dashboard/groups', qr: true },
  { key: 'studentMonth', group: 'LEARNING', en: 'Month report of a student', ar: 'تقرير الطالب الشهري', from: '/dashboard/students', sign: true, family: true },
  { key: 'sessionReport', group: 'LEARNING', en: 'Session report', ar: 'تقرير الحصة', from: '/dashboard/session-reports', family: true, sign: true },
  { key: 'monthCard', group: 'LEARNING', en: 'Month card (picture)', ar: 'كارت الشهر (صورة)', from: '/dashboard/students' },
  { key: 'certificate', group: 'LEARNING', en: 'Certificate', ar: 'الشهادة', from: '/dashboard/certificate-templates', qr: true, design: '/dashboard/certificate-templates' },
  { key: 'passport', group: 'LEARNING', en: 'Passport', ar: 'الباسبور', from: '/dashboard/passport', qr: true },
  { key: 'teacherPay', group: 'TEAM', en: 'Instructor pay statement', ar: 'كشف أجر المدرب', from: '/dashboard/payroll', sign: true },
  { key: 'staffCertificate', group: 'TEAM', en: 'Instructor certificate', ar: 'شهادة المدرب', from: '/dashboard/certificates/manage', qr: true, design: '/dashboard/certificate-templates' },
  { key: 'partnerStatement', group: 'PARTNERS', en: 'Partner statement', ar: 'كشف حساب الشريك', from: '/dashboard/partners', sign: true },
  { key: 'partnerContract', group: 'PARTNERS', en: 'Partner contract (signed by hand)', ar: 'عقد الشريك (بيتمضي بالإيد)', from: '/dashboard/partners', hand: true },
  { key: 'package', group: 'PARTNERS', en: 'Package offer', ar: 'عرض باقة', from: '/dashboard/partners', sign: true },
  { key: 'eventInvoice', group: 'EVENTS', en: 'Event invoice', ar: 'فاتورة فعالية', from: '/dashboard/events', sign: true },
  { key: 'eventPrints', group: 'EVENTS', en: 'Event sheets and cards', ar: 'ورق وكروت الفعالية', from: '/dashboard/events', qr: true },
  { key: 'idCard', group: 'LABELS', en: 'ID cards', ar: 'الكارنيهات', from: '/dashboard/cards', qr: true, design: '/dashboard/cards' },
  { key: 'kitLabel', group: 'LABELS', en: 'Kit and device labels', ar: 'ملصقات الكيتات والأجهزة', from: '/dashboard/inventory', qr: true },
  { key: 'weekFile', group: 'LABELS', en: 'Session files for a partner', ar: 'ملفات حصص الشريك', from: '/dashboard/groups', qr: true },
  { key: 'rooms', group: 'LABELS', en: 'Rooms timetable', ar: 'جدول القاعات', from: '/dashboard/schedule' },
]
export const paperOf = (key: string) => PAPERS.find((p) => p.key === key)
export const PAPER_GROUPS: Record<PaperGroup, [string, string]> = {
  MONEY: ['Money', 'الفلوس'], FAMILY: ['Families', 'أولياء الأمور'], LEARNING: ['Learning', 'التعليم'], TEAM: ['The team', 'الفريق'], PARTNERS: ['Partners', 'الشركاء'], EVENTS: ['Events', 'الفعاليات'], LABELS: ['Cards and labels', 'كروت وملصقات'],
}

const id = z.string().regex(/^[a-z0-9]{6,40}$/)
export const signerSchema = z.object({ id, nameAr: z.string().trim().min(2).max(80), nameEn: z.string().trim().max(80).default(''), titleAr: z.string().trim().max(80).default(''), titleEn: z.string().trim().max(80).default(''), imageId: id.nullable() })
export type Signer = z.infer<typeof signerSchema>
const line = z.string().trim().max(200).default('')
export const paperSetSchema = z.object({
  signer: id.nullable(), signer2: id.nullable().default(null), stamp: z.boolean(),
  size: z.enum(['S', 'M', 'L']).default('M'), place: z.enum(['START', 'CENTER', 'END']).default('START'), noteAr: line, noteEn: line,
})
export type PaperSet = z.infer<typeof paperSetSchema>
export const PAPER_SET: PaperSet = { signer: null, signer2: null, stamp: false, size: 'M', place: 'START', noteAr: '', noteEn: '' }
export const canCustomise = (p: Paper) => !!(p.sign || p.hand)
export const isSigned = (s: PaperSet | null | undefined) => !!s && !!(s.signer || s.signer2 || s.stamp)
export const printsSchema = z.object({
  signers: z.array(signerSchema).max(10), stampId: id.nullable(),
  papers: z.record(z.string().max(30), paperSetSchema),
})
/** The signatures page saves the people and the stamp only; what each paper carries is kept as it was. */
export const savePrintsSchema = printsSchema.partial({ papers: true })
export const onePaperSchema = z.object({ paper: z.string().max(30), set: paperSetSchema })
export type PrintsSettings = z.infer<typeof printsSchema>
export const PRINTS_DEFAULT: PrintsSettings = { signers: [], stampId: null, papers: {} }
/** Unknown papers and signers who are gone are dropped; a paper signed by hand keeps its line only; the same person never signs twice; an empty paper is not kept. */
export function cleanPrints(v: unknown): PrintsSettings {
  const r = printsSchema.safeParse(v)
  if (!r.success) return PRINTS_DEFAULT
  const ids = new Set(r.data.signers.map((s) => s.id)), papers: Record<string, PaperSet> = {}
  for (const [k, p] of Object.entries(r.data.papers)) {
    const x = paperOf(k)
    if (!x || !canCustomise(x)) continue
    const who = x.sign ? [...new Set([p.signer, p.signer2])].filter((i): i is string => !!i && ids.has(i)) : []
    const one: PaperSet = { ...p, signer: who[0] ?? null, signer2: who[1] ?? null, stamp: !!x.sign && p.stamp }
    if (isSigned(one) || one.noteAr || one.noteEn) papers[k] = one
  }
  return { ...r.data, papers }
}

export const CHECKS = [['LOGO', 'The logo and the name are right', 'اللوجو والاسم صح'], ['ARABIC', 'The Arabic is joined and readable', 'العربي متشبّك ومقروء'], ['CUT', 'Nothing is cut at the edges', 'مفيش حاجة مقصوصة من الأطراف'], ['QR', 'The QR opens on a phone', 'الـQR بيفتح على الموبايل'], ['SIGN', 'The signature and the stamp are in place', 'التوقيع والختم في مكانهم']] as const
export type CheckKey = (typeof CHECKS)[number][0]
export const checksOf = (p: Paper, signed: boolean) => CHECKS.filter(([k]) => (k !== 'QR' || p.qr) && (k !== 'SIGN' || signed)).map(([k]) => k as CheckKey)
export const checkSchema = z.object({ paper: z.string().max(30), good: z.array(z.enum(['LOGO', 'ARABIC', 'CUT', 'QR', 'SIGN'])).max(5), note: z.string().trim().max(300).default('') })
export interface PaperCheck { at: string; by: string; good: CheckKey[]; missing: CheckKey[]; note: string }
export type CheckState = 'NEVER' | 'BAD' | 'OLD' | 'OK'
/** A paper printed fine more than six months ago is looked at again. */
export function checkState(c: PaperCheck | undefined, today: string): CheckState {
  if (!c) return 'NEVER'
  if (c.missing.length) return 'BAD'
  return (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${c.at}T00:00:00Z`)) / 86_400_000 > 180 ? 'OLD' : 'OK'
}
