import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/** S71: pure — the line shown for what the other parent did (tests/family-done.test.ts). */

export type FamilyAct = { id: string; uid: string; studentId: string; at: Date; what: 'PAID' | 'TOPUP' | 'RECEIPT' | 'RULES' | 'CONTINUES' | 'STOPS'; amount?: number; /** S937: several rules accepted together */ count?: number }

/** «Mother» / «الأم» from the relationship, else the first name */
export function whoLabel(g: { name: string; relationship: string }): { en: string; ar: string } {
  const r = g.relationship.trim().toLowerCase()
  if (['mother', 'mom', 'أم', 'الأم', 'ام', 'الام', 'والدة'].includes(r)) return { en: `${g.name} (mother)`, ar: `${g.name} (الأم)` }
  if (['father', 'dad', 'أب', 'الأب', 'اب', 'الاب', 'والد'].includes(r)) return { en: `${g.name} (father)`, ar: `${g.name} (الأب)` }
  return { en: g.name, ar: g.name }
}

const egp = (n?: number) => (n == null ? '' : ` ${n.toLocaleString('en-US')} EGP`)
const egpAr = (n?: number) => (n == null ? '' : ` ${n.toLocaleString('en-US')} جنيه`)

export function familyDoneLine(a: Pick<FamilyAct, 'what' | 'amount' | 'count'>, g: { name: string; relationship: string }): { en: string; ar: string } {
  const w = whoLabel(g)
  const she = w.ar.endsWith('(الأم)') // Arabic verbs follow the parent (دفع / دفعت)
  const v = (m: string, f: string) => (she ? f : m)
  switch (a.what) {
    case 'PAID': return { en: `${w.en} paid${egp(a.amount)} online`, ar: `${w.ar} ${v('دفع', 'دفعت')}${egpAr(a.amount)} أونلاين` }
    case 'TOPUP': return { en: `${w.en} topped up the wallet${egp(a.amount)}`, ar: `${w.ar} ${v('شحن', 'شحنت')} المحفظة${egpAr(a.amount)}` }
    case 'RECEIPT': return { en: `${w.en} uploaded a payment receipt${egp(a.amount)} (being checked)`, ar: `${w.ar} ${v('رفع', 'رفعت')} إيصال دفع${egpAr(a.amount)} (بيتراجع)` }
    case 'RULES': return (a.count ?? 1) > 1
      ? { en: `${w.en} accepted the rules of ${a.count} groups`, ar: `${w.ar} ${v('وافق', 'وافقت')} على قواعد ${arCount(a.count!, AR_NOUN.group)}` }
      : { en: `${w.en} accepted the group rules`, ar: `${w.ar} ${v('وافق', 'وافقت')} على قواعد الجروب` }
    case 'CONTINUES': return { en: `${w.en} answered: continuing next month`, ar: `${w.ar} ${v('رد', 'ردت')}: مكمّل الشهر الجاي` }
    case 'STOPS': return { en: `${w.en} answered: not continuing`, ar: `${w.ar} ${v('رد', 'ردت')}: مش مكمّل` }
  }
}
