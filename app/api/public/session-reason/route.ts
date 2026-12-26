/**
 * S843 (owner 15/12): the sign-in page asks WHY the last session stopped working, so it can say
 * «your password was changed» / «your account is stopped» instead of a bare sign-in form.
 * Reads the session cookie WITHOUT the guard (the guard already refused it) and answers one word, nothing else.
 */
import { nextAuthSession } from '@/lib/auth'
import { whyRefused } from '@/lib/session-guard'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const session = (await (nextAuthSession as () => Promise<unknown>)()) as Parameters<typeof whyRefused>[0]
    return Response.json({ why: await whyRefused(session) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return Response.json({ why: null }, { headers: { 'Cache-Control': 'no-store' } })
  }
}
