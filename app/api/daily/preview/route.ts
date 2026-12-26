/** N1: preview a game (any seed) with the same player — staff with nova_daily:read. Gives the key so the maker can check it. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { checkGame, previewRound } from '@/lib/daily/engine'
import { grade } from '@/lib/daily/rules'

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'read')) return errors.forbidden()
  const b = await req.json().catch(() => ({})) as { template?: string; data?: unknown; difficulty?: number; seed?: string; answer?: unknown }
  const problems = checkGame({ template: String(b.template ?? ''), data: b.data, skill: 'LOGIC', ageMin: 5, ageMax: 14, difficulty: Number(b.difficulty ?? 2), titleAr: 'x' })
  if (problems.length) return errors.badRequest(problems[0])
  const r = previewRound(String(b.template), b.data, Number(b.difficulty ?? 2), String(b.seed ?? 'preview').slice(0, 60))
  return successResponse({ ...r, result: 'answer' in b ? grade(r.round, r.key, b.answer) : null })
}
