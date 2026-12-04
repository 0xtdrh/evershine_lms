/** S306 onboarding: GET = steps + first-week tasks, POST = start (tasks for the person + a follow-up task for the manager). */
import { successResponse } from '@/lib/api-response'
import { onboardingOf, startOnboarding } from '@/lib/staff/hr-engine'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    return successResponse(await onboardingOf(g.user!, (await params).id))
  } catch (e) {
    return staffFail(e)
  }
}

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    return successResponse(await startOnboarding(g.user!, (await params).id))
  } catch (e) {
    return staffFail(e)
  }
}
