/**
 * GET  /api/partner-portal/people — partners B1: the partner's own accounts (its MANAGER only).
 * POST { name, phone | email, role: COORDINATOR | VIEWER } — the manager adds one of his people; answers the one-time
 * password link to hand over (a manager account is added by TechNova only).
 */
import type { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { outcome } from '@/lib/partners/http'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { managesPeople } from '@/lib/partner-portal/rules'
import { addPerson, listPeople } from '@/lib/partner-portal/staff'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!managesPeople(ctx.role, ctx.places)) return refuse('FORBIDDEN', 'Only the manager sees the accounts · الحسابات للمدير بس')
  if (ctx.demo) return successResponse([{ id: 'd1', name: 'أ. سامح (المدير)', email: null, phone: '010•••••••1', role: 'MANAGER', isActive: true, lastSeenAt: null, linkWaiting: false }, { id: 'd2', name: 'أ. منى (المنسقة)', email: null, phone: '011•••••••2', role: 'COORDINATOR', isActive: true, lastSeenAt: null, linkWaiting: true }])
  return successResponse(await listPeople(ctx.partnerId))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!managesPeople(ctx.role, ctx.places) || ctx.preview) return refuse('FORBIDDEN', 'Only the manager adds accounts · إضافة الحسابات للمدير بس')
  const r = await addPerson(ctx.userId, ctx.partnerId, ((await request.json().catch(() => null)) ?? {}) as never, { allowManager: false })
  if (!r.ok) return outcome(r)
  await portalLog(ctx, 'ADD_PERSON')
  return createdResponse((r as { value: unknown }).value, 'Account added · الحساب اتضاف')
}
