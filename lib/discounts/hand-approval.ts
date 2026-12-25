/** S2670: invoices with a big hand-typed discount, waiting for a manager. Nothing is made or changed (and no family hears) until he agrees. */
import { prisma } from '@/lib/prisma'
import { callRoute } from '@/lib/api/call-route'
import { canSeeStudent, visibleStudentIds } from '@/lib/places/server'
import type { Places } from '@/lib/places/rules'
import { getDiscountRules } from './engine'
import { HAND_LIMIT, handPercent, needsManager, sameBody } from './hand-rules'

type Who = { id: string; role: string }
/** NEW = the accountant's invoice, FEES = the desk's invoice, EDIT = a change of an invoice */
export type HandKind = 'NEW' | 'FEES' | 'EDIT'
export interface HandAsk { kind: HandKind; studentId: string; invoiceId?: string; subtotal: number; discount: number; body: unknown }

/** null = go on; a row = it waits (the route answers 202). */
export async function holdForManager(user: Who, ask: HandAsk, before?: { subtotal: number; discount: number }) {
  const limit = (await getDiscountRules()).handMaxPercent ?? HAND_LIMIT
  if (!needsManager(user.role, limit, ask, before)) return null
  // the same thing pressed twice is one request; another invoice for the same child is another request; a second edit of one invoice replaces the first
  const mine = await prisma.discountApproval.findMany({ where: { state: 'PENDING', byId: user.id, studentId: ask.studentId, kind: ask.kind, invoiceId: ask.invoiceId ?? null }, orderBy: { createdAt: 'desc' } })
  const same = mine.find((r) => ask.kind === 'EDIT' || sameBody(r.body, ask.body))
  const data = { subtotal: ask.subtotal, discount: ask.discount, body: ask.body as never }
  const row = same ? await prisma.discountApproval.update({ where: { id: same.id }, data }) : await prisma.discountApproval.create({ data: { ...data, kind: ask.kind, studentId: ask.studentId, invoiceId: ask.invoiceId ?? null, byId: user.id } })
  const s = await prisma.student.findUnique({ where: { id: ask.studentId }, select: { firstName: true, lastName: true, campusId: true } })
  const { managerUserIds, notifyUsers } = await import('@/lib/notifications/events')
  const pct = handPercent(ask.subtotal, ask.discount), name = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
  await notifyUsers(await managerUserIds(s?.campusId), 'DISCOUNT_APPROVAL', {
    title: 'A discount waits for you', titleAr: 'خصم مستني موافقتك', relatedId: row.id,
    message: `${name}: ${ask.discount} EGP off ${ask.subtotal} (${pct}%).`, messageAr: `${name}: خصم ${ask.discount} ج.م من ${ask.subtotal} (${pct}%).`,
  }, { campusId: s?.campusId })
  return { waiting: true as const, id: row.id, percent: pct, limit }
}

export async function waitingDiscounts(places: Places) {
  const rows = await prisma.discountApproval.findMany({ where: { state: 'PENDING' }, orderBy: { createdAt: 'asc' }, take: 200 })
  if (!rows.length) return []
  const mine = await visibleStudentIds(places), list = rows.filter((r) => !mine || mine.includes(r.studentId))
  const [kids, users, invoices] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: list.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.user.findMany({ where: { id: { in: list.map((r) => r.byId) } }, select: { id: true, displayName: true, email: true } }),
    prisma.feeInvoice.findMany({ where: { id: { in: list.flatMap((r) => r.invoiceId ?? []) } }, select: { id: true, challanNumber: true } }),
  ])
  return list.map((r) => {
    const k = kids.find((x) => x.id === r.studentId), u = users.find((x) => x.id === r.byId), subtotal = Number(r.subtotal), discount = Number(r.discount)
    return { id: r.id, kind: r.kind, studentId: r.studentId, child: k ? `${k.firstName} ${k.lastName}`.trim() : '—', invoice: invoices.find((x) => x.id === r.invoiceId)?.challanNumber ?? null, subtotal, discount, percent: handPercent(subtotal, discount), notes: (r.body as { notes?: string | null })?.notes ?? null, by: u?.displayName || u?.email.split('@')[0] || '—', at: r.createdAt }
  })
}

export type DecideResult = { ok: true } | { ok: false; status: number; message: string }

/** A manager: yes → the invoice is made / changed exactly as it was typed; no → nothing happens. The one who asked is told. */
export async function decideDiscount(user: Who, id: string, yes: boolean, note: string | null, req: { origin: string; cookie: string }): Promise<DecideResult> {
  const row = await prisma.discountApproval.findUnique({ where: { id } })
  if (!row || !(await canSeeStudent(user, row.studentId))) return { ok: false, status: 404, message: 'Not found · مش موجود' }
  const took = await prisma.discountApproval.updateMany({ where: { id, state: 'PENDING' }, data: { state: yes ? 'APPROVED' : 'REJECTED', decidedById: user.id, decidedAt: new Date(), note } })
  if (!took.count) return { ok: false, status: 409, message: 'Already decided · اتقرر فيه خلاص' }
  if (yes) {
    const back = async (status: number, message: string): Promise<DecideResult> => { await prisma.discountApproval.update({ where: { id }, data: { state: 'PENDING', decidedById: null, decidedAt: null } }); return { ok: false, status, message } }
    try {
      if (row.kind === 'NEW') {
        if (await (await import('@/lib/students/stop')).isDeceased(row.studentId)) return await back(409, 'No new invoices for this student · مفيش فواتير جديدة للطالب ده')
        const { makeManualInvoice } = await import('@/lib/fees/manual-invoice')
        await makeManualInvoice(row.byId, row.body as never)
      } else {
        const r = row.kind === 'FEES'
          ? await callRoute((await import('@/app/api/fees/route')).POST as never, req.origin, req.cookie, '/api/fees', 'POST', row.body)
          : await callRoute((await import('@/app/api/fees/[id]/route')).PATCH as never, req.origin, req.cookie, `/api/fees/${row.invoiceId}`, 'PATCH', row.body, { id: row.invoiceId! })
        if (!r.ok) return await back(r.status, r.message)
      }
    } catch (e) { await back(500, ''); throw e }
  }
  const { notifyUsers } = await import('@/lib/notifications/events')
  await notifyUsers([row.byId], 'DISCOUNT_APPROVAL', yes
    ? { title: 'The discount was approved', titleAr: 'الخصم اتوافق عليه', message: 'The invoice is ready.', messageAr: 'الفاتورة جاهزة.', relatedId: id }
    : { title: 'The discount was refused', titleAr: 'الخصم اترفض', message: note || 'Ask the manager.', messageAr: note || 'كلّم المدير.', relatedId: id })
  await prisma.auditLog.create({ data: { userId: user.id, action: 'UPDATE', entityType: 'DiscountApproval', entityId: id, changes: { yes, discount: Number(row.discount), subtotal: Number(row.subtotal), askedBy: row.byId, note } } })
  return { ok: true }
}
