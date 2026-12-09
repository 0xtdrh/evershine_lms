/**
 * Security review 2 (9/12): the visitor's IP for rate limits, sign-in lockouts and proof rows.
 * `x-forwarded-for` is «client, proxy1, proxy2…»: the FIRST value is whatever the visitor typed, so taking it let anyone
 * skip every per-IP limit with a fake header (true behind nginx on a VPS and on the local copy; Vercel overwrites the
 * header so it held there). We take the value our own proxy added: the last one, or the N-th from the end when more
 * trusted proxies sit in front (env CLIENT_IP_HOPS, e.g. 2 behind Cloudflare + nginx). Pure: safe in middleware / edge.
 */
type HeaderBag = { get(name: string): string | null } | null | undefined

export function clientIpFrom(h: HeaderBag): string | null {
  const parts = (h?.get('x-forwarded-for') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const hops = Math.max(1, Math.min(5, Number(process.env.CLIENT_IP_HOPS) || 1))
  const fromList = parts.length ? parts[Math.max(0, parts.length - hops)] : null
  const ip = fromList || h?.get('x-real-ip')?.trim() || null
  return ip ? ip.slice(0, 64) : null
}
