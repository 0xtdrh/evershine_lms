/**
 * S1127 (owner 18/12): the money messages a partner body gets, in the team's own words when the template was edited in the
 * message templates screen (same as the waiting list's). A template that is switched off falls back to ours: never silent.
 * Words in {braces}: {number} statement number, {date} auto-approve day, {amount} EGP, {days} days since approval.
 */
import { prisma } from '@/lib/prisma'
import { fill, type Vars } from '@/lib/messages/render'
import type { TemplateInput } from '@/lib/messages/engine'

type Built = TemplateInput & { key: string }
const t = (key: string, nameEn: string, nameAr: string, subjectEn: string, subjectAr: string, bodyEn: string, bodyAr: string): Built =>
  ({ key, nameEn, nameAr, purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn, subjectAr, bodyEn, bodyAr })

export const PARTNER_TEMPLATES: Built[] = [
  t('PARTNER_STATEMENT_READY', 'Partner: statement ready', 'الشريك: كشف جاهز للمراجعة',
    'Statement {number} is ready to review', 'كشف الحساب {number} جاهز للمراجعة',
    'With no objection it is approved on {date}.', 'لو مفيش اعتراض هيتعتمد يوم {date}.'),
  t('PARTNER_STATEMENT_APPROVED', 'Partner: statement approved', 'الشريك: الكشف اتعتمد',
    'Statement {number} is approved', 'كشف الحساب {number} اتعتمد',
    'No objection was sent in time.', 'ماوصلش اعتراض في الوقت.'),
  t('PARTNER_PAYMENT_RECEIVED', 'Partner: payment received', 'الشريك: استلمنا الدفعة',
    'We received your payment on {number}', 'استلمنا دفعتك على {number}',
    '{amount} EGP', '{amount} ج.م'),
  t('PARTNER_PAYMENT_LATE', 'Partner: payment late', 'الشريك: الدفعة متأخرة',
    'Statement {number} is waiting for your payment', 'كشف الحساب {number} مستني دفعتك',
    '{amount} EGP — {days} days since it was approved.', '{amount} ج.م — بقاله {days} من الاعتماد.'),
]
export type PartnerTemplateKey = 'PARTNER_STATEMENT_READY' | 'PARTNER_STATEMENT_APPROVED' | 'PARTNER_PAYMENT_RECEIVED' | 'PARTNER_PAYMENT_LATE'

/** `both` = the same value in both languages, `en` / `ar` = the words that change (a date, «3 أيام»). */
export async function partnerText(key: PartnerTemplateKey, both: Vars, en: Vars = {}, ar: Vars = {}) {
  const own = await prisma.messageTemplate.findFirst({ where: { key, isActive: true }, select: { subjectEn: true, subjectAr: true, bodyEn: true, bodyAr: true } })
  const base = PARTNER_TEMPLATES.find((x) => x.key === key)!
  return {
    title: fill(own?.subjectEn || base.subjectEn!, { ...both, ...en }), message: fill(own?.bodyEn || base.bodyEn, { ...both, ...en }),
    titleAr: fill(own?.subjectAr || base.subjectAr!, { ...both, ...ar }), messageAr: fill(own?.bodyAr || base.bodyAr, { ...both, ...ar }),
  }
}
