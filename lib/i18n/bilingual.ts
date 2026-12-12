import { L } from '@/lib/i18n/client'

/**
 * A label map that answers in the screen language (read at render time): bi({ CALL: ['📞 Call', '📞 مكالمة'] }).CALL
 * S16 (12/12): it also lists its keys, so Object.keys / Object.entries / `in` work — before, Object.keys gave [] and
 * every <Select> built from it (e.g. the contact-log «السبب») opened EMPTY.
 */
export function bi(m: Record<string, [string, string]>): Record<string, string> {
  return new Proxy({} as Record<string, string>, {
    get: (_t, k) => (typeof k === 'string' && m[k] ? L(m[k][0], m[k][1]) : undefined),
    has: (_t, k) => typeof k === 'string' && k in m,
    ownKeys: () => Object.keys(m),
    getOwnPropertyDescriptor: (_t, k) =>
      typeof k === 'string' && m[k] ? { value: L(m[k][0], m[k][1]), enumerable: true, configurable: true, writable: false } : undefined,
  })
}
