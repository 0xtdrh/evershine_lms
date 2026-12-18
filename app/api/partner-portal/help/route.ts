/** GET /api/partner-portal/help — S1130: the help-centre answers written for partners (audience PARTNER), read-only. */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { listArticles } from '@/lib/support/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error } = await ask(request)
  if (error) return error
  try {
    const all = await listArticles({ role: 'PARTNER', manage: false })
    return successResponse({ articles: all.filter((a) => a.audience === 'PARTNER') })
  } catch (e) { console.error('[PP_HELP]', e); return errors.internal() }
}
