/** S1336 (owner 18/12): change-log fields that point at a person (approvedById, createdById, receivedBy…) show the name. Pure. */
/** a field that holds a person's user id */
const PERSON = /(ById|UserId|^userId|By)$/
const looksId = (v: unknown): v is string => typeof v === 'string' && /^c[a-z0-9]{20,30}$/.test(v)
export function personValues(c: unknown): string[] {
  const o = (c ?? {}) as { changed?: Record<string, unknown>; after?: Record<string, unknown>; before?: Record<string, unknown> }
  const pairs: [string, unknown][] = [...Object.entries(o.after ?? {}), ...Object.entries(o.before ?? {})]
  for (const [k, v] of Object.entries(o.changed ?? {})) if (Array.isArray(v)) pairs.push([k, v[0]], [k, v[1]])
  return pairs.filter(([k, v]) => PERSON.test(k) && looksId(v)).map(([, v]) => v as string)
}
export function withPeople(c: unknown, names: Map<string, string>): unknown {
  if (!c || typeof c !== 'object') return c
  const name = (k: string, v: unknown) => (PERSON.test(k) && looksId(v) && names.get(v) ? names.get(v) : v)
  const o = c as { changed?: Record<string, [unknown, unknown]>; after?: Record<string, unknown>; before?: Record<string, unknown> }
  const map = (x?: Record<string, unknown>) => x && Object.fromEntries(Object.entries(x).map(([k, v]) => [k, name(k, v)]))
  return {
    ...o,
    ...(o.after && { after: map(o.after) }),
    ...(o.before && { before: map(o.before) }),
    ...(o.changed && { changed: Object.fromEntries(Object.entries(o.changed).map(([k, pair]) => [k, Array.isArray(pair) ? [name(k, pair[0]), name(k, pair[1])] : pair])) }),
  }
}
