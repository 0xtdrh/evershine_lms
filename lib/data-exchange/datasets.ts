/**
 * Phase 6: the server side of each dataset — the dropdown lists (only the person's places), the export rows (only
 * the person's places) and how one import row is saved. Imports call THE SAME API handlers the screens use
 * (students, groups, instructors, tracks / courses / levels), so every business rule applies to imported rows too:
 * TN/YYYY/NNNN numbers, parent by phone, full group → waiting list, invoices, places, shift from the schedule, …
 * Server-only.
 */

import { movementNote } from '@/lib/treasury/salary-note'
import { randomBytes } from 'crypto'
import { callRoute } from '@/lib/api/call-route'
import { NextRequest } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { loadPlaces } from '@/lib/places/server'
import { campusWhere, groupWhere, invoiceWhere, studentWhere, teacherWhere, type Places } from '@/lib/places/rules'
import { waitingWhere } from '@/lib/waiting/count'
import { staffNames } from '@/lib/contacts/contact-log'
import { parseSchedule, type RefLists } from './parse'
import type { DatasetKey } from './registry'
import { accountOnly, childListExport, mayExportMedical } from '@/lib/sensitive/rules'

type Who = { id: string; role: string }
export interface ExportFilters { campusId?: string | null; from?: string | null; to?: string | null; groupId?: string | null; status?: string | null; lang?: string | null }
export type ImportOutcome = { ok: true; id?: string; note?: string } | { ok: false; reason: string }

const day = (d: string) => new Date(`${d}T00:00:00.000Z`)
const dateRange = (f: ExportFilters) => (f.from || f.to ? { ...(f.from && { gte: day(f.from) }), ...(f.to && { lt: new Date(day(f.to).getTime() + 86_400_000) }) } : undefined)
const ymd = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '')
const money = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100
const fullName = (p: { firstName: string; lastName: string } | null | undefined) => (p ? `${p.firstName} ${p.lastName}`.trim() : '')
const groupLabel = (g: { className: string; sectionName: string } | null | undefined) => (g ? `${g.className} ${g.sectionName}`.trim() : '')
const AND = (...parts: Record<string, unknown>[]) => ({ AND: parts.filter((p) => Object.keys(p).length) })

/** The dropdown lists for the template and the names an upload may use — only inside the person's places. */
export async function refLists(user: Who): Promise<{ refs: RefLists; places: Places }> {
  const places = await loadPlaces(user)
  const [campuses, groups, levels] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true, ...campusWhere(places, 'id') }, select: { id: true, name: true, code: true }, orderBy: { name: 'asc' } }),
    prisma.classSection.findMany({ where: { kind: 'GROUP', status: 'ACTIVE', isActive: true, levelId: { not: null }, ...groupWhere(places) }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true } } }, orderBy: { className: 'asc' } }),
    prisma.level.findMany({ where: { isActive: true }, select: { id: true, name: true, subject: { select: { name: true, code: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] }),
  ])
  return {
    places,
    refs: {
      campus: campuses.map((c) => ({ id: c.id, name: c.name, aliases: c.code ? [c.code] : [] })),
      group: groups.map((g) => ({ id: g.id, name: `${groupLabel(g)} · ${g.campus?.name ?? ''}`, aliases: [groupLabel(g)] })),
      level: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}`, aliases: [`${l.subject?.code ?? ''} — ${l.name}`] })),
    },
  }
}

// ── export ─────────────────────────────────────────────────────────────────────────────────────────────────────

const LIMIT = 10000

export async function exportRows(key: DatasetKey, user: Who, f: ExportFilters): Promise<Record<string, unknown>[]> {
  const places = await loadPlaces(user)
  const onlyCampus = f.campusId ? { campusId: f.campusId } : {}
  switch (key) {
    case 'students': {
      const rows = await prisma.student.findMany({
        where: AND(studentWhere(places), onlyCampus, f.status ? { enrollmentStatus: f.status as never } : {}, f.groupId ? { enrollments: { some: { classSectionId: f.groupId, status: 'ACTIVE' } } } : {}) as Prisma.StudentWhereInput,
        include: { campus: { select: { name: true } }, guardians: { select: { firstName: true, lastName: true, phoneNumber: true }, take: 1 }, enrollments: { where: { status: 'ACTIVE' }, select: { classSection: { select: { className: true, sectionName: true } } } } },
        orderBy: { createdAt: 'asc' }, take: LIMIT,
      })
      return rows.map((s) => ({
        registrationNumber: s.registrationNumber, firstName: s.firstName, lastName: s.lastName, fullNameAr: s.fullNameAr, fatherName: s.fatherName,
        gender: s.gender, dateOfBirth: ymd(s.dateOfBirth), phoneNumber: s.phoneNumber, emergencyContact: s.emergencyContact, address: s.address, city: s.city,
        campus: s.campus?.name ?? '', group: s.enrollments.map((e) => groupLabel(e.classSection)).join('، '),
        guardianFirstName: s.guardians[0]?.firstName ?? '', guardianLastName: s.guardians[0]?.lastName ?? '', guardianPhone: s.guardians[0]?.phoneNumber ?? '',
        email: s.email ?? '', schoolName: s.schoolName ?? '', regularSchoolGrade: s.regularSchoolGrade ?? '', medicalNotes: mayExportMedical(user.role) ? s.medicalNotes ?? '' : '', // step 8: management only
        status: s.enrollmentStatus, joinedAt: ymd(s.createdAt),
      })).map((r) => (childListExport(user.role) === 'FULL' ? r : accountOnly(r))) // S2667
    }
    case 'guardians': {
      const rows = await prisma.guardian.findMany({
        where: { students: { some: AND(studentWhere(places), onlyCampus) as Prisma.StudentWhereInput } },
        include: { students: { select: { firstName: true, lastName: true, campus: { select: { name: true } } } }, user: { select: { email: true } } },
        orderBy: { firstName: 'asc' }, take: LIMIT,
      })
      return rows.map((g) => ({
        name: fullName(g), phone: g.phoneNumber, email: g.user?.email && !g.user.email.endsWith('.local') ? g.user.email : '',
        children: g.students.map(fullName).join('، '), campus: [...new Set(g.students.map((s) => s.campus?.name ?? ''))].join('، '), active: g.isActive,
      }))
    }
    case 'groups': {
      const rows = await prisma.classSection.findMany({
        where: AND(groupWhere(places), onlyCampus, { kind: 'GROUP', levelId: { not: null }, isActive: true }, f.status ? { status: f.status as never } : {}) as Prisma.ClassSectionWhereInput,
        include: {
          campus: { select: { name: true } }, level: { select: { name: true, subject: { select: { name: true } } } },
          subjectOfferings: { where: { teacherId: { not: null } }, select: { teacher: { select: { firstName: true, lastName: true } } }, take: 1, orderBy: { createdAt: 'desc' } },
          _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
        },
        orderBy: { className: 'asc' }, take: LIMIT,
      })
      const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت']
      return rows.map((g) => ({
        name: g.className, section: g.sectionName, campus: g.campus?.name ?? '', level: `${g.level?.subject?.name ?? ''} — ${g.level?.name ?? ''}`,
        schedule: ((g.scheduleSlots as { dayOfWeek: number; time: string }[] | null) ?? []).map((s) => `${DAYS[s.dayOfWeek] ?? ''} ${s.time}`).join('، '),
        maxStudents: g.maxStudents ?? '', instructor: fullName(g.subjectOfferings[0]?.teacher), students: g._count.enrollments, status: g.status, startDate: ymd(g.startDate),
      }))
    }
    case 'instructors': {
      const rows = await prisma.teacher.findMany({
        where: AND(teacherWhere(places), onlyCampus) as Prisma.TeacherWhereInput,
        include: { campus: { select: { name: true } }, user: { select: { email: true } }, subjectOfferings: { where: { classSection: { status: 'ACTIVE' } }, select: { classSection: { select: { className: true, sectionName: true } } } } },
        orderBy: { firstName: 'asc' }, take: LIMIT,
      })
      return rows.map((t) => ({
        firstName: t.firstName, lastName: t.lastName, nationalId: t.cnic, gender: t.gender, dateOfBirth: ymd(t.dateOfBirth), phoneNumber: t.phoneNumber,
        email: t.user?.email ?? t.email ?? '', address: t.address, city: t.city, emergencyContact: t.emergencyContact, designation: t.designation,
        joiningDate: ymd(t.joiningDate), campus: t.campus?.name ?? '', qualification: t.qualification ?? '', specialization: t.specialization ?? '',
        groups: [...new Set(t.subjectOfferings.map((o) => groupLabel(o.classSection)))].join('، '), active: t.isActive,
      }))
    }
    case 'courseStructure': {
      const rows = await prisma.level.findMany({ where: { isActive: true }, include: { subject: { select: { name: true, code: true, track: { select: { name: true } } } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] })
      return rows.map((l) => ({
        track: l.subject?.track?.name ?? '', course: l.subject?.name ?? '', courseCode: l.subject?.code ?? '', level: l.name, order: l.order,
        sessions: l.numberOfSessions, months: l.numberOfMonths, pricing: l.pricingType,
        price: money(l.pricingType === 'FULL_LEVEL' ? l.fullLevelPrice : l.monthlyPrice),
      }))
    }
    case 'invoices': {
      const rows = await prisma.feeInvoice.findMany({
        where: AND(invoiceWhere(places), f.campusId ? { student: { campusId: f.campusId } } : {}, dateRange(f) ? { createdAt: dateRange(f) } : {}, f.status ? { status: f.status as never } : {}) as Prisma.FeeInvoiceWhereInput,
        include: { student: { select: { firstName: true, lastName: true, registrationNumber: true } }, classSection: { select: { className: true, sectionName: true } } },
        orderBy: { createdAt: 'desc' }, take: LIMIT,
      })
      return rows.map((i) => ({
        number: i.challanNumber, student: fullName(i.student), registrationNumber: i.student?.registrationNumber ?? '', group: groupLabel(i.classSection), month: i.month,
        total: money(i.totalAmount), discount: money(i.discount), paid: money(i.paidAmount), refunded: money(i.refundedAmount),
        remaining: money(Number(i.totalAmount) - Number(i.paidAmount)), status: i.status, dueDate: ymd(i.dueDate), createdAt: ymd(i.createdAt),
      }))
    }
    case 'payments': {
      const rows = await prisma.feePayment.findMany({
        where: AND({ status: 'COMPLETED', invoice: AND(invoiceWhere(places), f.campusId ? { student: { campusId: f.campusId } } : {}) }, dateRange(f) ? { paymentDate: dateRange(f) } : {}) as Prisma.FeePaymentWhereInput,
        include: { invoice: { select: { challanNumber: true, student: { select: { firstName: true, lastName: true, registrationNumber: true } } } } },
        orderBy: { paymentDate: 'desc' }, take: LIMIT,
      })
      const names = await staffNames(rows.map((p) => p.receivedBy).filter((x): x is string => !!x))
      return rows.map((p) => ({
        receipt: p.receiptNumber ?? '', date: ymd(p.paymentDate), student: fullName(p.invoice?.student), registrationNumber: p.invoice?.student?.registrationNumber ?? '',
        invoice: p.invoice?.challanNumber ?? '', amount: money(p.amount), method: p.paymentMethod, source: p.source ?? '', receivedBy: (p.receivedBy && names.get(p.receivedBy)) ?? '',
      }))
    }
    case 'attendance': {
      const range = dateRange(f) ?? { gte: new Date(Date.now() - 31 * 86_400_000) }
      const rows = await prisma.enrollmentAttendanceRecord.findMany({
        where: { attendanceDate: range, studentEnrollment: { ...(f.groupId ? { classSectionId: f.groupId } : {}), classSection: AND(groupWhere(places), onlyCampus) as Prisma.ClassSectionWhereInput } },
        include: { studentEnrollment: { select: { student: { select: { firstName: true, lastName: true, registrationNumber: true } }, classSection: { select: { className: true, sectionName: true } } } } },
        orderBy: [{ attendanceDate: 'desc' }], take: LIMIT,
      })
      return rows.map((r) => ({
        date: ymd(r.attendanceDate), group: groupLabel(r.studentEnrollment.classSection), student: fullName(r.studentEnrollment.student),
        registrationNumber: r.studentEnrollment.student?.registrationNumber ?? '', status: r.status, note: r.remarks ?? '',
      }))
    }
    case 'waitingList': {
      const rows = await prisma.waitingListEntry.findMany({
        where: waitingWhere(AND(campusWhere(places), onlyCampus) as Prisma.WaitingListEntryWhereInput),
        include: { student: { select: { firstName: true, lastName: true, guardians: { select: { phoneNumber: true }, take: 1 } } }, level: { select: { name: true } }, subject: { select: { name: true } }, campus: { select: { name: true } } },
        orderBy: { createdAt: 'asc' }, take: LIMIT,
      })
      const groups = new Map((await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true } })).map((g) => [g.id, groupLabel(g)]))
      // one row per child and queue, the number every screen says; the groups he asked for are together in it
      const same = (a: (typeof rows)[number], b: (typeof rows)[number]) => a.studentId === b.studentId && a.campusId === b.campusId && a.subjectId === b.subjectId && a.levelId === b.levelId
      return rows.filter((w, i) => rows.findIndex((x) => same(x, w)) === i).map((w) => ({
        student: fullName(w.student), phone: w.student?.guardians[0]?.phoneNumber ?? '', level: `${w.subject?.name ?? ''} — ${w.level?.name ?? ''}`,
        group: rows.filter((x) => same(x, w)).map((x) => x.classSectionId && groups.get(x.classSectionId)).filter(Boolean).join(' / '), campus: w.campus?.name ?? '', since: ymd(w.createdAt),
      }))
    }
    case 'inventoryItems': {
      const { listItems } = await import('@/lib/inventory/engine')
      return (await listItems({ all: true, places })).map((i) => ({ code: i.code, nameAr: i.nameAr, nameEn: i.nameEn, form: i.form, category: i.category, unitCost: i.unitCost ?? '', salePrice: i.salePrice ?? '', rentMonthly: i.rentMonthly ?? '', minStock: i.minStock, maintenanceEveryDays: i.maintenanceEveryDays ?? '', units: i.units, pieces: i.pieces }))
    }
    case 'inventoryUnits': {
      const { listUnits } = await import('@/lib/inventory/engine')
      const { LOC_LABEL, CONDITION_LABEL } = await import('@/lib/inventory/rules')
      return (await listUnits(places, { campusId: f.campusId || undefined })).map((u) => ({ code: u.code, item: u.itemAr, campus: u.campusName, serial: u.serial ?? '', label: u.label ?? '', shelf: u.shelf ?? '', where: LOC_LABEL[u.locType as keyof typeof LOC_LABEL]?.[1] ?? u.locType, holder: u.holderName, condition: CONDITION_LABEL[u.condition as keyof typeof CONDITION_LABEL]?.[1] ?? u.condition, missing: u.missingCount, cost: u.cost ?? '' }))
    }
    case 'inventoryMoves': {
      const { listMoves } = await import('@/lib/inventory/engine')
      const { MOVE_LABEL } = await import('@/lib/inventory/rules')
      return (await listMoves(places, { campusId: f.campusId || undefined, from: f.from || undefined, to: f.to || undefined, take: LIMIT })).map((m) => ({ at: m.at.toISOString().slice(0, 16).replace('T', ' '), kind: MOVE_LABEL[m.kind as keyof typeof MOVE_LABEL]?.[1] ?? m.kind, item: m.itemAr, unit: m.unitCode ?? '', qty: m.qty, campus: m.campusName, from: m.from, to: m.to, missing: m.missing, by: m.by, note: m.note ?? '' }))
    }
    case 'movements': {
      const accounts = await prisma.moneyAccount.findMany({ where: places.all ? (f.campusId ? { campusId: f.campusId } : {}) : { campusId: { in: f.campusId ? [f.campusId].filter((c) => places.campusIds.includes(c)) : places.campusIds } }, select: { id: true, name: true } })
      const names = new Map(accounts.map((a) => [a.id, a.name]))
      const rows = await prisma.moneyMovement.findMany({ where: { accountId: { in: accounts.map((a) => a.id) }, ...(dateRange(f) ? { date: dateRange(f) } : {}) }, orderBy: { date: 'desc' }, take: LIMIT })
      return rows.map((m) => ({ date: ymd(m.date), account: (m.accountId && names.get(m.accountId)) ?? '', direction: m.direction, amount: money(m.amount), kind: m.kind, method: m.method ?? '', note: movementNote(user.role, m.kind, m.note) ?? '' }))
    }
    case 'incidents': {
      const { KIND_TEXT, SEVERITY_TEXT, STATE_TEXT: ST, withoutNames } = await import('@/lib/incidents/rules')
      const { rows } = await (await import('@/lib/incidents/engine')).listIncidents(user, { campusId: f.campusId ?? undefined, from: f.from ?? undefined, to: f.to ?? undefined })
      const t = f.lang === 'en' ? 'en' as const : 'ar' as const
      // the file leaves the system: a child's name written inside the text is taken out
      const names = await (await import('@/lib/incidents/engine')).namesAround(rows.map((r) => r.id))
      const clean = (r: (typeof rows)[number], s: string | null) => withoutNames(s ?? '', (names.get(r.id) ?? []).flatMap((k) => k.names))
      return rows.map((r) => ({ number: r.number, date: cairoToday(r.at), kind: KIND_TEXT[r.kind][t], severity: SEVERITY_TEXT[r.severity as 'LIGHT'][t], place: r.place, group: r.group ?? '', children: r.students.length, text: clean(r, r.text), action: clean(r, r.action), told: r.students.filter((s) => s.toldHow).length, status: ST[r.status as 'OPEN'][t], closed: clean(r, r.closeNote), by: r.by }))
    }
    case 'schoolsBoard': {
      const { STAGE_TEXT, STATE_TEXT } = await import('@/lib/schools/board-rules')
      const { rows } = await (await import('@/lib/schools/board')).schoolsBoard(user)
      const t = f.lang === 'en' ? 'en' as const : 'ar' as const
      return rows.map((r) => ({ name: r.name, stage: (r.state === 'OPEN' ? STAGE_TEXT[r.stage] : STATE_TEXT[r.state])[t], campus: r.campus ?? '', owner: r.owner ?? '', workshops: r.workshops, last: r.lastWorkshop ?? '', came: r.came, usedCode: r.usedCode, booked: r.booked, paid: r.paid, stayed: r.stayedOf ? r.stayed : '', next: r.step[t], income: r.money?.income ?? '', cost: r.money?.cost ?? '', net: r.money?.net ?? '' }))
    }
    case 'partners': {
      // S1121: a person who does not see every place gets only partners with a place of theirs
      const rows = (await (await import('@/lib/partners/engine')).listPartners()).filter((p) => places.all || p.placeIds.some((id) => places.campusIds.includes(id)))
      return rows.map((p) => ({ name: p.name, kind: p.kind, contact: p.contactName ?? '', phone: p.contactPhone ?? '', places: p.places, groups: p.activeGroups, contract: p.contract?.title ?? '', ends: ymd(p.contract?.endDate ?? null), status: p.isActive ? 'ACTIVE' : 'STOPPED' }))
    }
    case 'events':
    case 'eventBookings': {
      // an event with no place (online / outside) belongs to everybody who works with events, as on its page
      const days = f.from || f.to ? { days: { some: { date: { ...(f.from ? { gte: String(f.from).slice(0, 10) } : {}), ...(f.to ? { lte: String(f.to).slice(0, 10) } : {}) } } } } : {}
      const where = { AND: [places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] }, onlyCampus, days] }
      if (key === 'events') {
        const rows = await prisma.event.findMany({ where, include: { days: { orderBy: { date: 'asc' } }, prices: true, partners: { select: { partnerId: true } }, _count: { select: { attendees: { where: { kind: 'CHILD', booking: { status: 'CONFIRMED' } } } } } }, orderBy: { createdAt: 'desc' }, take: LIMIT })
        const [campuses, partners, came] = await Promise.all([
          prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId).filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
          prisma.partner.findMany({ where: { id: { in: rows.flatMap((r) => r.partners.map((p) => p.partnerId)) } }, select: { id: true, name: true } }),
          prisma.eventAttendee.groupBy({ by: ['eventId'], where: { kind: 'CHILD', checkins: { some: {} } }, _count: { _all: true } }),
        ])
        return rows.map((r) => ({
          titleAr: r.titleAr, titleEn: r.titleEn, kind: r.kind, date: r.days[0]?.date ?? '', start: r.days[0]?.start ?? '', end: r.days[0]?.end ?? '', campus: campuses.find((c) => c.id === r.campusId)?.name ?? '', address: r.address ?? '',
          ageFrom: r.ageFrom ?? '', ageTo: r.ageTo ?? '', seats: r.maxSeats ?? '', price: money(r.prices.find((p) => p.who === 'CHILD')?.amount ?? 0), status: r.status, booked: r._count.attendees,
          came: came.find((c) => c.eventId === r.id)?._count._all ?? 0, partners: r.partners.map((p) => partners.find((x) => x.id === p.partnerId)?.name).filter(Boolean).join('، '),
        }))
      }
      const rows = await prisma.eventAttendee.findMany({
        where: { kind: 'CHILD', event: where }, include: { event: { select: { titleAr: true, days: { select: { date: true }, orderBy: { date: 'asc' }, take: 1 } } }, booking: { select: { contactName: true, contactPhone: true, ticket: true, status: true, channel: true } }, checkins: { select: { id: true }, take: 1 } },
        orderBy: { id: 'desc' }, take: LIMIT,
      })
      const { maskPhone, phonesHidden } = await import('@/lib/sensitive/rules')
      const hide = phonesHidden(user.role)
      return rows.map((a) => ({
        event: a.event.titleAr, date: a.event.days[0]?.date ?? '', child: a.name, contact: a.booking.contactName, phone: hide ? maskPhone(a.booking.contactPhone) : a.booking.contactPhone, ticket: `EV-${a.booking.ticket}`,
        status: a.booking.status, price: money(a.amount), came: a.checkins.length > 0, source: a.booking.channel ?? '',
      }))
    }
    case 'partnerStatements': {
      const { remaining } = await import('@/lib/partners/statement')
      const range = dateRange(f)
      const rows = await prisma.partnerStatement.findMany({
        where: { ...(range ? { periodFrom: range } : {}), ...(places.all ? {} : { partner: { places: { some: { id: { in: places.campusIds.length ? places.campusIds : ['__none__'] } } } } }) },
        include: { payments: true, partner: { select: { name: true } } }, orderBy: [{ periodFrom: 'desc' }], take: LIMIT,
      })
      return rows.map((s) => ({ number: s.number, partner: s.partner.name, from: ymd(s.periodFrom), to: ymd(s.periodTo), status: s.status, total: money(s.totalDue),
        left: remaining(Number(s.totalDue), s.payments.map((p) => ({ direction: p.direction as 'PARTNER_TO_TECHNOVA', amount: Number(p.amount) }))) }))
    }
    case 'expenses': {
      const rows = await prisma.expense.findMany({
        where: AND({ isDeleted: false }, campusWhere(places), onlyCampus, dateRange(f) ? { date: dateRange(f) } : {}) as Prisma.ExpenseWhereInput,
        include: { campus: { select: { name: true } } }, orderBy: { date: 'desc' }, take: LIMIT,
      })
      const namer = await (await import('@/lib/treasury/expense-category')).expenseCategoryNamer()
      return rows.map((e) => ({ date: ymd(e.date), category: namer({ categoryId: e.categoryId, category: e.category }).ar, description: [e.title, e.description].filter(Boolean).join(' — '), amount: money(e.amount), campus: e.campus?.name ?? '', method: e.paymentSource ?? '' }))
    }
  }
}

// ── import ─────────────────────────────────────────────────────────────────────────────────────────────────────

export interface ImportCtx { user: Who; origin: string; cookie: string }

const iso = (d: unknown) => `${String(d)}T00:00:00.000Z`
const str = (v: unknown) => (v === null || v === undefined ? undefined : String(v))

export async function importRow(key: DatasetKey, ctx: ImportCtx, v: Record<string, unknown>): Promise<ImportOutcome> {
  const call = (h: Parameters<typeof callRoute>[0], path: string, method: string, body: unknown, params?: Record<string, string>) => callRoute(h, ctx.origin, ctx.cookie, path, method, body, params)
  switch (key) {
    case 'students': {
      if (v.group) {
        const g = await prisma.classSection.findUnique({ where: { id: String(v.group) }, select: { campusId: true } })
        if (g && g.campusId !== v.campus) return { ok: false, reason: 'The group is in another branch / الجروب في فرع تاني' }
      }
      const y = new Date().getFullYear()
      const { POST } = await import('@/app/api/students/route')
      const r = await call(POST as never, '/api/students', 'POST', {
        firstName: v.firstName, lastName: v.lastName, fullNameAr: v.fullNameAr, fatherName: v.fatherName, gender: v.gender, dateOfBirth: iso(v.dateOfBirth),
        phoneNumber: v.phoneNumber, emergencyContact: v.emergencyContact, address: v.address, city: v.city, email: str(v.email) ?? '',
        campusId: v.campus, academicYear: `${y}-${y + 1}`,
        guardianFirstName: str(v.guardianFirstName), guardianLastName: str(v.guardianLastName), guardianPhone: str(v.guardianPhone), guardianRelationship: str(v.guardianRelationship),
        schoolName: str(v.schoolName), regularSchoolGrade: str(v.regularSchoolGrade), medicalNotes: str(v.medicalNotes),
      })
      if (!r.ok) return { ok: false, reason: r.message }
      const id = String(r.data?.id ?? '')
      const notes: string[] = [String(r.data?.registrationNumber ?? ''), String(r.data?.guardianNote ?? '')].filter(Boolean)
      if (v.group && id) {
        // the same path as "Add to group" on the group page: enrolment + this month's invoice; a full group → waiting list
        const gid = String(v.group)
        const { POST: ADD } = await import('@/app/api/groups/[id]/students/route')
        let j = await call(ADD as never, `/api/groups/${gid}/students`, 'POST', { studentId: id }, { id: gid })
        if (!j.ok && j.code === 'GROUP_FULL') {
          j = await call(ADD as never, `/api/groups/${gid}/students`, 'POST', { studentId: id, waitlist: true }, { id: gid })
          if (j.ok) notes.push('Group full — on its waiting list / الجروب مليان — اتحط في قايمة الانتظار')
        }
        if (!j.ok) notes.push(`Saved, but not added to the group: ${j.message} / اتسجل بس ماتضافش للجروب`)
      }
      return { ok: true, id, note: notes.join(' — ') }
    }
    case 'groups': {
      let slots: { dayOfWeek: number; time: string }[] = []
      if (v.schedule) {
        const s = parseSchedule(String(v.schedule))
        if (s.error) return { ok: false, reason: 'Schedule not understood (e.g. "Sun 16:00, Wed 16:00") / المواعيد مش مفهومة' }
        slots = s.slots
      }
      const { POST } = await import('@/app/api/groups/route')
      const r = await call(POST as never, '/api/groups', 'POST', { campusId: v.campus, className: v.name, sectionName: str(v.section) || 'A', levelId: v.level, maxStudents: v.maxStudents ?? null })
      if (!r.ok) return { ok: false, reason: r.message }
      const id = String(r.data?.id ?? '')
      if (slots.length && id) {
        const { PATCH } = await import('@/app/api/groups/[id]/route')
        const p = await call(PATCH as never, `/api/groups/${id}`, 'PATCH', { scheduleSlots: slots }, { id })
        if (!p.ok) return { ok: true, id, note: `Group made, schedule not saved: ${p.message}` }
      }
      return { ok: true, id }
    }
    case 'instructors': {
      const { POST } = await import('@/app/api/teachers/route')
      const r = await call(POST as never, '/api/teachers', 'POST', {
        firstName: v.firstName, lastName: v.lastName, cnic: v.nationalId, gender: v.gender, dateOfBirth: iso(v.dateOfBirth), joiningDate: iso(v.joiningDate),
        designation: v.designation, phoneNumber: v.phoneNumber, email: v.email, address: v.address, city: v.city, emergencyContact: v.emergencyContact,
        campusId: v.campus, qualification: str(v.qualification) ?? '', specialization: str(v.specialization), experienceYears: 0,
        password: `Tn-${randomBytes(9).toString('base64url')}-${10 + (randomBytes(1)[0] % 90)}`, // letters + numbers, as the staff password rule needs // never shown; staff give the real one with "Reset password"
      })
      return r.ok ? { ok: true, id: String(r.data?.id ?? '') } : { ok: false, reason: r.message }
    }
    case 'courseStructure': {
      const name = (s: unknown) => String(s).trim()
      let track = await prisma.track.findFirst({ where: { name: name(v.track) }, select: { id: true } })
      if (!track) {
        const { POST } = await import('@/app/api/tracks/route')
        const r = await call(POST as never, '/api/tracks', 'POST', { name: name(v.track) })
        if (!r.ok) return { ok: false, reason: `Track: ${r.message}` }
        track = { id: String(r.data?.id) }
      }
      let course = await prisma.academicSubject.findFirst({ where: { name: name(v.course), trackId: track.id }, select: { id: true } })
      if (!course) {
        const code = (str(v.courseCode) || name(v.course)).toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 20) || `C-${Date.now() % 100000}`
        const { POST } = await import('@/app/api/academic-subjects/route')
        const r = await call(POST as never, '/api/academic-subjects', 'POST', { name: name(v.course), code: code.length >= 2 ? code : `${code}-1`, trackId: track.id })
        if (!r.ok) return { ok: false, reason: `Course: ${r.message}` }
        course = { id: String(r.data?.id) }
      }
      const existing = await prisma.level.findFirst({ where: { subjectId: course.id, name: name(v.level) }, select: { id: true } })
      if (existing) return { ok: true, id: existing.id, note: 'Already there — kept / موجود — اتساب زي ما هو' }
      const { POST } = await import('@/app/api/levels/route')
      const monthly = v.pricing === 'MONTHLY'
      const r = await call(POST as never, '/api/levels', 'POST', {
        subjectId: course.id, name: name(v.level), order: Number(v.order), numberOfSessions: Number(v.sessions), numberOfMonths: Number(v.months),
        pricingType: v.pricing, monthlyPrice: monthly ? Number(v.price) : null, fullLevelPrice: monthly ? null : Number(v.price),
      })
      return r.ok ? { ok: true, id: String(r.data?.id ?? '') } : { ok: false, reason: `Level: ${r.message}` }
    }
    case 'events': {
      const t = (x: unknown) => { const m = /^(\d{1,2})[:.](\d{2})/.exec(String(x ?? '').trim()); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : '' }
      const place = v.campus ? await prisma.campus.findUnique({ where: { id: String(v.campus) }, select: { kind: true } }) : null
      if (!place && !str(v.address) && v.kind !== 'ONLINE') return { ok: false, reason: 'Choose the branch or write the address / اختار الفرع أو اكتب العنوان' }
      const { POST } = await import('@/app/api/events/route')
      const r = await call(POST as never, '/api/events', 'POST', {
        kind: v.kind, titleAr: v.titleAr, titleEn: v.titleEn, placeKind: place ? (place.kind === 'PARTNER' ? 'PARTNER' : 'BRANCH') : v.kind === 'ONLINE' && !str(v.address) ? 'ONLINE' : 'OUTSIDE', campusId: v.campus || null, address: str(v.address) || null,
        ageFrom: v.ageFrom ? Number(v.ageFrom) : null, ageTo: v.ageTo ? Number(v.ageTo) : null, maxSeats: v.seats ? Number(v.seats) : null, days: [{ date: String(v.date ?? '').slice(0, 10), start: t(v.start), end: t(v.end) }],
        prices: Number(v.price) > 0 ? [{ who: 'CHILD', group: 'ANY', amount: Number(v.price) }] : [],
      })
      return r.ok ? { ok: true, id: String(r.data?.id ?? '') } : { ok: false, reason: r.message }
    }
    case 'inventoryItems': {
      const n = (x: unknown) => (x === null || x === undefined || x === '' ? null : Number(x))
      const { POST } = await import('@/app/api/inventory/items/route')
      const r = await call(POST as never, '/api/inventory/items', 'POST', {
        code: str(v.code), nameAr: v.nameAr, nameEn: str(v.nameEn) ?? '', form: v.form, category: str(v.category) || 'OTHER',
        unitCost: n(v.unitCost), salePrice: n(v.salePrice), rentMonthly: n(v.rentMonthly), minStock: n(v.minStock) ?? 0, maintenanceEveryDays: n(v.maintenanceEveryDays),
      })
      return r.ok ? { ok: true, id: String(r.data?.id ?? ''), note: String(r.data?.code ?? '') } : { ok: false, reason: r.message }
    }
    case 'inventoryUnits': {
      const name = String(v.item ?? '').trim()
      const item = await prisma.invItem.findFirst({ where: { OR: [{ code: name.toUpperCase() }, { nameAr: name }, { nameEn: name }] }, select: { id: true } })
      if (!item) return { ok: false, reason: 'Item not found: add it to the items first / الصنف مش موجود: ضيفه في الأصناف الأول' }
      const { POST } = await import('@/app/api/inventory/units/route')
      const r = await call(POST as never, '/api/inventory/units', 'POST', { itemId: item.id, campusId: v.campus, count: 1, serials: str(v.serial) ? [str(v.serial)] : [], label: str(v.label), shelf: str(v.shelf) })
      const made = Array.isArray(r.data) ? (r.data as { id: string; code: string }[])[0] : null
      return r.ok && made ? { ok: true, id: made.id, note: made.code } : { ok: false, reason: r.message }
    }
    default:
      return { ok: false, reason: 'This table cannot be imported' }
  }
}
