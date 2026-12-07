import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { withNamedLock } from './named-lock'

/**
 * night hunt 7/12: wraps a route so the SAME person runs it one request at a time. A double click on «create» then waits for
 * the first request, and the route's own «already exists?» check refuses the second instead of both passing it together.
 * Different people are never slowed down by each other.
 */
export function oneAtATime<A extends unknown[], R extends Response>(name: string, handler: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R | Response> => {
    const session = await auth()
    if (!session?.user?.id) return handler(...args)
    return withNamedLock(`tn-1:${name}:${session.user.id}`, () => handler(...args),
      () => errors.conflict('Still saving your last request — try again in a moment · لسه بنحفظ الطلب اللي قبله، جرّب كمان شوية'))
  }
}
