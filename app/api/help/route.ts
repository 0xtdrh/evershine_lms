/**
 * S142: the help page.
 * GET  — every signed-in person: the answers for them (families / students only theirs; staff who manage the page also the
 *        hidden ones) + which request types they may send.
 * POST — a new answer (help_center:create).
 */
import { NextRequest } from 'next/server'
import { successResponse, createdResponse } from '@/lib/api-response'
import { listArticles, saveArticle } from '@/lib/support/engine'
import { getSupportSettings } from '@/lib/complaints/engine'
import { kindsFor } from '@/lib/support/rules'
import { canManageHelp, fail, helpStaff, signedIn } from '@/lib/support/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const manage = canManageHelp(user!.role)
    const [articles, settings] = await Promise.all([listArticles({ role: user!.role, manage }), getSupportSettings()])
    return successResponse({ articles, manage, kinds: kindsFor(user!.role, settings) })
  } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest) {
  const { error, user } = await helpStaff('create')
  if (error) return error
  try { return createdResponse(await saveArticle(user!.id, null, await request.json()), 'Saved · اتحفظت') } catch (e) { return fail(e) }
}
