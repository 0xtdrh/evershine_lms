/**
 * S2792 (owner 26/12): «بيانات التمرين» — the TRAINING copy only (TRAINING_MODE=1; anywhere else 404) and the Super Admin only.
 * GET — what is already made · POST { step } — makes one step (each runs once; the page calls them one after the other).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { isTrainingMode } from '@/lib/training/notes'
import { runSeedStep, seedState } from '@/lib/training/seed'
import { isSeedStep } from '@/lib/training/seed-steps'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

async function gate() {
  if (!isTrainingMode()) return { err: errors.notFound('Training data') }
  const { session, error } = await requireSession()
  if (error || !session) return { err: error! }
  if (String(session.user.role) !== 'SUPER_ADMIN') return { err: errors.forbidden() }
  return { user: { id: session.user.id as string, role: String(session.user.role) } }
}

export async function GET() {
  const g = await gate()
  return g.err ?? successResponse(await seedState())
}

export async function POST(req: NextRequest) {
  const g = await gate()
  if (g.err) return g.err
  const step = ((await req.json().catch(() => null)) as { step?: unknown } | null)?.step
  if (!isSeedStep(step)) return errors.badRequest('Unknown step · خطوة مش معروفة')
  try {
    return successResponse(await runSeedStep(step, { user: g.user!, origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' }))
  } catch (e) {
    console.error('[TRAINING_SEED]', step, e)
    return errorResponse('SEED_FAILED', (e as Error).message.slice(0, 300), 409)
  }
}
