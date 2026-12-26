/**
 * 2-هـ (S2069 / S2057): one screen for «which families need us now». Gathers what four screens showed apart — a call promised
 * (contact log), a customer task (CRM), a child who stopped opening the platform, a family at risk, a renewal «no» — one row per family,
 * each source only for who may read its own screen. Server only.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoNextMidnight, cairoToday } from '@/lib/dates/cairo'
import { studentWhere, type Places } from '@/lib/places/server'
import { deceasedIds } from '@/lib/students/stop'
import { familiesHealth } from '@/lib/crm/bodies-engine'
import { whereFor } from '@/lib/crm/engine'
import { mergeFamilies, type Reason } from './board-rules'

export async function followBoard(user: { id: string; role: string }, places: Places) {
  const can = (r: string) => checkPermission(user.role as never, r as never, 'read' as never)
  const end = cairoNextMidnight(cairoToday()), day = (d: Date) => cairoToday(d), out: Reason[] = []
  const gone = await deceasedIds(), inPlaces = { isActive: true, id: { notIn: gone }, ...studentWhere(places) } as never
  await Promise.all([
    can('contact_logs') && (async () => {
      const rows = await prisma.contactLog.findMany({ where: { followUpDoneAt: null, followUpAt: { not: null, lt: end } }, orderBy: { followUpAt: 'asc' }, take: 600, select: { id: true, studentId: true, followUpAt: true, summary: true } })
      const ok = new Set((await prisma.student.findMany({ where: { AND: [inPlaces, { id: { in: rows.map((r) => r.studentId) } }] }, select: { id: true } })).map((s) => s.id))
      for (const r of rows) if (ok.has(r.studentId)) out.push({ kind: 'CALL', studentId: r.studentId, ref: r.id, on: day(r.followUpAt!), text: r.summary.slice(0, 140) })
    })(),
    can('learning_followup') && (async () => {
      const rows = await prisma.learningFollowUp.findMany({ where: { stage: { gte: 2 } }, orderBy: { lastActiveAt: 'asc' }, take: 400, select: { studentId: true, lastActiveAt: true, stage: true } })
      const ok = new Set((await prisma.student.findMany({ where: { AND: [inPlaces, { id: { in: rows.map((r) => r.studentId) } }] }, select: { id: true } })).map((s) => s.id))
      for (const r of rows) if (ok.has(r.studentId)) out.push({ kind: 'QUIET', studentId: r.studentId, ref: r.studentId, on: day(r.lastActiveAt), text: '' })
    })(),
    can('renewals') && (async () => {
      const rows = await prisma.renewalRequest.findMany({ where: { status: 'NO', updatedAt: { gte: new Date(Date.now() - 45 * 86_400_000) } }, take: 300, select: { id: true, studentId: true, updatedAt: true, reasonNote: true } })
      const ok = new Set((await prisma.student.findMany({ where: { AND: [inPlaces, { id: { in: rows.map((r) => r.studentId) } }] }, select: { id: true } })).map((s) => s.id))
      for (const r of rows) if (ok.has(r.studentId)) out.push({ kind: 'RENEW_NO', studentId: r.studentId, ref: r.id, on: day(r.updatedAt), text: (r.reasonNote ?? '').slice(0, 140) })
    })(),
    can('crm') && (async () => {
      const contacts = await prisma.crmContact.findMany({ where: { AND: [await whereFor(user), { kind: 'FAMILY', guardianId: { not: null } }] } as never, select: { id: true, guardianId: true }, take: 4000 }) as { id: string; guardianId: string }[]
      const tasks = await prisma.crmTask.findMany({ where: { doneAt: null, dueAt: { lt: end }, contactId: { in: contacts.map((c) => c.id) } }, orderBy: { dueAt: 'asc' }, take: 400, select: { contactId: true, title: true, dueAt: true } })
      for (const t of tasks) out.push({ kind: 'TASK', guardianId: contacts.find((c) => c.id === t.contactId)!.guardianId, ref: t.contactId, on: day(t.dueAt), text: t.title.slice(0, 140) })
      for (const r of (await familiesHealth(user, true, places as never)).rows) out.push({ kind: 'RISK', guardianId: r.guardianId, ref: r.guardianId, on: null, text: r.reasons.map((x) => x.en).join(', '), textAr: r.reasons.map((x) => x.ar).join('، ') })
    })(),
  ].filter(Boolean))
  if (!out.length) return { rows: [], counts: {} as Record<string, number> }
  // the family of each child = the first parent on his file, like the customer file
  // …with all their children, not only the one the call is about
  const childIds = out.flatMap((r) => r.studentId ?? [])
  const kids = await prisma.student.findMany({ where: { AND: [{ isActive: true }, { OR: [{ id: { in: childIds } }, { guardians: { some: { OR: [{ id: { in: out.flatMap((r) => r.guardianId ?? []) } }, { students: { some: { id: { in: childIds } } } }] } } }] }, studentWhere(places)] } as never, select: { id: true, firstName: true, guardians: { select: { id: true, firstName: true, lastName: true, phoneNumber: true } } } }) as unknown as { id: string; firstName: string; guardians: { id: string; firstName: string; lastName: string; phoneNumber: string }[] }[]
  const rows = mergeFamilies(out, kids.map((k) => ({ id: k.id, name: k.firstName, parents: k.guardians.map((g) => ({ id: g.id, name: `${g.firstName} ${g.lastName}`.trim(), phone: g.phoneNumber })) })), cairoToday())
  const counts: Record<string, number> = {}
  for (const r of rows) for (const k of new Set(r.reasons.map((x) => x.kind))) counts[k] = (counts[k] ?? 0) + 1
  return { rows: rows.slice(0, 300), counts }
}
