import { afterEach, describe, expect, it, vi } from 'vitest'
import { STEPS, STEP_TEXT, isSeedStep } from '@/lib/training/seed-steps'

// S2792: the practice data exists in the training copy only, whoever asks
vi.mock('@/lib/training/seed', () => ({ runSeedStep: vi.fn(), seedState: vi.fn(async () => ({})) }))
const who = { role: 'SUPER_ADMIN' }
vi.mock('@/lib/academic/api-helpers', () => ({ requireSession: async () => ({ session: { user: { id: 'u1', role: who.role } } }) }))

afterEach(() => { delete process.env.TRAINING_MODE; who.role = 'SUPER_ADMIN' })
const ask = (step: unknown) => new Request('http://localhost/api/training-seed', { method: 'POST', body: JSON.stringify({ step }) }) as never

describe('practice data (S2792)', () => {
  it('every step has its words and page, and nothing else is a step', () => {
    for (const s of STEPS) expect(STEP_TEXT[s][2].startsWith('/dashboard/')).toBe(true)
    expect(isSeedStep('KITS')).toBe(true)
    expect(isSeedStep('WIPE')).toBe(false)
  })
  it('does not exist outside the training copy, even for the Super Admin', async () => {
    const { GET, POST } = await import('@/app/api/training-seed/route'), { runSeedStep } = await import('@/lib/training/seed')
    expect((await GET()).status).toBe(404)
    expect((await POST(ask('KITS'))).status).toBe(404)
    expect(runSeedStep).not.toHaveBeenCalled()
  })
  it('in the training copy: the Super Admin only, and a known step only', async () => {
    process.env.TRAINING_MODE = '1'
    const { GET, POST } = await import('@/app/api/training-seed/route'), { runSeedStep } = await import('@/lib/training/seed')
    who.role = 'ADMIN'
    expect((await POST(ask('KITS'))).status).toBe(403)
    expect(runSeedStep).not.toHaveBeenCalled()
    who.role = 'SUPER_ADMIN'
    expect((await POST(ask('WIPE'))).status).toBe(400)
    expect((await GET()).status).toBe(200)
  })
})
