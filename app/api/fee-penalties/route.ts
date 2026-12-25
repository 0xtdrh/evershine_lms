import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'
import { createFeePolicySchema } from '@/lib/validation/academic'
import { allowsCampus } from '@/lib/places/rules'
import { loadPlaces } from '@/lib/places/server'
import type { Role } from '@prisma/client'

const NOT_YOURS = 'Choose one of your branches (only head office sets the rule of every branch) · اختار فرع من فروعك (قاعدة كل الفروع من الإدارة بس)'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'fee_penalties', 'read')
  if (denied) return denied

  const includeInactive = new URL(request.url).searchParams.get('includeInactive') === '1'

  const policies = await prisma.feePolicy.findMany({
    where: includeInactive ? undefined : { isActive: true },
    include: { campus: { select: { name: true } }, batch: { select: { name: true } } },
  })
  return successResponse(policies)
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'fee_penalties', 'create')
  if (denied) return denied

  const parsed = createFeePolicySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)

  const campusId = parsed.data.campusId ?? null
  // security night 25/12: someone limited to places sets the late fees of those places only (no branch = every branch)
  if (!allowsCampus(await loadPlaces(session.user), campusId)) return errors.forbidden(NOT_YOURS)
  const batchId = parsed.data.batchId ?? null
  const duplicate = await prisma.feePolicy.findFirst({
    where: { campusId, batchId, isActive: true },
    select: { id: true },
  })
  if (duplicate) return errors.conflict('An active fee policy already exists for this scope')

  const policy = await prisma.$transaction(async (tx) => {
    const created = await tx.feePolicy.create({
      data: {
        campusId,
        batchId,
        graceDays: parsed.data.graceDays,
        penaltyType: parsed.data.penaltyType,
        penaltyValue: parsed.data.penaltyValue,
        maxPenalty: parsed.data.maxPenalty,
        allowedLeavesPerMonth: parsed.data.allowedLeavesPerMonth,
        leavePenaltyAmount: parsed.data.leavePenaltyAmount,
        allowedAbsencesPerMonth: parsed.data.allowedAbsencesPerMonth,
        absencePenaltyAmount: parsed.data.absencePenaltyAmount,
      },
    })
    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'CREATE',
        entityType: 'FeePolicy',
        entityId: created.id,
        changes: parsed.data,
      },
    })
    return created
  })

  return createdResponse(policy)
}
