/**
 * Rules & policies (2026-10-16): the rules of a group, as plain sentences (Arabic + English).
 * Automatic rules come from the group's settings, then the written rules of the company, the place, the level and the
 * group are added (in that order). Pure (no database), tested in tests/group-rules.test.ts.
 * The parent accepts the exact list: `rulesFingerprint` changes when any rule changes, so the parent is asked again.
 */

// owner 23/11: «6 طلاب» not «6 طالب» (pure helper, so this file stays pure; families accept the rules again once)
import { AR_NOUN, arCount } from '../i18n/plural'
import { time12 } from '../groups/slot-text'

export interface RuleItem { source: 'AUTO' | 'GLOBAL' | 'CAMPUS' | 'LEVEL' | 'GROUP'; en: string; ar: string }

export interface GroupRuleInput {
  group: {
    requireFullPaymentToStart: boolean; partialPaymentCounts: boolean; installmentsAllowed: boolean; maxStudents: number | null
    scheduleSlots: { dayOfWeek: number; time: string; mode?: string | null }[] | null; unnamedHeadcount: number | null
  }
  price: number | null
  pricingType: 'MONTHLY' | 'FULL_LEVEL' | null
  sessionsPerCycle: number | null
  refund: { allowed: boolean; adminFeeType: 'FIXED' | 'PERCENT'; adminFeeValue: number; deductBasis: 'ATTENDED' | 'HELD'; untilDaysBeforeFirst?: number | null }
  excuse: { autoApprove: boolean; daysAfter: number }
  written: { scope: 'GLOBAL' | 'CAMPUS' | 'LEVEL' | 'GROUP'; textEn: string; textAr: string; sortOrder: number }[]
  /** a02 M3: One-to-One rules */
  oneToOne?: { cancelHours: number; postponesPerMonth: number; noShowWaitMinutes: number; noShowLimit: number } | null
  /** C03 (11/12): a recorded course (a group of one, no sessions) — no times / size / absence / excuse sentences */
  recorded?: { plan: 'SUBSCRIPTION' | 'ONE_TIME'; days: number | null } | null
  /** 12/12 (owner: «every rule must fit the child's own group»): One-to-One plan — MONTH / PACKAGE / SESSION */
  oneToOnePlan?: string | null
  /** 12/12: the group policy (lib/groups/policy.ts) — entry after payment, minimum to start, minimum part */
  policy?: { entry: 'NOW' | 'AFTER_PAYMENT'; minStudents: number | null; countPaidOnly: boolean; minPartPercent: number | null } | null
}

const DAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const ORDER = { GLOBAL: 1, CAMPUS: 2, LEVEL: 3, GROUP: 4 }
/** lib/online/rules.ts OPEN_BEFORE_MIN (kept here so this file stays pure) */
const OPEN_BEFORE = 10

export function buildGroupRules(i: GroupRuleInput): RuleItem[] {
  const out: RuleItem[] = []
  const add = (en: string, ar: string) => out.push({ source: 'AUTO', en, ar })
  const g = i.group
  if (i.recorded) {
    const r = i.recorded
    if (i.price !== null && i.price > 0) {
      if (r.plan === 'ONE_TIME') add(`Fee: ${i.price} EGP once; the course stays open for you.`, `الرسوم: ${i.price} جنيه مرة واحدة، والكورس بيفضل مفتوح ليك.`)
      else add(`Fee: ${i.price} EGP for ${r.days ?? 30} days of access.`, `الرسوم: ${i.price} جنيه لمدة ${arCount(r.days ?? 30, AR_NOUN.day)}.`)
    }
    add('The lessons open once the invoice is paid; the days count from the payment.', 'الدروس بتفتح أول ما الفاتورة تتدفع، والأيام بتتحسب من يوم الدفع.')
    if (r.plan !== 'ONE_TIME') add('When the days end the lessons lock until the next payment; your progress is kept.', 'لما الأيام تخلص الدروس بتتقفل لحد الدفعة الجاية، وتقدّمك بيفضل محفوظ.')
    if (!i.refund.allowed) add('Fees are not refunded for this course.', 'الرسوم مابتترجعش في الكورس ده.')
    const written = [...i.written].sort((a, b) => ORDER[a.scope] - ORDER[b.scope] || a.sortOrder - b.sortOrder)
    for (const w of written) out.push({ source: w.scope, en: w.textEn.trim(), ar: w.textAr.trim() || w.textEn.trim() })
    return out
  }
  const o2o = !!i.oneToOne
  const named = g.unnamedHeadcount === null
  if (Array.isArray(g.scheduleSlots) && g.scheduleSlots.length) {
    const s = [...g.scheduleSlots].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.time.localeCompare(b.time))
    // 12/12: say where each session is when the group is not all in the branch
    const where = s.some((x) => x.mode === 'ONLINE')
    const tag = (x: { mode?: string | null }, ar: boolean) => (!where ? '' : x.mode === 'ONLINE' ? (ar ? ' (أونلاين)' : ' (online)') : (ar ? ' (في الفرع)' : ' (in the branch)'))
    // S1005 (owner 15/12): «6:00 م» like every other screen, not «18:00»
    add(`Sessions: ${s.map((x) => `${DAYS_EN[x.dayOfWeek]} ${time12(x.time, false)}${tag(x, false)}`).join(', ')}.`, `مواعيد الحصص: ${s.map((x) => `${DAYS_AR[x.dayOfWeek]} ${time12(x.time, true)}${tag(x, true)}`).join('، ')}.`)
    if (where) add(`Online sessions: the «Join» button in the portal opens ${OPEN_BEFORE} minutes before the session.`, `الحصص الأونلاين: زرار «ادخل الحصة» في البوابة بيفتح قبل الحصة بـ ${OPEN_BEFORE} دقايق.`)
  }
  if (i.price !== null && i.price > 0 && named) {
    const n = i.sessionsPerCycle
    const sessEn = n ? ` (${n} sessions)` : ''
    const sessAr = n ? ` (${arCount(n, AR_NOUN.session)})` : ''
    if (o2o && i.oneToOnePlan === 'PACKAGE') add(`Fee: ${i.price} EGP for the package${sessEn}.`, `الرسوم: ${i.price} جنيه للباقة${sessAr}.`)
    else if (o2o && i.oneToOnePlan === 'SESSION') add(`Fee: ${i.price} EGP for ${n ?? 1} session(s).`, `الرسوم: ${i.price} جنيه لـ ${arCount(n ?? 1, AR_NOUN.session)}.`)
    else {
      const per = i.pricingType === 'FULL_LEVEL' && !o2o ? ['for the whole level', 'للمستوى كله'] : ['per month', 'في الشهر']
      add(`Fee: ${i.price} EGP ${per[0]}${sessEn}.`, `الرسوم: ${i.price} جنيه ${per[1]}${sessAr}.`)
    }
  }
  if (named) {
    const pol = i.policy
    const after = !o2o && (pol ? pol.entry === 'AFTER_PAYMENT' : g.requireFullPaymentToStart)
    const part = g.installmentsAllowed && pol?.minPartPercent != null && pol.minPartPercent < 100
    if (after) add(
      part ? `The seat is kept, and the student starts attending once at least ${pol!.minPartPercent}% of the invoice is paid.` : g.installmentsAllowed ? 'The seat is kept, and the student starts attending once part of the invoice is paid.' : 'The full fee must be paid before the student starts attending; the seat is kept until then.',
      part ? `المكان بيتحجز، والطالب بيبدأ يحضر أول ما يتدفع ${pol!.minPartPercent}% من الفاتورة على الأقل.` : g.installmentsAllowed ? 'المكان بيتحجز، والطالب بيبدأ يحضر أول ما يتدفع جزء من الفاتورة.' : 'لازم الرسوم تتدفع كاملة قبل ما الطالب يبدأ يحضر، والمكان بيفضل محجوز لحد كده.',
    )
    if (!o2o && pol?.minStudents && pol.minStudents > 1) add(
      `The group starts when it has ${pol.minStudents} students${pol.countPaidOnly ? ' who paid' : ''}; until then the family is told the expected start.`,
      `الجروب بيبدأ لما يكمل ${arCount(pol.minStudents, AR_NOUN.student)}${pol.countPaidOnly ? ' دفعوا' : ''}، ولحد كده بنبلّغكم بالميعاد المتوقع.`,
    )
    add(
      g.installmentsAllowed ? 'Paying in instalments is allowed.' : 'Paying in instalments is not allowed: each invoice is paid in full.',
      g.installmentsAllowed ? 'التقسيط مسموح.' : 'التقسيط مش مسموح: كل فاتورة بتتدفع كاملة.',
    )
    // the 50% check (lib/groups/sync-progress.ts): half the sessions of the cycle; a part payment counts only with partialPaymentCounts
    const half = i.pricingType === 'FULL_LEVEL' && !o2o ? ['half the sessions of the level', 'نص حصص المستوى'] : ['half the sessions of the month', 'نص حصص الشهر']
    const partOk = g.partialPaymentCounts && g.installmentsAllowed
    add(
      o2o ? `If the invoice is still unpaid after ${half[0]}, the sessions may be stopped.` : `If the invoice is still not paid${partOk ? ' (even in part)' : ' in full'} after ${half[0]}, the student may be taken out of the group.`,
      o2o ? `لو الفاتورة لسه ماتدفعتش بعد ${half[1]}، الحصص ممكن تتوقف.` : `لو الفاتورة لسه ماتدفعتش${partOk ? ' (ولو جزء منها)' : ' كاملة'} بعد ${half[1]}، الطالب ممكن يتشال من الجروب.`,
    )
  }
  if (g.maxStudents && !o2o) add(`At most ${g.maxStudents} students in the group; when it is full, new students go on the waiting list.`, `أقصى عدد في الجروب ${arCount(g.maxStudents, AR_NOUN.student)}، ولو اتملى الطلاب الجداد بيدخلوا قايمة الانتظار.`)
  add('When a holiday falls on a session, the session is moved to the next date, not lost.', 'لو فيه إجازة في يوم حصة، الحصة بتتأجل للميعاد اللي بعده ومش بتضيع.')
  // One-to-One has its own absence rules (postpone / no-show) below — the group sentences would contradict them
  if (!o2o) {
    add('An absence counts as a used session.', 'الغياب بيتحسب من الحصص.')
    add(
      i.excuse.autoApprove
        ? `An absence excuse sent from the portal (up to ${i.excuse.daysAfter} days after the session) is accepted automatically.`
        : `An absence excuse sent from the portal (up to ${i.excuse.daysAfter} days after the session) is reviewed by TechNova.`,
      i.excuse.autoApprove
        ? `عذر الغياب من البوابة (لحد ${arCount(i.excuse.daysAfter, AR_NOUN.day)} بعد الحصة) بيتقبل تلقائي.`
        : `عذر الغياب من البوابة (لحد ${arCount(i.excuse.daysAfter, AR_NOUN.day)} بعد الحصة) بتراجعه TechNova.`,
    )
  }
  if (!i.refund.allowed) add(o2o ? 'Fees are not refunded for this One-to-One.' : 'Fees are not refunded for this group.', o2o ? 'الرسوم مابتترجعش في الـ One-to-One ده.' : 'الرسوم مابتترجعش في الجروب ده.')
  else {
    const basis = i.refund.deductBasis === 'HELD' ? ['sessions held', 'الحصص اللي اتعملت'] : ['sessions attended', 'الحصص اللي حضرها']
    const fee = i.refund.adminFeeValue > 0
      ? (i.refund.adminFeeType === 'PERCENT' ? [` and an administration fee of ${i.refund.adminFeeValue}%`, ` ومصاريف إدارية ${i.refund.adminFeeValue}%`] : [` and an administration fee of ${i.refund.adminFeeValue} EGP`, ` ومصاريف إدارية ${i.refund.adminFeeValue} جنيه`])
      : ['', '']
    add(`A refund is the amount paid minus the ${basis[0]}${fee[0]}; it can go back as cash or to the wallet.`, `الاسترداد = المدفوع ناقص ${basis[1]}${fee[1]}، ويرجع كاش أو في المحفظة.`)
    // RL02 (12/12): the rule «only until N days before the first session» was enforced but never written to the family
    const until = i.refund.untilDaysBeforeFirst
    if (until != null) add(
      until > 0 ? `A refund can be asked for only up to ${until} days before the first session; once the group starts there is no refund.` : 'A refund can be asked for only before the first session; once the group starts there is no refund.',
      until > 0 ? `الاسترداد بيتطلب بس لحد ${arCount(until, AR_NOUN.day)} قبل أول حصة، وبعد ما الجروب يبدأ مفيش استرداد.` : 'الاسترداد بيتطلب بس قبل أول حصة، وبعد ما الجروب يبدأ مفيش استرداد.',
    )
  }
  if (i.oneToOne) {
    const o = i.oneToOne
    add(`One-to-One: a session can be moved up to ${o.cancelHours} hours before it, ${o.postponesPerMonth} times a month.`, `One-to-One: الحصة بتتأجل قبلها بـ ${arCount(o.cancelHours, AR_NOUN.hour)} على الأقل، و${o.postponesPerMonth === 1 ? 'مرة واحدة' : o.postponesPerMonth === 2 ? 'مرتين' : `${o.postponesPerMonth} ${o.postponesPerMonth <= 10 ? 'مرات' : 'مرة'}`} في الشهر.`)
    add(`One-to-One: the instructor waits ${o.noShowWaitMinutes} minutes; a session missed without notice counts as used.`, `One-to-One: المدرب بيستنى ${arCount(o.noShowWaitMinutes, AR_NOUN.minute)}، والحصة اللي تتفوت من غير إبلاغ بتتحسب.`)
    add(`One-to-One: after ${o.noShowLimit} sessions missed without notice the fixed time is released.`, `One-to-One: بعد ${arCount(o.noShowLimit, AR_NOUN.session)} غياب من غير إبلاغ الميعاد الثابت بيتلغي.`)
    add('One-to-One: when the instructor cannot come, you choose a substitute or a new date; it does not use up your postponements.', 'One-to-One: لو المدرب اعتذر، بتختار مدرب بديل أو ميعاد جديد، ومش بيتحسب من تأجيلاتك.')
  }
  const written = [...i.written].sort((a, b) => ORDER[a.scope] - ORDER[b.scope] || a.sortOrder - b.sortOrder)
  for (const w of written) out.push({ source: w.scope, en: w.textEn.trim(), ar: w.textAr.trim() || w.textEn.trim() })
  return out
}

/** A stable text of the rules (both languages) — hashed by the server to know if the parent accepted THIS list. */
export function rulesFingerprintText(items: RuleItem[]): string {
  return items.map((x) => `${x.source}|${x.en}|${x.ar}`).join('\n')
}
