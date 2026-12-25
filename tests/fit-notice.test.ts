import { describe, expect, it } from 'vitest'
import { fitNotice, withPushOnNotify } from '@/lib/push/auto'

describe('S2661: a notice always fits its columns', () => {
  const long = 'سبب طويل جدًا '.repeat(40)
  it('title, message and the Arabic title are cut at 190; the Arabic text stays whole; short ones are untouched', () => {
    const r = fitNotice({ userId: 'u', title: long, message: `Rejected. Reason: ${long}`, titleAr: long, messageAr: long })
    expect([r.title.length, r.message.length, r.titleAr!.length]).toEqual([190, 190, 190])
    expect(r.message.endsWith('…')).toBe(true)
    expect(r.messageAr).toBe(long)
    expect(fitNotice({ title: 'a', message: 'b', titleAr: null })).toEqual({ title: 'a', message: 'b', titleAr: null })
    expect(fitNotice({ title: '😀'.repeat(150), message: 'b' }).title).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/)
  })
  it('every write goes through it: one, many, and a single row given to createMany', async () => {
    type Hook = (a: { args: unknown; query: (x: unknown) => unknown }) => Promise<unknown>
    let hooks!: { create: Hook; createMany: Hook }
    withPushOnNotify({ $extends: (x: { query: { notification: typeof hooks } }) => { hooks = x.query.notification; return {} } } as never)
    const row = { userId: 'u', title: 't', message: long, type: 'X' }
    const seen = async (h: Hook, data: unknown) => { let got: unknown; await h({ args: { data, skipDuplicates: true }, query: (x) => { got = x; return 1 } }); return got as { data: unknown; skipDuplicates: boolean } }
    expect(((await seen(hooks.create, row)).data as typeof row).message.length).toBe(190)
    const many = await seen(hooks.createMany, [row, row])
    expect((many.data as typeof row[]).map((r) => r.message.length)).toEqual([190, 190])
    expect(many.skipDuplicates).toBe(true)
    expect(((await seen(hooks.createMany, row)).data as typeof row).message.length).toBe(190)
  })
})
