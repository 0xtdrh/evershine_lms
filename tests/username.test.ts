// Registration د2 (owner 5/12): a child with no mobile signs in with a username like «ahmed.tn24».
import { describe, it, expect } from 'vitest'
import { latinName, makeUsername, isUsername } from '@/lib/accounts/username'

describe('child username', () => {
  it('common Arabic names get their usual spelling; others letter by letter', () => {
    expect(latinName('أحمد')).toBe('ahmed')
    expect(latinName('محمد علي')).toBe('mohamed')
    expect(latinName('عبد الرحمن')).toBe('abdelrahman')
    expect(latinName('مَرْيَم')).toBe('mariam')
    expect(latinName('Youssef')).toBe('youssef')
    expect(latinName('شهد')).toBe('shhd')
    expect(latinName('؟')).toBe('student')
  })
  it('two digits first, never one already taken, more digits when the short ones run out', () => {
    let i = 0
    const seq = [0.1, 0.1, 0.5]
    const r = () => seq[i++ % seq.length]
    expect(makeUsername('أحمد', [], () => 0.15)).toBe('ahmed.tn23')
    expect(makeUsername('أحمد', ['ahmed.tn19'], r)).toBe('ahmed.tn55')
    const all2 = Array.from({ length: 90 }, (_, k) => `ahmed.tn${10 + k}`)
    expect(makeUsername('أحمد', all2, () => 0)).toBe('ahmed.tn100')
  })
  it('the login box knows a username', () => {
    expect(isUsername('Ahmed.TN24')).toBe(true)
    expect(isUsername('01012345678')).toBe(false)
    expect(isUsername('ahmed24')).toBe(false)
  })
})
