/**
 * S792 (owner 11/12): the «try it» body of each way of working. Sample data made here, in memory — no database rows, so
 * no report, statement or count of ours ever includes it. Staff open it from the partners page to show the portal to a
 * body before it signs. Every screen says «بيانات مثال».
 */
import type { Coop } from './rules'

const NAMES = ['آدم سامح', 'جنى وائل', 'ياسين كريم', 'ملك هاني', 'عمر شريف', 'لارا مجدي', 'يوسف طارق', 'نور إيهاب', 'مالك أشرف', 'سلمى عادل']
const TRAINER = { en: 'TechNova instructor', ar: 'مدرب TechNova' }
const OWN = { en: 'Your teacher', ar: 'مدرّسكم' }

const GROUPS: Record<Coop, { id: string; name: string; course: string; level: string; slots: { dayOfWeek: number; time: string }[]; students: number }[]> = {
  HOSTING: [
    { id: 'd1', name: 'روبوتكس 1 — أ', course: 'Robotics', level: 'Level 1', slots: [{ dayOfWeek: 6, time: '16:00' }, { dayOfWeek: 2, time: '16:00' }], students: 10 },
    { id: 'd2', name: 'Scratch 2 — ب', course: 'Scratch', level: 'Level 2', slots: [{ dayOfWeek: 0, time: '17:30' }, { dayOfWeek: 3, time: '17:30' }], students: 8 },
  ],
  PROGRAMME: [
    { id: 'd1', name: 'رابعة ابتدائي — فصل أ', course: 'Scratch', level: 'Level 1', slots: [{ dayOfWeek: 0, time: '09:00' }], students: 28 },
    { id: 'd2', name: 'خامسة ابتدائي — فصل ب', course: 'Robotics', level: 'Level 1', slots: [{ dayOfWeek: 1, time: '10:30' }], students: 26 },
    { id: 'd3', name: 'نادي الروبوت (بعد اليوم)', course: 'Robotics', level: 'Level 2', slots: [{ dayOfWeek: 3, time: '14:00' }], students: 12 },
  ],
  LICENCE: [
    { id: 'd1', name: 'Scratch 1 — سفاجا', course: 'Scratch', level: 'Level 1', slots: [{ dayOfWeek: 6, time: '11:00' }], students: 9 },
    { id: 'd2', name: 'Arduino 1 — سفاجا', course: 'Arduino', level: 'Level 1', slots: [{ dayOfWeek: 2, time: '18:00' }], students: 7 },
  ],
  REFERRAL: [],
  SPONSOR: [],
  EVENTS: [],
}
const PROGRAMMES: Record<Coop, { id: string; name: string; shape: string; coop: Coop }[]> = {
  HOSTING: [{ id: 'p1', name: 'جروبات السنتر', shape: 'GROUPS', coop: 'HOSTING' }],
  PROGRAMME: [{ id: 'p1', name: 'Core (جوّه اليوم)', shape: 'IN_DAY', coop: 'PROGRAMME' }, { id: 'p2', name: 'Labs (بعد اليوم)', shape: 'GROUPS', coop: 'PROGRAMME' }],
  LICENCE: [{ id: 'p1', name: 'المنهج المرخّص', shape: 'LICENCE', coop: 'LICENCE' }],
  REFERRAL: [], SPONSOR: [], EVENTS: [],
}
const progOf = (coop: Coop, id: string) => (coop === 'PROGRAMME' && id === 'd3' ? 'p2' : PROGRAMMES[coop][0]?.id ?? null)

export function demoHome(coop: Coop) {
  const g = GROUPS[coop]
  const out: Record<string, unknown> = { week: { done: 2, total: 4 } }
  if (g.length) out.teaching = { groups: g.length, students: g.reduce((s, x) => s + x.students, 0), attendancePct: 88, sessionsToday: 1, needAttention: 2 }
  if (coop === 'REFERRAL') out.referral = { accounts: 14, bookings: 9, confirmed: 6 }
  if (coop === 'SPONSOR') out.sponsor = { seats: 10 }
  out.contract = { title: 'عقد 2026–2027', endDate: '2027-08-31' }
  return out
}

export function demoGroups(coop: Coop) {
  return {
    programmes: PROGRAMMES[coop],
    places: [],
    groups: GROUPS[coop].map((g) => ({
      id: g.id, name: g.name, place: '', programmeId: progOf(coop, g.id), course: g.course, level: g.level, slots: g.slots, students: g.students,
      unnamed: false, maxStudents: null, started: true, trainer: coop === 'LICENCE' ? OWN : TRAINER,
    })),
  }
}

const PATTERN = ['PRESENT', 'PRESENT', 'ABSENT', 'PRESENT', 'LATE', 'PRESENT', 'PRESENT', 'EXCUSED']
export function demoGroup(coop: Coop, groupId: string) {
  const g = GROUPS[coop].find((x) => x.id === groupId)
  if (!g) return null
  const dates = ['2026-12-08', '2026-12-05', '2026-12-01', '2026-11-28', '2026-11-24', '2026-11-21']
  const students = NAMES.slice(0, Math.min(10, g.students)).map((name, i) => {
    const last = dates.map((_, d) => PATTERN[(i * 3 + d) % PATTERN.length])
    const present = last.filter((s) => s === 'PRESENT' || s === 'LATE').length
    return { key: i + 1, name, present, total: last.length, pct: Math.round((present / last.length) * 100), last }
  })
  return { id: g.id, name: g.name, course: g.course, level: g.level, slots: g.slots, dates, students, unnamedHeadcount: null, sessions: [] }
}

const before = (time: string, m: number) => { const t = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) - m; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}` }
export function demoToday(coop: Coop) {
  const g = GROUPS[coop]
  return {
    today: '2026-12-11',
    sessions: g.slice(0, 2).map((x, i) => ({
      groupId: x.id, group: x.name, place: '', time: x.slots[0].time, state: i === 0 ? 'RECORDED' : 'SCHEDULED', present: i === 0 ? x.students - 1 : null, expected: x.students,
      trainer: coop === 'LICENCE' ? OWN : TRAINER, canRecord: false,
      arrivedAt: i === 0 && coop !== 'LICENCE' ? before(x.slots[0].time, 9) : null, said: i === 0 && coop !== 'LICENCE' ? 'OK' : null, canMark: false,
    })),
  }
}

export function demoReferral() {
  return { code: 'MITHAL', path: '/join/p/MITHAL', stats: { accounts: 14, bookings: 9, confirmed: 6 }, months: [{ ym: '2026-09', n: 2 }, { ym: '2026-10', n: 5 }, { ym: '2026-11', n: 4 }, { ym: '2026-12', n: 3 }] }
}

export function demoSeats() {
  const rows = NAMES.map((name, i) => ({ key: i + 1, name, course: i % 2 ? 'Scratch' : 'Robotics', level: 'Level 1', learning: i !== 9, active: true, from: '2026-10-01', to: null, pct: i === 9 ? null : 70 + ((i * 7) % 30) }))
  return { rows, numbers: { seats: 10, learning: 9, attendancePct: 86 } }
}

/** B2: the money screen of the sample body (a body that hosts our groups: it receives its share). */
export function demoMoney() {
  const side = (who: 'YOU_PAY' | 'YOU_GET' | 'EVEN', amount: number) => ({ who, amount })
  const a = { id: 'm1', number: 'TN-PST-2026-00012', from: '2026-11-01', to: '2026-11-30', place: null, state: 'REVIEW' as const, total: side('YOU_GET', 4200), rest: side('YOU_GET', 4200), autoApproveOn: '2026-12-16', late: false }
  const b = { id: 'm2', number: 'TN-PST-2026-00009', from: '2026-10-01', to: '2026-10-31', place: null, state: 'PAID' as const, total: side('YOU_GET', 3900), rest: side('EVEN', 0), autoApproveOn: null, late: false }
  return {
    list: { balance: side('EVEN', 0), toReview: 1, statements: [a, b], newGroupsStopped: false, autoApproveDays: 5 },
    one: {
      ...a,
      lines: [
        { en: 'Share of what families paid (30%)', ar: 'نسبة من اللي الأهالي دفعوه (30%)', quantity: 14000, rate: 30, amount: 4200, youPay: false },
      ],
      period: side('YOU_GET', 4200), previous: side('EVEN', 0), payments: [], objections: [], proofs: [], canObject: false, canProof: false,
    },
  }
}

/** B2-b: the «requests» screen of the sample body. */
export function demoOps(coop: Coop) {
  const g = GROUPS[coop]
  const teach = g.length > 0
  return {
    requests: !teach ? [] : [
      { id: 'r1', kind: 'DAYS_OFF', mine: true, group: null, place: null, day: '2027-01-09', dayTo: '2027-01-21', urgent: false, topic: null, text: 'امتحانات نص السنة', state: 'OPEN', answer: null, at: '2026-12-10T09:00:00.000Z' },
      { id: 'r2', kind: 'CANCEL', mine: true, group: g[0].name, place: null, day: '2026-12-05', dayTo: null, urgent: false, topic: null, text: 'القاعة محجوزة لحفلة', state: 'APPROVED', answer: 'تمام، هتتعوّض يوم الخميس', at: '2026-12-01T09:00:00.000Z' },
    ],
    groups: g.map((x) => ({ id: x.id, name: x.name })),
    can: { act: false, cancel: teach, daysOff: teach, issue: coop === 'LICENCE', collect: false },
    cancelRule: 'ASK', cancelPerMonth: 2, noticeHours: 24, cancelledThisMonth: 1, issueTopics: ['CURRICULUM', 'KIT', 'OTHER'],
  }
}

/** B3: the «registration» screen of the sample body. */
export function demoGrowth(coop: Coop) {
  const g = GROUPS[coop]
  const teach = g.length > 0
  return {
    leads: [
      { id: 'l1', kind: 'REGISTER', child: 'سارة أحمد', className: teach ? '2أ' : null, mobile: '•••••••• 678', state: 'ENROLLED', at: '2026-11-20', fromList: false },
      { id: 'l2', kind: 'TRIAL', child: 'عمر خالد', className: null, mobile: '•••••••• 412', state: 'CONTACTED', at: '2026-12-05', fromList: false },
      { id: 'l3', kind: 'WAITING', child: 'يوسف علي', className: null, mobile: '•••••••• 903', state: 'NEW', at: '2026-12-09', fromList: false },
    ],
    counts: { all: 3, enrolled: 1, waiting: 1 },
    queues: teach ? [{ key: 'q1', course: 'Robotics — Level 1', place: 'المعمل', count: 3, needed: 5, children: ['ملك حسام', 'آدم طارق', 'جنى وليد'] }] : [],
    groups: g.map((x) => ({ id: x.id, name: x.name })),
    brought: { students: 6, active: 5, counted: 4, incentive: 400, perStudent: 100, months: 2 },
    waitingAsk: false, waitingForGroup: 8,
    notices: [{ id: 'n1', title: 'مواعيد الترم الجديد', body: 'الترم الجديد بيبدأ أول فبراير. ابعتلنا قايمة الفصول قبل 20 يناير.', at: '2026-12-08T09:00:00.000Z', read: true }],
    asks: [{ id: 'a1', number: 'TN-CMP-2026-00012', kind: 'ADMIN', state: 'RESOLVED', text: 'محتاجين نسخة من شهادات الأطفال مطبوعة', answer: 'اتطبعت وهتوصلكم مع المدرب يوم الأحد', at: '2026-12-01T09:00:00.000Z' }],
    can: { act: false, classList: teach },
  }
}

/** B3: the month / term report of the sample body. */
export function demoReport(coop: Coop, impact: boolean) {
  const g = GROUPS[coop]
  const students = g.reduce((n, x) => n + x.students, 0)
  const opinion = { answers: 14, sessions: 4.6, recommend: 9.1 }
  if (impact) {
    const months = ['2026-09', '2026-10', '2026-11', '2026-12'].map((ym, i) => ({ ym, students: Math.max(0, students - (3 - i) * 2), sessionsHeld: g.length * 4, attendancePct: 86 + i, certificates: i === 3 ? students : 0 }))
    return { partner: DEMO_LABEL, from: '2026-09', to: '2026-12', months, totals: { sessionsHeld: g.length * 16, students, certificates: students, attendancePct: 88 }, opinion }
  }
  return {
    ym: '2026-12', from: '2026-12-01', to: '2026-12-31', partner: DEMO_LABEL,
    totals: { groups: g.length, students, sessionsHeld: g.length * 4, sessionsCancelled: 1, attendancePct: 89 },
    groups: g.map((x) => ({ name: x.name, place: '', level: '', students: x.students, sessionsHeld: 4, sessionsCancelled: 0, attendancePct: 89 })),
    certificates: 0, opinion,
  }
}
const DEMO_LABEL = 'سنتر المثال (تجربة)'
