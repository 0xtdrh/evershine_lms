/**
 * S323 (screens batch 2, owner 4/12): «search everything» behind the 🔍 / Ctrl+K box. Students, parents, groups and invoices
 * (receipts too), each only when the person may read that list and only inside their places (header place picker narrows).
 * The menu's pages are matched in the browser (the person's own menu). At most PER_KIND of each.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { requestPlaces, studentWhere, groupWhere, invoiceWhere, campusWhere } from '@/lib/places/server'
import { teacherWhere } from '@/lib/places/rules'
import { whereFor } from '@/lib/crm/engine'
import { complaintWhere } from '@/lib/complaints/access'
import { containsVariants, studentSearchOr } from '@/lib/students/name-search'
import { PER_KIND, parseQuery } from './rules'
import { maskPhone, phonesHidden } from '@/lib/sensitive/rules'

type User = { id: string; role: string }
export interface SearchHit { kind: 'student' | 'parent' | 'group' | 'invoice' | 'receipt' | 'partner' | 'statement' | 'event' | 'kit' | 'teacher' | 'customer' | 'certificate' | 'complaint' | 'task' | 'course'; id: string; title: string; sub?: string; href: string }

const can = (role: string, r: string, a = 'read') => checkPermission(role as never, r as never, a as never)

export async function searchEverything(user: User, raw: string, campusId?: string | null): Promise<SearchHit[]> {
  const q = parseQuery(raw)
  if (!q) return []
  const places = await requestPlaces(user, campusId)
  const jobs: Promise<SearchHit[]>[] = []

  if (can(user.role, 'students')) {
    // a registration number TN/YYYY/NNNN starts like a document number: it is a student
    const or = q.kind === 'DOC' ? [{ registrationNumber: { contains: q.text } }] : q.kind === 'PHONE'
      ? [{ phoneNumber: { contains: q.phone! } }, { registrationNumber: { contains: q.text } }, { guardians: { some: { phoneNumber: { contains: q.phone! } } } }]
      : studentSearchOr(q.text)
    jobs.push(prisma.student.findMany({
      where: { isActive: true, ...studentWhere(places), OR: or } as never,
      select: { id: true, firstName: true, lastName: true, registrationNumber: true, enrollmentStatus: true },
      orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as { id: string; firstName: string; lastName: string; registrationNumber: string; enrollmentStatus: string }[])
      .map((s) => ({ kind: 'student' as const, id: s.id, title: `${s.firstName} ${s.lastName}`.trim(), sub: s.registrationNumber, href: `/dashboard/students/${s.id}` }))))
  }

  if ((can(user.role, 'guardians') || can(user.role, 'students')) && q.kind !== 'DOC') {
    const or = q.kind === 'PHONE'
      ? [{ phoneNumber: { contains: q.phone! } }]
      : [...containsVariants('firstName', q.text), ...containsVariants('lastName', q.text),
         ...(q.text.includes(' ') ? [{ AND: q.text.split(' ').map((w) => ({ OR: [...containsVariants('firstName', w), ...containsVariants('lastName', w)] })) }] : [])]
    jobs.push(prisma.guardian.findMany({
      where: { OR: or, students: { some: { isActive: true, ...studentWhere(places) } } } as never,
      select: { id: true, firstName: true, lastName: true, phoneNumber: true, students: { where: { isActive: true, ...studentWhere(places) } as never, select: { id: true, firstName: true }, take: 3 } },
      take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; firstName: string; lastName: string; phoneNumber: string; students: { id: string; firstName: string }[] }[])
      .filter((g) => g.students.length)
      .map((g) => ({ kind: 'parent' as const, id: g.id, title: `${g.firstName} ${g.lastName}`.trim(), sub: `${phonesHidden(user.role) ? maskPhone(g.phoneNumber) : g.phoneNumber} · ${g.students.map((s) => s.firstName).join('، ')}`, href: `/dashboard/students/${g.students[0].id}` }))))
  }

  if (can(user.role, 'class_sections') && q.kind === 'TEXT') {
    const words = q.text.split(' ')
    jobs.push(prisma.classSection.findMany({
      // ZG07 test (18/12): the place limit is its own AND (it used to be overwritten by the words' AND → every place's groups were found)
      where: { isActive: true, AND: [groupWhere(places), ...words.map((w) => ({ OR: [...containsVariants('className', w), { sectionName: { contains: w } }] }))] } as never,
      select: { id: true, className: true, sectionName: true, status: true, campus: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; className: string; sectionName: string; status: string; campus: { name: string } | null }[])
      .map((g) => ({ kind: 'group' as const, id: g.id, title: `${g.className} ${g.sectionName}`.trim(), sub: g.campus?.name, href: `/dashboard/groups?group=${g.id}` }))))
  }

  // invoices and receipts by their number — money, so only with fees:read (owner 4/12 suggestion)
  if (can(user.role, 'fees') && q.kind !== 'PHONE' && /\d/.test(q.text)) {
    const term = q.doc ?? q.text
    jobs.push(prisma.feeInvoice.findMany({
      where: { challanNumber: { contains: term }, ...invoiceWhere(places) } as never,
      select: { id: true, challanNumber: true, status: true, totalAmount: true, student: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; challanNumber: string; status: string; totalAmount: unknown; student: { firstName: string; lastName: string } | null }[])
      .map((i) => ({ kind: 'invoice' as const, id: i.id, title: i.challanNumber, sub: `${i.student ? `${i.student.firstName} ${i.student.lastName}` : ''} · ${Number(i.totalAmount ?? 0).toLocaleString('en-US')}`, href: `/dashboard/fees/${i.id}` }))))
    jobs.push(prisma.feePayment.findMany({
      where: { receiptNumber: { contains: term }, invoice: invoiceWhere(places) } as never,
      select: { id: true, receiptNumber: true, amount: true, invoice: { select: { student: { select: { firstName: true, lastName: true } } } } },
      orderBy: { paymentDate: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; receiptNumber: string | null; amount: unknown; invoice: { student: { firstName: string; lastName: string } | null } | null }[])
      .map((p) => ({ kind: 'receipt' as const, id: p.id, title: p.receiptNumber ?? '', sub: `${p.invoice?.student ? `${p.invoice.student.firstName} ${p.invoice.student.lastName}` : ''} · ${Number(p.amount ?? 0).toLocaleString('en-US')}`, href: `/receipts/${p.id}` }))))
  }

  // S1120 (owner 18/12): partners (schools, nurseries…) by name / contact / phone, and their statements by number — a person
  // who does not see every place finds only partners with a place of theirs
  if (can(user.role, 'partners') && q.kind !== 'DOC') {
    const placeOk = places.all ? {} : { places: { some: campusWhere(places, 'id') } }
    const or = q.kind === 'PHONE' ? [{ contactPhone: { contains: q.phone! } }] : [...containsVariants('name', q.text), ...containsVariants('contactName', q.text)]
    jobs.push(prisma.partner.findMany({
      where: { OR: or, ...placeOk } as never,
      select: { id: true, name: true, isActive: true, contactName: true },
      orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as { id: string; name: string; isActive: boolean; contactName: string | null }[])
      .map((p) => ({ kind: 'partner' as const, id: p.id, title: p.name, sub: [p.contactName, p.isActive ? '' : '⏸'].filter(Boolean).join(' · ') || undefined, href: `/dashboard/partners/${p.id}` }))))
  }
  if (can(user.role, 'partner_finance') && q.kind !== 'PHONE' && /\d/.test(q.text)) {
    const placeOk = places.all ? {} : { partner: { places: { some: campusWhere(places, 'id') } } }
    jobs.push(prisma.partnerStatement.findMany({
      where: { number: { contains: q.doc ?? q.text }, ...placeOk } as never,
      select: { id: true, number: true, totalDue: true, partner: { select: { name: true } } },
      orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; number: string; totalDue: unknown; partner: { name: string } }[])
      .map((s) => ({ kind: 'statement' as const, id: s.id, title: s.number, sub: `${s.partner.name} · ${Number(s.totalDue ?? 0).toLocaleString('en-US')}`, href: `/reports/partner-statement/${s.id}` }))))
  }

  // batch 4 (20/12): events by name — the same events the list shows this person (an instructor: the ones of his team)
  if (can(user.role, 'events') && q.kind === 'TEXT') {
    const mine = user.role === 'TEACHER' ? { team: { some: { userId: user.id } } } : places.all ? {} : { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] }
    jobs.push(prisma.event.findMany({
      where: { AND: [mine, { OR: [...containsVariants('titleAr', q.text), ...containsVariants('titleEn', q.text)] }] } as never,
      select: { id: true, titleAr: true, days: { select: { date: true }, orderBy: { date: 'asc' }, take: 1 } }, orderBy: { createdAt: 'desc' }, take: PER_KIND,
    }).then((rows) => (rows as unknown as { id: string; titleAr: string; days: { date: string }[] }[])
      .map((e) => ({ kind: 'event' as const, id: e.id, title: e.titleAr, sub: e.days[0]?.date.split('-').reverse().join('/'), href: `/dashboard/events?id=${e.id}` }))))
  }

  // S2064 (26/12): instructors, customers, certificates, complaints, my tasks, courses — each by its own list's permission and places
  if (can(user.role, 'teachers') && user.role !== 'TEACHER' && q.kind !== 'DOC') {
    const or = q.kind === 'PHONE' ? [{ phoneNumber: { contains: q.phone! } }] : [...containsVariants('firstName', q.text), ...containsVariants('lastName', q.text), ...(q.text.includes(' ') ? [{ AND: q.text.split(' ').map((w) => ({ OR: [...containsVariants('firstName', w), ...containsVariants('lastName', w)] })) }] : [])]
    jobs.push(prisma.teacher.findMany({ where: { AND: [{ isActive: true }, teacherWhere(places), { OR: or }] } as never, select: { id: true, firstName: true, lastName: true, designation: true }, take: PER_KIND })
      .then((rows) => (rows as { id: string; firstName: string; lastName: string; designation: string | null }[]).map((t) => ({ kind: 'teacher' as const, id: t.id, title: `${t.firstName} ${t.lastName}`.trim(), sub: t.designation ?? undefined, href: `/dashboard/teachers?q=${encodeURIComponent(`${t.firstName} ${t.lastName}`.trim())}` }))))
  }
  if (can(user.role, 'crm') && q.kind !== 'DOC') {
    jobs.push((async () => {
      const mine = await whereFor(user)
      const rows = await prisma.crmContact.findMany({ where: { AND: [mine, { OR: q.kind === 'PHONE' ? [{ phone: { contains: q.phone!.replace(/^0/, '') } }] : [...containsVariants('name', q.text), ...containsVariants('orgName', q.text)] }] } as never, select: { id: true, name: true, orgName: true }, orderBy: { updatedAt: 'desc' }, take: PER_KIND }) as { id: string; name: string; orgName: string | null }[]
      return rows.map((c) => ({ kind: 'customer' as const, id: c.id, title: c.orgName || c.name, sub: c.orgName ? c.name : undefined, href: `/dashboard/crm/${c.id}` }))
    })())
  }
  if (can(user.role, 'certificates') && user.role !== 'TEACHER' && q.kind !== 'PHONE' && /\d/.test(q.text)) {
    jobs.push(prisma.certificate.findMany({ where: { certificateNumber: { contains: q.text }, student: studentWhere(places) } as never, select: { id: true, certificateNumber: true, studentId: true, student: { select: { firstName: true, lastName: true } } }, orderBy: { createdAt: 'desc' }, take: PER_KIND })
      .then((rows) => (rows as unknown as { id: string; certificateNumber: string; studentId: string; student: { firstName: string; lastName: string } }[]).map((c) => ({ kind: 'certificate' as const, id: c.id, title: c.certificateNumber, sub: `${c.student.firstName} ${c.student.lastName}`.trim(), href: `/dashboard/students/${c.studentId}` }))))
  }
  if (can(user.role, 'complaints') && user.role !== 'TEACHER' && q.kind !== 'PHONE') {
    jobs.push(prisma.complaint.findMany({ where: { AND: [complaintWhere({ places }), { OR: q.kind === 'DOC' ? [{ number: { contains: q.text } }] : [...containsVariants('title', q.text), ...containsVariants('complainantName', q.text)] }] } as never, select: { id: true, number: true, title: true, complainantName: true }, orderBy: { createdAt: 'desc' }, take: PER_KIND })
      .then((rows) => (rows as { id: string; number: string | null; title: string; complainantName: string }[]).map((c) => ({ kind: 'complaint' as const, id: c.id, title: c.title || c.number || '', sub: [c.number, c.complainantName].filter(Boolean).join(' · '), href: `/dashboard/complaints?status=ALL${c.number ? `&q=${encodeURIComponent(c.number)}` : ''}` }))))
  }
  if (q.kind === 'TEXT') {
    // tasks: mine only (the team's are on the tasks screen)
    jobs.push(prisma.workTask.findMany({ where: { assigneeId: user.id, OR: containsVariants('title', q.text) } as never, select: { id: true, title: true, dueDate: true, status: true }, orderBy: { updatedAt: 'desc' }, take: PER_KIND })
      .then((rows) => (rows as { id: string; title: string; dueDate: string | null; status: string }[]).map((t) => ({ kind: 'task' as const, id: t.id, title: t.title, sub: `${t.dueDate ? t.dueDate.split('-').reverse().slice(0, 2).join('/') : ''}${t.status === 'DONE' ? ' ✓' : ''}`.trim() || undefined, href: '/dashboard/work' }))))
    if (can(user.role, 'curriculum')) {
      jobs.push(prisma.academicSubject.findMany({ where: { OR: containsVariants('name', q.text) } as never, select: { id: true, name: true, track: { select: { name: true } } }, take: PER_KIND })
        .then((rows) => (rows as unknown as { id: string; name: string; track: { name: string } | null }[]).map((c) => ({ kind: 'course' as const, id: c.id, title: c.name, sub: c.track?.name, href: '/dashboard/courses' }))))
    }
  }

  // KITS 24/12: a unit by its QR code, serial or short name, or the units of an item by name (places-limited; an instructor: his own)
  if (can(user.role, 'inventory') && q.text.length >= 2) {
    const mine = user.role === 'TEACHER' ? { locType: 'TEACHER', holderId: user.id } : campusWhere(places)
    jobs.push((async () => {
      const { isModuleOn } = await import('@/lib/platform/settings')
      if (!(await isModuleOn('inventory'))) return []
      const t = q.text.trim()
      const rows = await prisma.invUnit.findMany({
        where: { AND: [mine, { locType: { not: 'GONE' } }, { OR: [{ code: { contains: t.toUpperCase() } }, { serial: { contains: t } }, { label: { contains: t } }, { item: { nameAr: { contains: t } } }, { item: { nameEn: { contains: t } } }] }] } as never,
        select: { id: true, code: true, label: true, item: { select: { nameAr: true } } }, orderBy: { code: 'asc' }, take: PER_KIND,
      })
      return rows.map((u) => ({ kind: 'kit' as const, id: u.id, title: `${u.code} · ${u.item.nameAr}`, sub: u.label ?? undefined, href: `/dashboard/inventory/units/${u.id}` }))
    })())
  }

  return (await Promise.all(jobs)).flat()
}
