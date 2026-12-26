import { describe, expect, it } from 'vitest'
import { code128, code128Bars } from '@/lib/inventory/code128'
import { cleanSettings, extendTo, needsReason, orderQty, readItemCode, scanAction, scanIsMust, supplierChoice } from '@/lib/inventory/rules'
import { pixelReader } from '@/lib/scan/decoder'
import QRCode from 'qrcode'

/** draws bars / dots the way a camera would see them */
function paint(w: number, h: number, dark: (x: number, y: number) => boolean) {
  const g = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = dark(x, y) ? 20 : 235
  return g
}
describe('2-ج: the label is read by the same reader an iPhone uses', () => {
  it('Code 128 of our numbers', async () => {
    const read = await pixelReader()
    for (const t of ['TN-KT-00001', 'ITM-0042']) {
      const b = code128Bars(t)!, k = 3
      expect(read(paint(b.width * k, 90, (x) => b.bars.some((r) => x >= r.x * k && x < (r.x + r.w) * k)), b.width * k, 90)).toBe(t)
    }
    expect(code128('كيت')).toBeNull()
  })
  it('the QR link', async () => {
    const read = await pixelReader(), q = QRCode.create('https://x.test/dashboard/inventory/scan?code=TN-KT-00001', {}), n = q.modules.size, k = 6, m = 4 * k, w = n * k + 2 * m
    expect(read(paint(w, w, (x, y) => { const c = Math.floor((x - m) / k), r = Math.floor((y - m) / k); return c >= 0 && r >= 0 && c < n && r < n && !!q.modules.get(r, c) }), w, w)).toContain('TN-KT-00001')
  })
})
describe('2-ج: rules', () => {
  it('one scan does the right thing', () => {
    expect(scanAction('OUT', 'PLACE')).toBe('CHECKOUT'); expect(scanAction('OUT', 'TEACHER')).toBe('OUT_ALREADY'); expect(scanAction('OUT', 'LOST')).toBe('NOT_READY')
    expect(scanAction('IN', 'STUDENT')).toBe('RETURN'); expect(scanAction('IN', 'PLACE')).toBe('HERE'); expect(scanAction('IN', 'GONE')).toBe('NOT_READY')
  })
  it('no way out without a scan or a reason', () => {
    expect(needsReason('CHECKOUT', false, '', true)).toBe(true); expect(needsReason('TRANSFER', false, 'x', true)).toBe(true)
    expect(needsReason('CHECKOUT', true, '', true)).toBe(false); expect(needsReason('CHECKOUT', false, 'label fell off', true)).toBe(false)
    expect(needsReason('CHECKIN', false, '', true)).toBe(false); expect(needsReason('CHECKOUT', false, '', false)).toBe(false)
    expect(cleanSettings({}).scanToLeave).toBe(true)
  })
  it('S2803: when scanning is a must no reason opens the door', () => {
    expect(scanIsMust('CHECKOUT', false, true)).toBe(true); expect(scanIsMust('TRANSFER', false, true)).toBe(true)
    expect(scanIsMust('CHECKOUT', true, true)).toBe(false); expect(scanIsMust('RETURN', false, true)).toBe(false); expect(scanIsMust('CHECKOUT', false, false)).toBe(false)
    expect(cleanSettings({}).scanOnly).toBe(false)
  })
  it('order again: how many, and from whom', () => {
    expect(orderQty(3, 10, 0)).toBe(17); expect(orderQty(3, 10, 17)).toBe(0)
    const c = supplierChoice([{ supplierId: 'a', price: 5, at: '2026-01-01' }, { supplierId: 'a', price: 9, at: '2026-02-01' }, { supplierId: 'b', price: 7, at: '2026-01-05' }], 'a')
    expect([c.cheapest?.supplierId, c.cheapest?.price, c.last?.price]).toEqual(['b', 7, 9])
  })
  it('a longer rent starts at the old end, a late one from today; the shelf code is read from any text', () => {
    const now = new Date('2026-12-26T10:00:00Z'), d = 86400_000
    expect(+extendTo(new Date(+now + 5 * d), now, 1, 30)).toBe(+now + 35 * d); expect(+extendTo(new Date(+now - 5 * d), now, 1, 30)).toBe(+now + 30 * d)
    expect(readItemCode(' itm-0007 ')).toBe('ITM-0007'); expect(readItemCode('622100')).toBeNull()
  })
})
