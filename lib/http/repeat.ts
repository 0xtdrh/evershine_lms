/**
 * Night 25/12: the internet was cut after the server saved a payment and before the answer came back — the employee presses
 * again and the money is recorded twice. The browser (lib/api-client.ts) marks a change it sends AGAIN after such a cut with how
 * long ago the first try left; the payment engines then look for the same payment made since that moment and answer with it.
 * A duration and not a time: a wrong phone clock changes nothing. Two equal payments with no cut in between stay two payments.
 */
export const REPEAT_HEADER = 'x-repeat-after-cut'
/** after half an hour the person starts again (and sees the payment on the invoice) */
export const REPEAT_MAX_MS = 30 * 60_000
/** the first try may have reached the server a little before the browser's own count */
const SLACK_MS = 10_000

/** When the first try left; null = not a repeat (or an unusable value). */
export function repeatSince(header: string | null | undefined, now: Date): Date | null {
  if (!header || !/^\d{1,8}$/.test(header)) return null
  const ms = Number(header)
  return ms > REPEAT_MAX_MS ? null : new Date(now.getTime() - ms - SLACK_MS)
}

/** For server code far from the route; outside a request (a job, a script) there is never a repeat. */
export async function repeatedSince(): Promise<Date | null> {
  try { return repeatSince((await (await import('next/headers')).headers()).get(REPEAT_HEADER), new Date()) } catch { return null }
}
