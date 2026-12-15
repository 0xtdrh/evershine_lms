/**
 * S1012 (owner 15/12): «عندي ملاحظة» — training copy only (TRAINING_MODE=1; otherwise 404).
 * POST { text, page, screen } — anyone signed in (30 an hour) · GET — the list (audit_logs:read = Super Admin / Admin),
 * ?format=csv downloads it for Excel · PATCH { id, status: NEW | DONE }.
 */
import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { cleanNote, csvCell, isTrainingMode } from '@/lib/training/notes'

export const dynamic = 'force-dynamic'

const off = () => errors.notFound('Training notes')

export async function POST(req: NextRequest) {
  if (!isTrainingMode()) return off()
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const n = cleanNote((await req.json().catch(() => null)) ?? {})
  if ('message' in n) return errors.badRequest(n.message)
  const limited = await rateLimit(`training-note:${s.user.id}`, 30, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const u = await prisma.user.findUnique({ where: { id: s.user.id as string }, select: { displayName: true } }).catch(() => null)
  const note = await prisma.trainingNote.create({
    data: { userId: s.user.id as string, userName: (u?.displayName || s.user.name || '-').slice(0, 120), role: String(s.user.role), page: n.page, screen: n.screen, text: n.text },
    select: { id: true },
  })
  return successResponse(note)
}

export async function GET(req: NextRequest) {
  if (!isTrainingMode()) return off()
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  if (!checkPermission(s.user.role as Role, 'audit_logs', 'read')) return errors.forbidden()
  const rows = await prisma.trainingNote.findMany({ orderBy: { createdAt: 'desc' }, take: 1000 })
  if (req.nextUrl.searchParams.get('format') === 'csv') {
    const head = ['التاريخ', 'الاسم', 'الدور', 'الصفحة', 'الشاشة', 'الملاحظة', 'الحالة']
    const lines = rows.map((r) => [r.createdAt.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo' }), r.userName, r.role, r.page, r.screen, r.text, r.status === 'DONE' ? 'اتعملت' : 'جديدة'].map(csvCell).join(','))
    return new Response('﻿' + [head.join(','), ...lines].join('\r\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="training-notes.csv"' } })
  }
  return successResponse(rows)
}

export async function PATCH(req: NextRequest) {
  if (!isTrainingMode()) return off()
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  if (!checkPermission(s.user.role as Role, 'audit_logs', 'read')) return errors.forbidden()
  const b = (await req.json().catch(() => null)) as { id?: string; status?: string } | null
  if (!b?.id || (b.status !== 'NEW' && b.status !== 'DONE')) return errors.badRequest('id and status NEW | DONE are needed')
  await prisma.trainingNote.update({ where: { id: b.id }, data: { status: b.status } }).catch(() => null)
  return successResponse({ ok: true })
}
