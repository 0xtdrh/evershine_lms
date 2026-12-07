import { describe, expect, it, vi } from 'vitest'

const held = new Set<string>()
const queryRaw = vi.fn(async (strings: TemplateStringsArray, name: string) => {
  const sql = strings.join('?')
  if (sql.includes('GET_LOCK')) { if (held.has(name)) return [{ ok: 0 }]; held.add(name); return [{ ok: 1 }] }
  if (sql.includes('RELEASE_LOCK')) { held.delete(name); return [{ ok: 1 }] }
  return []
})
vi.mock('@/lib/prisma', () => ({ prisma: { $transaction: async (fn: (tx: unknown) => unknown) => fn({ $queryRaw: queryRaw }) } }))

import { withNamedLock } from '@/lib/db/named-lock'

describe('withNamedLock (night hunt 7/12: double clicks)', () => {
  it('runs the job and lets the key go afterwards', async () => {
    expect(await withNamedLock('k1', async () => 'done', () => 'busy')).toBe('done')
    expect(held.has('k1')).toBe(false)
  })

  it('a second run of the same key while the first holds it gets «busy»; another key is not blocked', async () => {
    const r = await withNamedLock('k2', async () => [
      await withNamedLock('k2', async () => 'second', () => 'busy'),
      await withNamedLock('k3', async () => 'other', () => 'busy'),
    ], () => ['outer busy'])
    expect(r).toEqual(['busy', 'other'])
  })

  it('lets the key go even when the job fails', async () => {
    await expect(withNamedLock('k4', async () => { throw new Error('x') }, () => 'busy')).rejects.toThrow('x')
    expect(held.has('k4')).toBe(false)
  })
})
