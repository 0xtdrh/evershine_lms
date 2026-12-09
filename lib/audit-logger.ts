import { Prisma, type PrismaClient } from '@prisma/client'
import type { NextRequest } from 'next/server'
import { clientIpFrom } from '@/lib/http/client-ip'

export type AuditLogChanges = Record<string, unknown> | null


function toInputJsonValue(value: AuditLogChanges): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  if (value === null) return Prisma.JsonNull
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
}

export async function logAudit(params: {
  prismaClient: PrismaClient | Prisma.TransactionClient
  userId: string
  action: string
  entityType: string
  entityId?: string | null
  changes?: AuditLogChanges
  request?: NextRequest
}) {
  const { prismaClient, userId, action, entityType, entityId, changes, request } = params

  const ipAddress =
    clientIpFrom(request?.headers) ||
    (request as any)?.ip ||
    null
  const userAgent = request?.headers.get('user-agent') || null

  return prismaClient.auditLog.create({
    data: {
      userId,
      action,
      entityType,
      entityId,
      changes: toInputJsonValue(changes ?? null),
      ipAddress,
      userAgent,
    },
  })
}
