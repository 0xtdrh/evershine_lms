/**
 * 2026-10-18 data health check — problems in the data that cause wrong bills, missing lessons or lost parents, each with
 * the rows and a link to fix them. Limited to the person's places. Run before entering real data and any time after.
 * Server-only.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { queueKey } from '@/lib/waiting/queues-rules'
import { loadPlaces, campusWhere, groupWhere, studentWhere, invoiceWhere, teacherWhere, type Places } from '@/lib/places/server'

type Who = { id: string; role: string }
export type Severity = 'HIGH' | 'MEDIUM' | 'LOW'
export interface HealthItem { id: string; label: string; href: string }
export interface HealthCheck { key: string; en: string; ar: string; fixEn: string; fixAr: string; severity: Severity; count: number; items: HealthItem[] }

const SAMPLE = 50
/** S337: a student's birth date outside these ages is shown as «looks wrong» (students are 4 years old to university / adults). */
export const BIRTH_MIN_AGE = 3, BIRTH_MAX_AGE = 60
/** S337: the problems the front desk fixes itself — its weekly «fix» list (today task deskFixList, page /dashboard/data-health?desk=1). */
export const DESK_KEYS = ['waitingInGroup', 'waitingTwice', 'waitingNoPhone', 'studentNoGuardian', 'guardianBadPhone', 'studentTwoGroupsSameLevel', 'studentBadBirth', 'studentDuplicate', 'studentNoGroup', 'enrollmentInFinishedGroup', 'guardianNoStudent', 'studentJoinedAfterFirstSession']
const L_WEEK = 'أسبوع', L_MONTH = 'شهر'
const sName = (s: { firstName: string; lastName: string; registrationNumber?: string | null }) => `${s.firstName} ${s.lastName}`.trim() + (s.registrationNumber ? ` (${s.registrationNumber})` : '')
const gName = (g: { className: string; sectionName: string; campus?: { name: string } | null }) => `${g.className} ${g.sectionName}`.trim() + (g.campus ? ` — ${g.campus.name}` : '')

async function run(p: Places, role: string): Promise<HealthCheck[]> {
  const sees = { treasury: checkPermission(role, 'treasury', 'read'), salaries: checkPermission(role, 'salaries', 'read') }
  const sw = studentWhere(p), gw = groupWhere(p)
  const activeStudent = { enrollmentStatus: 'ACTIVE' as const, ...sw }
  const activeGroup = { status: 'ACTIVE' as const, isActive: true, NOT: { kind: 'RECORDED' }, ...gw } // a02 M4: a recorded course has no instructor or schedule
  const stuSel = { id: true, firstName: true, lastName: true, registrationNumber: true }
  const grpSel = { id: true, className: true, sectionName: true, campus: { select: { name: true } } }
  const out: HealthCheck[] = []
  const add = (c: Omit<HealthCheck, 'count' | 'items'>, count: number, items: HealthItem[]) => out.push({ ...c, count, items })

  // students
  {
    // schools pack B: a child from a school list has no family until it activates with its code (followed on the codes board)
    const where = { AND: [activeStudent, { guardians: { none: {} }, parents: { none: {} } }, { OR: [{ sourceOfInfo: null }, { sourceOfInfo: { not: 'SCHOOL_LIST' } }] }] }
    const [n, rows] = await Promise.all([prisma.student.count({ where }), prisma.student.findMany({ where, select: stuSel, take: SAMPLE })])
    add({ key: 'studentNoGuardian', severity: 'HIGH', en: 'Students without a parent / guardian', ar: 'طلاب من غير ولي أمر', fixEn: 'Open the student and link a guardian (their phone is the portal login).', fixAr: 'افتح الطالب واربط ولي أمر (تليفونه هو دخول البوابة).' }, n, rows.map((s) => ({ id: s.id, label: sName(s), href: `/dashboard/students/${s.id}` })))
  }
  {
    // S2551: a held seat (registered, not paid yet) is in a group too
    const where = { ...activeStudent, enrollments: { none: { status: { in: ['ACTIVE' as const, 'AWAITING_PAYMENT' as const] } } }, waitingListEntries: { none: { status: 'WAITING' as const } } }
    const [n, rows] = await Promise.all([prisma.student.count({ where }), prisma.student.findMany({ where, select: stuSel, take: SAMPLE })])
    add({ key: 'studentNoGroup', severity: 'MEDIUM', en: 'Active students who are not in a group and not on the waiting list', ar: 'طلاب نشطين مش في جروب ومش في قايمة الانتظار', fixEn: 'Add them to a group or to the waiting list — or mark them withdrawn.', fixAr: 'ضيفهم لجروب أو لقايمة الانتظار — أو اعتبرهم منسحبين.' }, n, rows.map((s) => ({ id: s.id, label: sName(s), href: `/dashboard/students/${s.id}` })))
  }
  {
    const dups = await prisma.$queryRawUnsafe<{ firstName: string; lastName: string; d: string; n: bigint }[]>(
      `SELECT firstName, lastName, MIN(DATE_FORMAT(dateOfBirth,'%d/%m/%Y')) d, COUNT(*) n FROM Student WHERE enrollmentStatus='ACTIVE' GROUP BY firstName, lastName, DATE(dateOfBirth) HAVING COUNT(*) > 1 LIMIT 200`)
    const items: HealthItem[] = []
    for (const d of dups) {
      const rows = await prisma.student.findMany({ where: { ...activeStudent, firstName: d.firstName, lastName: d.lastName }, select: stuSel, take: 5 })
      for (const s of rows) if (items.length < SAMPLE) items.push({ id: s.id, label: `${sName(s)} · ${d.d}`, href: `/dashboard/students/${s.id}` })
    }
    add({ key: 'studentDuplicate', severity: 'MEDIUM', en: 'Possible duplicate students (same name and birth date)', ar: 'طلاب ممكن يكونوا متكررين (نفس الاسم وتاريخ الميلاد)', fixEn: 'Check if they are the same child; keep one and withdraw the other.', fixAr: 'اتأكد لو هما نفس الطفل؛ سيب واحد واعتبر التاني منسحب.' }, new Set(items.map((i) => i.id)).size, items)
  }
  // the waiting list (batch 5, 14/12): rows that make a number wrong or a family wait for nothing
  {
    const kid = { student: { isActive: true }, ...campusWhere(p) }
    const sel = { id: true, studentId: true, campusId: true, subjectId: true, levelId: true, classSectionId: true, student: { select: { ...stuSel, guardians: { select: { phoneNumber: true } }, enrollments: { where: { status: 'ACTIVE' as const }, select: { classSection: { select: { levelId: true, status: true } } } } } }, level: { select: { name: true, isActive: true } }, subject: { select: { name: true } } }
    const rows = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', ...kid }, orderBy: { createdAt: 'asc' }, select: sel })
    const put = (key: string, severity: Severity, list: typeof rows, t: { en: string; ar: string; fixEn: string; fixAr: string }) =>
      add({ key, severity, ...t }, list.length, list.slice(0, SAMPLE).map((w) => ({ id: w.id, label: `${sName(w.student)} · ${[w.subject.name, w.level?.name].filter(Boolean).join(' — ')}`, href: w.levelId ? `/dashboard/waiting-list?queue=${queueKey(w.campusId, w.subjectId, w.levelId)}` : '/dashboard/waiting-list?tab=children' })))
    const same = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.studentId === b.studentId && a.campusId === b.campusId && a.subjectId === b.subjectId && a.levelId === b.levelId && a.classSectionId === b.classSectionId
    put('waitingInGroup', 'HIGH', rows.filter((w) => w.levelId && w.student.enrollments.some((e) => e.classSection.status === 'ACTIVE' && e.classSection.levelId === w.levelId)), { en: 'Waiting for a level they already study', ar: 'مستنيين مستوى هم بيتعلموه دلوقتي', fixEn: 'Open the queue and take the child out of the list (added by mistake).', fixAr: 'افتح الطابور وخرّج الطفل من القايمة (اتضاف غلط).' })
    put('waitingTwice', 'MEDIUM', rows.filter((w, i) => rows.findIndex((x) => same(x, w)) < i), { en: 'The same child twice in one queue', ar: 'نفس الطفل مرتين في نفس الطابور', fixEn: 'Take the newer one out of the list; the older one keeps the place.', fixAr: 'خرّج الأحدث من القايمة، والأقدم بيحفظ الدور.' })
    put('waitingClosedLevel', 'MEDIUM', rows.filter((w) => w.level && !w.level.isActive), { en: 'Waiting for a level that was switched off', ar: 'مستنيين مستوى اتقفل', fixEn: 'Switch the level on again, or call the family and move the child to another level.', fixAr: 'شغّل المستوى تاني، أو كلّم العيلة وانقل الطفل لمستوى تاني.' })
    put('waitingNoPhone', 'HIGH', rows.filter((w) => !w.student.guardians.some((g) => g.phoneNumber)), { en: 'Waiting with no family phone: nobody can tell them about a seat', ar: 'مستنيين من غير تليفون للعيلة: محدش هيعرف يبلّغهم بالمكان', fixEn: 'Open the student and link a guardian with a phone number.', fixAr: 'افتح الطالب واربط ولي أمر برقم تليفون.' })
  }
  // S337 (owner 4/12): the front desk's weekly «fix» list
  {
    const now = new Date()
    const young = new Date(now); young.setFullYear(now.getFullYear() - BIRTH_MIN_AGE)
    const old = new Date(now); old.setFullYear(now.getFullYear() - BIRTH_MAX_AGE)
    const where = { ...activeStudent, OR: [{ dateOfBirth: { gt: young } }, { dateOfBirth: { lt: old } }] }
    const [n, rows] = await Promise.all([prisma.student.count({ where }), prisma.student.findMany({ where, select: { ...stuSel, dateOfBirth: true }, take: SAMPLE })])
    add({ key: 'studentBadBirth', severity: 'MEDIUM', en: `Birth dates that look wrong (younger than ${BIRTH_MIN_AGE} or older than ${BIRTH_MAX_AGE})`, ar: `تواريخ ميلاد شكلها غلط (أصغر من ${BIRTH_MIN_AGE} سنين أو أكبر من ${arCount(BIRTH_MAX_AGE, AR_NOUN.year)})`, fixEn: 'Open the student and correct the birth date (age groups, suggestions and birthdays use it).', fixAr: 'افتح الطالب وصحّح تاريخ الميلاد (الأعمار والاقتراحات وأعياد الميلاد بتعتمد عليه).' }, n, rows.map((s) => ({ id: s.id, label: `${sName(s)} · ${s.dateOfBirth.toLocaleDateString('en-GB', { timeZone: 'UTC' })}`, href: `/dashboard/students/${s.id}` })))
  }
  {
    const where = { isActive: true, students: { some: activeStudent } }
    const ids = (await prisma.$queryRawUnsafe<{ id: string }[]>(
      `SELECT id FROM Guardian WHERE isActive = 1 AND (phoneNumber NOT REGEXP '^\\\\+?[0-9]{10,15}$' OR (phoneNumber REGEXP '^01' AND CHAR_LENGTH(phoneNumber) <> 11)) LIMIT 1000`)).map((r) => r.id)
    const rows = ids.length ? await prisma.guardian.findMany({ where: { ...where, id: { in: ids } }, select: { id: true, firstName: true, lastName: true, phoneNumber: true, students: { select: { id: true }, take: 1 } }, take: 500 }) : []
    add({ key: 'guardianBadPhone', severity: 'HIGH', en: 'Parents whose phone number looks wrong or incomplete', ar: 'أولياء أمور رقم تليفونهم ناقص أو شكله غلط', fixEn: 'Call or ask the family and correct the number (it is their portal login and WhatsApp).', fixAr: 'كلّم الأسرة وصحّح الرقم (ده دخولهم للبوابة والواتساب).' }, rows.length, rows.slice(0, SAMPLE).map((g) => ({ id: g.id, label: `${g.firstName} ${g.lastName}`.trim() + ` · ${g.phoneNumber}`, href: g.students[0] ? `/dashboard/students/${g.students[0].id}` : `/dashboard/family-accounts?q=${encodeURIComponent(g.phoneNumber)}` })))
  }
  if (p.all) {
    // a parent account with no student and no child waiting to book (no place to limit it by: only for people who see every place)
    const where = { isActive: true, students: { none: {} }, members: { none: {} } }
    const [n, rows] = await Promise.all([prisma.guardian.count({ where }), prisma.guardian.findMany({ where, select: { id: true, firstName: true, lastName: true, phoneNumber: true }, take: SAMPLE })])
    add({ key: 'guardianNoStudent', severity: 'LOW', en: 'Parents with no student and no child added', ar: 'أولياء أمور من غير طالب ولا طفل متضاف', fixEn: 'Link the parent to their child, or stop the account if it was made by mistake.', fixAr: 'اربط ولي الأمر بابنه، أو وقّف الحساب لو اتعمل بالغلط.' }, n, rows.map((g) => ({ id: g.id, label: `${g.firstName} ${g.lastName}`.trim() + ` · ${g.phoneNumber}`, href: `/dashboard/family-accounts?q=${encodeURIComponent(g.phoneNumber)}` })))
  }
  {
    const twice = await prisma.$queryRawUnsafe<{ studentId: string; levelId: string }[]>(
      `SELECT e.studentId, c.levelId FROM StudentEnrollment e JOIN ClassSection c ON c.id = e.classSectionId
       WHERE e.status = 'ACTIVE' AND c.status = 'ACTIVE' AND c.levelId IS NOT NULL GROUP BY e.studentId, c.levelId HAVING COUNT(*) > 1 LIMIT 500`)
    const rows = twice.length ? await prisma.student.findMany({ where: { ...activeStudent, id: { in: twice.map((t) => t.studentId) } }, select: stuSel, take: SAMPLE }) : []
    const n = twice.length ? await prisma.student.count({ where: { ...activeStudent, id: { in: twice.map((t) => t.studentId) } } }) : 0
    add({ key: 'studentTwoGroupsSameLevel', severity: 'HIGH', en: 'Students in two active groups of the same level', ar: 'طلاب في جروبين شغالين لنفس المستوى', fixEn: 'Keep the right group and remove the student from the other (or the family pays twice).', fixAr: 'سيب الجروب الصح وشيل الطالب من التاني (وإلا الأسرة هتدفع مرتين).' }, n, rows.map((s) => ({ id: s.id, label: sName(s), href: `/dashboard/students/${s.id}` })))
  }
  // S51: the join date is after the student's first attended session (seen on a real student: joined 13/11, first session 24/10)
  {
    const late = await prisma.$queryRawUnsafe<{ id: string; joined: string; first: string }[]>(
      `SELECT s.id, DATE_FORMAT(DATE(s.admissionDate + INTERVAL 2 HOUR), '%d/%m/%Y') joined, DATE_FORMAT(MIN(r.attendanceDate), '%d/%m/%Y') first
       FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId JOIN Student s ON s.id = e.studentId
       WHERE s.enrollmentStatus = 'ACTIVE' GROUP BY s.id, s.admissionDate HAVING DATE(s.admissionDate + INTERVAL 2 HOUR) > MIN(r.attendanceDate) LIMIT 500`)
    const when = new Map(late.map((r) => [r.id, r]))
    const where = { ...activeStudent, id: { in: late.map((r) => r.id) } }
    const [n, rows] = late.length ? await Promise.all([prisma.student.count({ where }), prisma.student.findMany({ where, select: stuSel, take: SAMPLE })]) : [0, []]
    add({ key: 'studentJoinedAfterFirstSession', severity: 'LOW', en: 'Students whose join date is after their first session', ar: 'طلاب تاريخ انضمامهم بعد أول حصة حضروها', fixEn: 'Open the student and correct the join date (reports of new students per month use it).', fixAr: 'افتح الطالب وصحّح تاريخ الانضمام (تقارير الطلاب الجداد كل شهر بتعتمد عليه).' }, n, rows.map((s) => ({ id: s.id, label: `${sName(s)} · ${when.get(s.id)?.joined} > ${when.get(s.id)?.first}`, href: `/dashboard/students/${s.id}` })))
  }

  // groups
  {
    // final test X11: an instructor who was stopped no longer counts — his groups are "without an instructor" too
    const where = { ...activeGroup, subjectOfferings: { none: { teacher: { isActive: true } } } }
    const [n, rows] = await Promise.all([prisma.classSection.count({ where }), prisma.classSection.findMany({ where, select: grpSel, take: SAMPLE })])
    add({ key: 'groupNoInstructor', severity: 'HIGH', en: 'Active groups without an instructor (or whose instructor was stopped)', ar: 'جروبات شغالة من غير مدرب (أو المدرب اتوقف)', fixEn: 'Open the group and choose the instructor (students do not show for any instructor until then).', fixAr: 'افتح الجروب واختار المدرب (الطلاب مش هيظهروا لأي مدرب لحد كده).' }, n, rows.map((g) => ({ id: g.id, label: gName(g), href: `/dashboard/groups?group=${g.id}` })))
  }
  {
    const all = await prisma.classSection.findMany({ where: activeGroup, select: { ...grpSel, scheduleSlots: true, levelId: true, maxStudents: true, cycleSessions: true, level: { select: { numberOfSessions: true, numberOfMonths: true, pricingType: true } }, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } } })
    const noSchedule = all.filter((g) => !Array.isArray(g.scheduleSlots) || !(g.scheduleSlots as unknown[]).length)
    add({ key: 'groupNoSchedule', severity: 'HIGH', en: 'Active groups without a weekly schedule', ar: 'جروبات شغالة من غير جدول أسبوعي', fixEn: 'Edit the group and add its days and times (the calendar, reminders and end dates need them).', fixAr: 'عدّل الجروب وضيف أيامه ومواعيده (الجدول والتنبيهات وتاريخ النهاية محتاجينها).' }, noSchedule.length, noSchedule.slice(0, SAMPLE).map((g) => ({ id: g.id, label: gName(g), href: `/dashboard/groups?group=${g.id}` })))
    const noLevel = all.filter((g) => !g.levelId)
    add({ key: 'groupNoLevel', severity: 'HIGH', en: 'Active groups without a level', ar: 'جروبات شغالة من غير مستوى', fixEn: 'Edit the group and choose its level (prices, lessons and certificates come from it).', fixAr: 'عدّل الجروب واختار المستوى (الأسعار والدروس والشهادات بتيجي منه).' }, noLevel.length, noLevel.slice(0, SAMPLE).map((g) => ({ id: g.id, label: gName(g), href: `/dashboard/groups?group=${g.id}` })))
    // final test N02: a group meeting twice a week (~8 a month) on a level that counts 4 sessions a month closes its month halfway
    const mismatch = all.flatMap((g) => {
      if (!g.level || g.level.pricingType === 'FULL_LEVEL' || g.cycleSessions || !Array.isArray(g.scheduleSlots)) return []
      const perWeek = (g.scheduleSlots as unknown[]).length
      const perMonth = Math.max(1, Math.round(g.level.numberOfSessions / Math.max(1, g.level.numberOfMonths)))
      return perWeek > 0 && Math.abs(perWeek * 4.33 - perMonth) > 1.5 ? [{ g, perWeek, perMonth }] : []
    })
    add({ key: 'groupScheduleVsLevel', severity: 'MEDIUM', en: 'Groups whose weekly schedule does not match the level’s sessions per month', ar: 'جروبات جدولها الأسبوعي مش مطابق لحصص الشهر في المستوى', fixEn: 'Fix the level (sessions / months) or the group’s days, so the month closes when it really ends.', fixAr: 'صحّح المستوى (عدد الحصص / الشهور) أو أيام الجروب، علشان الشهر يقفل في وقته الحقيقي.' }, mismatch.length, mismatch.slice(0, SAMPLE).map(({ g, perWeek, perMonth }) => ({ id: g.id, label: `${gName(g)} · ${perWeek}/${L_WEEK} ≠ ${perMonth}/${L_MONTH}`, href: `/dashboard/groups?group=${g.id}` })))
    const over = all.filter((g) => g.maxStudents != null && g._count.enrollments > g.maxStudents)
    add({ key: 'groupOverFull', severity: 'LOW', en: 'Groups with more students than their limit', ar: 'جروبات فيها طلاب أكتر من الحد', fixEn: 'Raise the limit or move students to another group.', fixAr: 'زوّد الحد أو انقل طلاب لجروب تاني.' }, over.length, over.slice(0, SAMPLE).map((g) => ({ id: g.id, label: `${gName(g)} · ${g._count.enrollments}/${g.maxStudents}`, href: `/dashboard/groups?group=${g.id}` })))
  }
  {
    const where = { status: 'ACTIVE' as const, classSection: { status: 'COMPLETED' as const, ...gw } }
    const [n, rows] = await Promise.all([prisma.studentEnrollment.count({ where }), prisma.studentEnrollment.findMany({ where, select: { id: true, student: { select: stuSel }, classSection: { select: grpSel } }, take: SAMPLE })])
    add({ key: 'enrollmentInFinishedGroup', severity: 'MEDIUM', en: 'Students still active in a finished group', ar: 'طلاب لسه نشطين في جروب خلص', fixEn: 'Move them to the next group (advance cycle) or withdraw them.', fixAr: 'انقلهم للجروب اللي بعده (ترحيل الشهر) أو اعتبرهم منسحبين.' }, n, rows.map((e) => ({ id: e.id, label: `${sName(e.student)} · ${gName(e.classSection)}`, href: `/dashboard/students/${e.student.id}` })))
  }

  // money
  {
    const where = { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] as ('ISSUED' | 'PARTIALLY_PAID' | 'OVERDUE')[] }, student: { enrollmentStatus: { in: ['WITHDRAWN', 'GRADUATED'] as ('WITHDRAWN' | 'GRADUATED')[] } }, ...invoiceWhere(p) }
    const [n, rows] = await Promise.all([prisma.feeInvoice.count({ where }), prisma.feeInvoice.findMany({ where, select: { id: true, challanNumber: true, student: { select: stuSel } }, take: SAMPLE })])
    add({ key: 'invoiceLeftStudent', severity: 'MEDIUM', en: 'Unpaid invoices of students who left', ar: 'فواتير مش مدفوعة لطلاب مشيوا', fixEn: 'Cancel them, or collect if the money is really owed.', fixAr: 'الغيها، أو حصّلها لو الفلوس فعلاً مستحقة.' }, n, rows.map((i) => ({ id: i.id, label: `${i.challanNumber} · ${sName(i.student)}`, href: `/dashboard/fees/${i.id}` })))
  }
  // S478 (8/12): duplicates left from before the server guards (7/12) — same student + group + month invoice twice,
  // the same discount given twice, an instructor absence asked twice for the same day
  {
    const dup = await prisma.feeInvoice.groupBy({ by: ['studentId', 'classSectionId', 'month'], where: { classSectionId: { not: null }, status: { not: 'CANCELLED' }, ...invoiceWhere(p) }, _count: { _all: true }, having: { id: { _count: { gt: 1 } } } })
    const first = dup.slice(0, SAMPLE)
    const rows = first.length ? await prisma.feeInvoice.findMany({ where: { OR: first.map((d) => ({ studentId: d.studentId, classSectionId: d.classSectionId, month: d.month })), status: { not: 'CANCELLED' } }, select: { id: true, challanNumber: true, month: true, studentId: true, classSectionId: true, student: { select: stuSel } }, orderBy: { createdAt: 'asc' } }) : []
    const seen = new Set<string>()
    const items = rows.filter((r) => { const k = `${r.studentId}|${r.classSectionId}|${r.month}`; if (seen.has(k)) return false; seen.add(k); return true })
      .map((i) => ({ id: i.id, label: `${sName(i.student)} · ${i.month} · ${i.challanNumber}`, href: `/dashboard/students/${i.studentId}?tab=fees` }))
    add({ key: 'invoiceDuplicate', severity: 'HIGH', en: 'The same student has two invoices for the same group and month', ar: 'طالب عليه فاتورتين لنفس الجروب ونفس الشهر', fixEn: 'Open the student’s invoices and cancel the extra one (move any money paid on it first).', fixAr: 'افتح فواتير الطالب والغي الزيادة (انقل أي فلوس اتدفعت عليها الأول).' }, dup.length, items)
  }
  {
    const dup = await prisma.discountAssignment.groupBy({ by: ['discountTypeId', 'studentId', 'classSectionId', 'trackId'], where: { status: 'ACTIVE', OR: [{ studentId: { not: null } }, { classSectionId: { not: null } }] }, _count: { _all: true }, having: { id: { _count: { gt: 1 } } } })
    const seeAll = dup.filter((d) => d.studentId)
    const kids = seeAll.length ? await prisma.student.findMany({ where: { id: { in: seeAll.map((d) => d.studentId!) }, ...studentWhere(p) }, select: { id: true, ...stuSel } }) : []
    const mine = new Set(kids.map((k) => k.id))
    const list = dup.filter((d) => !d.studentId || mine.has(d.studentId))
    add({ key: 'discountDuplicate', severity: 'MEDIUM', en: 'The same discount is given twice to the same student / group', ar: 'نفس الخصم متدي مرتين لنفس الطالب / الجروب', fixEn: 'End the extra one on the Discounts page.', fixAr: 'وقّف الزيادة من صفحة الخصومات.' }, list.length,
      list.slice(0, SAMPLE).map((d, i) => { const k = kids.find((x) => x.id === d.studentId); return { id: `${d.discountTypeId}-${i}`, label: k ? sName(k) : 'Group', href: '/dashboard/discounts' } }))
  }
  {
    const dup = await prisma.teacherAbsence.groupBy({ by: ['teacherId', 'date', 'classSectionId'], where: { status: { in: ['PENDING', 'APPROVED'] }, teacher: teacherWhere(p) }, _count: { _all: true }, having: { id: { _count: { gt: 1 } } } })
    const ts = dup.length ? await prisma.teacher.findMany({ where: { id: { in: dup.slice(0, SAMPLE).map((d) => d.teacherId) } }, select: { id: true, firstName: true, lastName: true } }) : []
    add({ key: 'absenceDuplicate', severity: 'LOW', en: 'An instructor absence recorded twice for the same day', ar: 'غياب مدرب متسجّل مرتين لنفس اليوم', fixEn: 'Cancel the extra request on the absence requests page.', fixAr: 'الغي الطلب الزيادة من صفحة طلبات الغياب.' }, dup.length,
      dup.slice(0, SAMPLE).map((d, i) => { const t = ts.find((x) => x.id === d.teacherId); return { id: `${d.teacherId}-${i}`, label: `${t ? `${t.firstName} ${t.lastName}`.trim() : ''} · ${d.date.toLocaleDateString('en-GB', { timeZone: 'UTC' })}`, href: '/dashboard/absence-requests' } }))
  }
  {
    // S2710: a One-to-One session moved back to a day it had left before (until 25/12) is on a day that is still cancelled, so nobody sees it.
    // Only a list: the extra session came AFTER the cancelling (a session that came first and was then moved away is right as it is).
    const off = await prisma.cancelledSession.findMany({ where: { date: { gte: new Date(`${cairoToday()}T00:00:00Z`) }, classSection: { kind: 'ONE_TO_ONE', isActive: true, ...gw } }, select: { classSectionId: true, date: true, createdAt: true, classSection: { select: { className: true, enrollments: { where: { status: 'ACTIVE' }, select: { student: { select: { firstName: true, lastName: true } } } } } } } })
    const extra = off.length ? await prisma.extraSession.findMany({ where: { classSectionId: { in: off.map((c) => c.classSectionId) }, reason: { in: ['One-to-One postponed', 'Instructor apology'] } }, select: { classSectionId: true, date: true, time: true, createdAt: true } }) : []
    const hidden = off.flatMap((c) => { const x = extra.find((e) => e.classSectionId === c.classSectionId && +e.date === +c.date && e.createdAt > c.createdAt); return x ? [{ ...c, time: x.time }] : [] }).sort((a, b) => +a.date - +b.date)
    add({ key: 'oneToOneHidden', severity: 'HIGH', en: 'One-to-One sessions that were moved but are not in the timetable', ar: 'حصص One-to-One اتنقلت ومش ظاهرة في الجدول', fixEn: 'Check the day with the family and the instructor. Nothing is changed by itself.', fixAr: 'اتأكد من الميعاد مع الأهل والمدرب. مفيش حاجة بتتغير لوحدها.' }, hidden.length,
      hidden.slice(0, SAMPLE).map((h) => ({ id: `${h.classSectionId}-${h.date.toISOString().slice(0, 10)}`, label: `${h.classSection.enrollments.map((e) => sName(e.student)).join(' + ') || h.classSection.className} · ${h.date.toLocaleDateString('en-GB', { timeZone: 'UTC' })} ${h.time}`, href: `/dashboard/groups?group=${h.classSectionId}` })))
  }
  {
    // S1125: a partner body's own teacher is never paid by TechNova → never «no pay rule»
    const where = { isActive: true, partnerId: null, defaultFixedAmount: null, defaultPercentOfStudentPayment: null, defaultPerSessionAmount: null, subjectOfferings: { some: { classSection: { status: 'ACTIVE' as const } } }, ...teacherWhere(p) }
    const [n, rows] = await Promise.all([prisma.teacher.count({ where }), prisma.teacher.findMany({ where, select: { id: true, firstName: true, lastName: true }, take: SAMPLE })])
    add({ key: 'teacherNoPay', severity: 'MEDIUM', en: 'Instructors teaching groups with no pay rule', ar: 'مدربين بيدرّسوا جروبات من غير قاعدة أجر', fixEn: 'Set the instructor’s pay (fixed, % or per session) — or a pay rule on each group.', fixAr: 'حدد أجر المدرب (ثابت أو نسبة أو بالحصة) — أو قاعدة أجر على كل جروب.' }, n, rows.map((t) => ({ id: t.id, label: `${t.firstName} ${t.lastName}`.trim(), href: `/dashboard/teachers/${t.id}/compensation` })))
  }
  {
    // owner 23/11 (final test C05): a place where only the Super Admin can approve a cancelled payment / a refund
    // (the Online place had nobody else). The owner names the person; this warns until someone is set.
    const campuses = await prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true } })
    const approvers = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'BRANCH_MANAGER'] } }, select: { id: true, role: true } })
    let all = false
    const covered = new Set<string>()
    for (const u of approvers) {
      const pl = await loadPlaces(u)
      if (pl.all) { all = true; break }
      for (const c of pl.campusIds) covered.add(c)
    }
    const bare = all ? [] : campuses.filter((c) => !covered.has(c.id) && (p.all || p.campusIds.includes(c.id)))
    add({ key: 'placeNoApprover', severity: 'MEDIUM', en: 'Places where only the Super Admin can approve cancelled payments and refunds', ar: 'أماكن مفيهاش حد غير السوبر أدمن يوافق على إلغاء الدفعات والاسترداد', fixEn: 'Give this place to an admin or branch manager (Accounts → the person → places).', fixAr: 'ادّي المكان ده لأدمن أو مدير فرع (إدارة الحسابات ← الشخص ← الأماكن).' }, bare.length, bare.slice(0, SAMPLE).map((c) => ({ id: c.id, label: c.name, href: `/dashboard/campuses/${c.id}` })))
  }
  {
    const n = await prisma.moneyMovement.count({ where: { accountId: null, ...(p.all ? {} : { campusId: { in: p.campusIds.length ? p.campusIds : ['__none__'] } }) } })
    // S2 (owner 28/11): the money rules ("ميزان الفلوس") — company-wide, so only for people who see every place.
    // A broken rule should never happen: the person is asked to tell the developer with the rows shown.
    if (p.all) {
      const { runMoneyRules } = await import('./money-rules')
      const results = await runMoneyRules(prisma)
      const broken = results.filter((r) => r.bad !== 0).length
      add({ key: 'moneyBalance', severity: 'HIGH', en: `Money check: rules broken (of ${results.length})`, ar: `ميزان الفلوس: قواعد مش سليمة (من ${results.length})`, fixEn: 'Each broken rule is listed on its own above.', fixAr: 'كل قاعدة مش سليمة متفصّلة لوحدها.' }, broken, [])
      for (const r of results) {
        if (r.bad === 0) continue
        add({ key: `money:${r.key}`, severity: 'HIGH', en: `Money check: ${r.en}`, ar: `ميزان الفلوس: ${r.ar}`, fixEn: r.bad < 0 ? `The check could not run (${r.error ?? ''}). Tell the developer.` : 'This should never happen. Do not fix it by hand: send these rows to the developer.', fixAr: r.bad < 0 ? 'الفحص ماشتغلش. بلّغ المطوّر.' : 'ده مفروض مايحصلش أبدًا. ماتصلّحهوش بإيدك: ابعت الصفوف دي للمطوّر.' }, Math.max(r.bad, 1), r.sample.map((s, i) => ({ id: `${r.key}-${i}`, label: Object.values(s).slice(0, 4).map(String).join(' · '), href: '/dashboard/data-health' })))
      }
    }
    add({ key: 'moneyNotPlaced', severity: 'LOW', en: 'Money movements not placed in a cash box / account', ar: 'حركات فلوس مش متسجلة على خزنة / حساب', fixEn: 'Link each payment method to its account in Settings → Payments.', fixAr: 'اربط كل طريقة دفع بحسابها من الإعدادات ← الدفع.' }, n, n ? [{ id: 'routes', label: `${n}`, href: '/dashboard/admin/finance-settings#accounts' }] : [])
    // night 25/12: «paid from» was changed after the money was booked, and moving it would change a counted box / a closed month
    if (sees.treasury) {
      const { paidFromToDecide, PAID_FROM_WHY } = await import('@/lib/treasury/paid-from')
      const rows = (await paidFromToDecide()).filter((r) => (p.all || (!!r.campusId && p.campusIds.includes(r.campusId))) && (r.kind !== 'SALARY' || sees.salaries))
      const box = new Map((rows.length ? await prisma.moneyAccount.findMany({ select: { id: true, name: true } }) : []).map((a) => [a.id, a.name]))
      const at = (id: string | null) => (id ? box.get(id) ?? '—' : '—')
      add({ key: 'paidFromDiffers', severity: 'MEDIUM', en: 'Expenses / salaries whose «paid from» is not the box the money left', ar: 'مصاريف أو مرتبات «اتدفعت منين» فيها غير الخزنة اللي الفلوس خرجت منها', fixEn: 'They were not moved by the system: a box was counted after them, the month is closed, or the bank matched them. Put «paid from» back as it was. If the money really left the other box, also make a transfer between the two boxes for the same amount, dated today.', fixAr: 'السيستم مانقلهاش لوحده: الخزنة اتعدّت بعدها، أو الشهر مقفول، أو البنك طابقها. رجّع «اتدفعت منين» زي ما كانت. ولو الفلوس خرجت فعلًا من الخزنة التانية، اعمل كمان تحويل بين الخزنتين بنفس المبلغ بتاريخ النهاردة.' }, rows.length,
        rows.slice(0, SAMPLE).map((r) => ({ id: r.id, label: `${r.name} · ${r.amount} · ${at(r.fromAccountId)} → ${at(r.toAccountId)} · ${PAID_FROM_WHY[r.verdict as keyof typeof PAID_FROM_WHY].join(' / ')}`, href: r.kind === 'SALARY' ? '/dashboard/accountant/salary-slips' : '/dashboard/accountant/expenses' })))
    }
  }
  // partners (S1125, owner 18/12): what makes a partner's statement or teaching wrong
  {
    const pPlaces = await prisma.campus.findMany({ where: { kind: 'PARTNER', isActive: true, partnerId: { not: null }, ...campusWhere(p, 'id') }, select: { id: true, name: true, partnerId: true } })
    if (pPlaces.length) {
      const groups = await prisma.classSection.findMany({ where: { ...activeGroup, campusId: { in: pPlaces.map((c) => c.id) } }, select: { ...grpSel, campusId: true, programmeId: true, levelId: true, subjectOfferings: { select: { teacherId: true, teacher: { select: { partnerId: true, firstName: true, lastName: true } } } } } })
      const partnerIds = [...new Set(pPlaces.map((c) => c.partnerId as string))]
      const [deals, progs] = await Promise.all([
        prisma.partnerDeal.findMany({ where: { isActive: true, partnerId: { in: partnerIds } }, select: { partnerId: true, campusId: true } }),
        prisma.partnerProgramme.findMany({ where: { isActive: true, partnerId: { in: partnerIds } }, select: { partnerId: true } }),
      ])
      // 1) a partner place teaching groups with no active deal (its statement cannot be made)
      const noDeal = pPlaces.filter((c) => groups.some((g) => g.campusId === c.id) && !deals.some((d) => d.partnerId === c.partnerId && (d.campusId === null || d.campusId === c.id)))
      add({ key: 'partnerPlaceNoDeal', severity: 'HIGH', en: 'Partner places with running groups but no active deal', ar: 'أماكن شركاء فيها جروبات شغّالة ومفيش اتفاق شغّال', fixEn: 'Open the partner → Deal tab and add (or switch on) the deal — no statement can be made without it.', fixAr: 'افتح الشريك ← تاب «الاتفاق» وضيف (أو شغّل) الاتفاق — من غيره مفيش كشف حساب.' }, noDeal.length, noDeal.slice(0, SAMPLE).map((c) => ({ id: c.id, label: c.name, href: `/dashboard/partners/${c.partnerId}` })))
      // 2) a group at a partner that has programmes, not tied to one (who pays / which deal is then a guess)
      const withProgs = new Set(progs.map((x) => x.partnerId))
      const noProg = groups.filter((g) => !g.programmeId && withProgs.has(pPlaces.find((c) => c.id === g.campusId)?.partnerId as string))
      add({ key: 'partnerGroupNoProgramme', severity: 'MEDIUM', en: 'Groups at a partner with programmes, not tied to a programme', ar: 'جروبات عند شريك ليه برامج ومش متربطة ببرنامج', fixEn: 'Open the partner → «Cooperation and portal» → the partner’s groups, and choose each group’s programme.', fixAr: 'افتح الشريك ← «التعاون والبوابة» ← جروبات الجهة، واختار برنامج كل جروب.' }, noProg.length, noProg.slice(0, SAMPLE).map((g) => ({ id: g.id, label: gName(g), href: `/dashboard/partners/${pPlaces.find((c) => c.id === g.campusId)?.partnerId}` })))
      // 3) a body's own teacher on a group she may not teach (no qualification for the level, or not her body) — set before the rule
      const { bodyTeacherRefusal } = await import('@/lib/partners/body-teacher-engine')
      const bad: HealthItem[] = []
      for (const g of groups) for (const o of g.subjectOfferings) {
        if (!o.teacherId || !o.teacher?.partnerId) continue
        if (await bodyTeacherRefusal(o.teacherId, g.campusId, g.levelId)) bad.push({ id: `${g.id}-${o.teacherId}`, label: `${o.teacher.firstName} ${o.teacher.lastName}`.trim() + ` · ${gName(g)}`, href: `/dashboard/groups?group=${g.id}` })
      }
      add({ key: 'bodyTeacherNotAllowed', severity: 'HIGH', en: 'A partner’s own teacher on a group she may not teach (no qualification for the level)', ar: 'مدرّسة جهة على جروب مش مسموحلها تدرّسه (مالهاش شهادة تأهيل للمستوى)', fixEn: 'Give her the qualification certificate for the level (Certificates → instructors), or choose another instructor.', fixAr: 'اديها شهادة التأهيل للمستوى (الشهادات ← المدربين)، أو اختار مدرب تاني.' }, bad.length, bad.slice(0, SAMPLE))
    }
  }
  // S2116 (23/12): a TechNova branch with no WhatsApp mobile — families' «WhatsApp the branch» buttons are hidden (it falls back to the landline)
  {
    const rows = await prisma.campus.findMany({ where: { AND: [{ isActive: true, kind: 'MAIN' }, campusWhere(p, 'id')] }, select: { id: true, name: true, whatsapp: true } })
    const bad = rows.filter((c) => !/^01[0125]\d{8}$/.test((c.whatsapp ?? '').replace(/[\s-]/g, '').replace(/^\+?20/, '0')))
    add({ key: 'branchNoWhatsapp', severity: 'MEDIUM', en: 'Branches without a WhatsApp mobile number', ar: 'فروع من غير رقم موبايل واتساب', fixEn: 'Open the branch and add its WhatsApp mobile (families see a «WhatsApp the branch» button only then).', fixAr: 'افتح الفرع وضيف موبايل الواتساب بتاعه (زرار «واتساب الفرع» عند الأهالي مش بيظهر غير كده).' }, bad.length, bad.slice(0, SAMPLE).map((c) => ({ id: c.id, label: c.name, href: `/dashboard/campuses/${c.id}` })))
  }
  // S2128 (23/12): an active staff account with no name anywhere — alerts, logs and «who did it» show «الإدارة» or an e-mail instead (only for whoever sees every place)
  if (p.all) {
    const users = await prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'ACCOUNTANT', 'SECRETARY', 'BRANCH_MANAGER', 'MARKETING'] }, OR: [{ displayName: null }, { displayName: '' }] }, select: { id: true, email: true } })
    const ids = users.map((u) => u.id), who = { where: { userId: { in: ids } }, select: { userId: true, firstName: true } }
    const named = new Set((await Promise.all([prisma.admin.findMany(who), prisma.secretary.findMany(who), prisma.accountant.findMany(who), prisma.branchManager.findMany(who), prisma.marketingStaff.findMany(who), prisma.teacher.findMany(who)])).flat().filter((x) => x.firstName?.trim()).map((x) => x.userId))
    const bad = users.filter((u) => !named.has(u.id))
    add({ key: 'staffNoName', severity: 'LOW', en: 'Staff accounts with no name', ar: 'حسابات موظفين من غير اسم', fixEn: 'Open the account and write the person\'s name (alerts and logs show «Management» or the e-mail until then).', fixAr: 'افتح الحساب واكتب اسم الموظف (التنبيهات والسجلات بتكتب «الإدارة» أو الإيميل لحد كده).' }, bad.length, bad.slice(0, SAMPLE).map((u) => ({ id: u.id, label: u.email, href: `/dashboard/staff/${u.id}` })))
  }
  return out
}

export async function dataHealth(user: Who) {
  const p = await loadPlaces(user)
  const checks = await run(p, user.role)
  const order: Record<Severity, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 }
  checks.sort((a, b) => (a.count ? 0 : 1) - (b.count ? 0 : 1) || order[a.severity] - order[b.severity])
  return { checks, problems: checks.reduce((n, c) => n + (c.count ? 1 : 0), 0) }
}

/** S337: only the front desk's problems (kept 10 minutes per person: the full check is heavy). */
export async function deskFixList(user: Who) {
  const { cached } = await import('@/lib/cache/ttl')
  return cached(`desk-fix:${user.id}`, 10 * 60_000, async () => {
    const all = await run(await loadPlaces(user), user.role)
    const checks = DESK_KEYS.map((k) => all.find((c) => c.key === k)).filter((c): c is HealthCheck => !!c)
    return { checks, problems: checks.reduce((n, c) => n + (c.count ? 1 : 0), 0), items: checks.reduce((n, c) => n + c.count, 0) }
  })
}
