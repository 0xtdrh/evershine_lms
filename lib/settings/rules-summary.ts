/**
 * S1014 (owner 16/12): «the rules in one line» — the company-wide state of the four rule kinds (group policies, refunds,
 * absence excuses, booking) so the manager sees everything without opening seven screens. Pure: the API reads the rows.
 * Each line = the company rule (or what happens with none) + how many narrower rules exist.
 */

export type RuleKind = 'groups' | 'refunds' | 'excuses' | 'booking'
export interface RuleLine { kind: RuleKind; en: string; ar: string; extra: number; set: boolean; href: string }

type Pol = { scopeType: string; scopeId: string | null; entry: string | null; minStudents: number | null }
type Ref = { scopeType: string; allowed: boolean; adminFeeType: string; adminFeeValue: number }
type Exc = { scopeType: string; autoApprove: boolean; daysAfter: number }
type Bok = { scopeType: string; confirm: string; holdHours: number | null }

const days = (n: number) => (n === 1 ? 'يوم' : n === 2 ? 'يومين' : n <= 10 ? `${n} أيام` : `${n} يوم`)

export function rulesSummary(r: { groups: Pol[]; refunds: Ref[]; excuses: Exc[]; booking: Bok[] }, holdDefault = 48): RuleLine[] {
  const out: RuleLine[] = []

  const g = r.groups.find((x) => x.scopeType === 'COMPANY')
  const gEntry = g?.entry === 'AFTER_PAYMENT'
  out.push({
    kind: 'groups', set: !!g, extra: r.groups.length - (g ? 1 : 0), href: '/dashboard/group-policies',
    en: `${gEntry ? 'Join after payment' : 'Join at once'} · ${g?.minStudents ? `minimum ${g.minStudents} to start` : 'no minimum'}`,
    ar: `${gEntry ? 'الدخول بعد الدفع' : 'الدخول على طول'} · ${g?.minStudents ? `أقل عدد للبداية ${g.minStudents}` : 'مفيش حد أدنى'}`,
  })

  const f = r.refunds.find((x) => x.scopeType === 'ALL')
  const fee = f && f.adminFeeValue > 0 ? (f.adminFeeType === 'PERCENT' ? `${f.adminFeeValue}%` : `${f.adminFeeValue} ج`) : null
  out.push({
    kind: 'refunds', set: !!f, extra: r.refunds.length - (f ? 1 : 0), href: '/dashboard/refunds?tab=rules',
    en: !f || f.allowed ? `Allowed · ${fee ? `admin fee ${fee}` : 'no admin fee'}` : 'Not allowed',
    ar: !f || f.allowed ? `مسموح · ${fee ? `رسوم إدارية ${fee}` : 'من غير رسوم'}` : 'مش مسموح',
  })

  const e = r.excuses.find((x) => x.scopeType === 'ALL')
  const auto = e ? e.autoApprove : true
  const d = e ? Math.max(0, e.daysAfter) : 2
  out.push({
    kind: 'excuses', set: !!e, extra: r.excuses.length - (e ? 1 : 0), href: '/dashboard/absence-excuses?tab=settings',
    en: `${auto ? 'Accepted automatically' : 'Staff approve first'} · up to ${d} day(s) after the session`,
    ar: `${auto ? 'بيتقبل تلقائي' : 'الموظف بيوافق الأول'} · لحد ${days(d)} بعد الحصة`,
  })

  const b = r.booking.find((x) => x.scopeType === 'COMPANY')
  const hold = b?.holdHours && b.holdHours > 0 ? b.holdHours : holdDefault
  out.push({
    kind: 'booking', set: !!b, extra: r.booking.length - (b ? 1 : 0), href: '/dashboard/family-accounts?tab=settings',
    en: `${b?.confirm === 'STAFF' ? 'Staff confirm first' : 'Placed at once'} · seat held ${hold} hours`,
    ar: `${b?.confirm === 'STAFF' ? 'الموظف بيأكد الأول' : 'بيتحجز على طول'} · المكان محجوز ${hold} ساعة`,
  })
  return out
}
