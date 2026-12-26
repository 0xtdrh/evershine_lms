import { describe, it, expect } from 'vitest'
import { taskTitleIn } from '@/lib/work/auto-title'
import { autoKind } from '@/lib/work/auto-rules'

describe('S933 auto task title in English', () => {
  const k = autoKind('CONFIRM_TOMORROW')!
  it('Arabic stays', () => { expect(taskTitleIn(`${k.ar} (3 جروبات)`, 'CONFIRM_TOMORROW', 'ar')).toBe(`${k.ar} (3 جروبات)`) })
  it('English swaps the kind name and keeps the number', () => { expect(taskTitleIn(`${k.ar} (3 جروبات)`, 'CONFIRM_TOMORROW', 'en')).toBe(`${k.en} (3)`) })
  it('a hand-made task is untouched', () => { expect(taskTitleIn('اشتري ورق', null, 'en')).toBe('اشتري ورق') })
})
