import { describe, expect, it, vi } from 'vitest'
import { failedQuietly, quietly, setQuietReporter } from '@/lib/errors/quiet'
import { withPushOnNotify } from '@/lib/push/auto'

const tick = () => new Promise((r) => setTimeout(r, 5))
describe('S2662: what fails beside a save leaves a trace', () => {
  it('returns the fallback and reports; a normal refusal is not a fault; a broken reporter is harmless', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const seen: string[] = []
    setQuietReporter(async (e) => { seen.push(`${e.where}|${e.message}`) })
    expect(await Promise.reject(new Error('boom')).catch(quietly('partner report', null))).toBeNull()
    failedQuietly('same row', Object.assign(new Error('x'), { code: 'P2002' }))
    await tick()
    expect(seen).toEqual(['partner report|Error: boom'])
    setQuietReporter(async () => { throw new Error('reporter down') })
    failedQuietly('a', new Error('b')); await tick()
  })
  it('a notice that cannot be written is reported and still throws to its writer; the report about errors never loops', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const seen: string[] = []; setQuietReporter(async (e) => { seen.push(e.where) })
    type Hook = (a: { args: unknown; query: () => Promise<never> }) => Promise<unknown>
    let hooks!: { create: Hook; createMany: Hook }
    withPushOnNotify({ $extends: (x: { query: { notification: typeof hooks } }) => { hooks = x.query.notification; return {} } } as never)
    const query = async () => { throw new Error('no database') }
    await expect(hooks.createMany({ args: { data: [{ userId: 'u', title: 't', message: 'm', type: 'ABSENCE' }] }, query })).rejects.toThrow()
    await expect(hooks.create({ args: { data: { userId: 'u', title: 't', message: 'm', type: 'SYSTEM_ERROR' } }, query })).rejects.toThrow()
    await tick()
    expect(seen).toEqual(['notice ABSENCE'])
  })
})
