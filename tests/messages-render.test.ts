import { describe, expect, it } from 'vitest'
import { checkTemplate, emailHtml, fill, maySend, pick, variablesIn, whatsappLink } from '@/lib/messages/render'

describe('6-2 message templates — rules', () => {
  it('variables are found, filled, and a missing one leaves no «{x}»', () => {
    expect(variablesIn('أهلاً {parent}، {child} اتسجل في {course} {child}')).toEqual(['parent', 'child', 'course'])
    expect(fill('Hi {parent}, {child} starts {date}', { parent: 'Mona', child: 'Ali' })).toBe('Hi Mona, Ali starts')
  })
  it('the template checks: unknown variable, no subject for e-mail, too long for WhatsApp, no channel', () => {
    expect(checkTemplate({ bodyEn: 'x {kid}', bodyAr: '', channels: ['NOTIFY'] }).join()).toContain('{kid}')
    expect(checkTemplate({ bodyEn: 'x', bodyAr: '', channels: ['EMAIL'] }).join()).toContain('subject')
    expect(checkTemplate({ bodyEn: 'x'.repeat(1200), bodyAr: '', channels: ['WHATSAPP'] }).join()).toContain('WhatsApp')
    expect(checkTemplate({ bodyEn: 'x', bodyAr: 'س', channels: [] }).length).toBe(1)
    expect(checkTemplate({ bodyEn: 'Hi {parent}', bodyAr: 'أهلاً {parent}', subjectAr: 'أهلاً', channels: ['EMAIL', 'WHATSAPP'] })).toEqual([])
  })
  it('the e-mail is safe (typed names cannot add HTML), Arabic is right to left, marketing has «stop»', () => {
    const h = emailHtml({ body: 'أهلاً <script>x</script>\nhttps://t.co/a', lang: 'ar', unsubscribeUrl: '/u/tok' })
    expect(h).not.toContain('<script>')
    expect(h).toContain('dir="rtl"')
    expect(h).toContain('href="https://t.co/a"')
    expect(h).toContain('/u/tok')
    expect(emailHtml({ body: 'x', lang: 'en' })).not.toContain('Stop receiving')
  })
  it('WhatsApp link from any Egyptian writing; language fallback; marketing needs a yes', () => {
    expect(whatsappLink('010 1234 5678', 'hi')).toBe('https://wa.me/201012345678?text=hi')
    expect(whatsappLink('12', 'hi')).toBeNull()
    expect(pick('', 'عربي', 'en')).toBe('عربي')
    expect(maySend('SERVICE', null)).toBe(true)
    expect(maySend('MARKETING', null)).toBe(false)
    expect(maySend('MARKETING', 'YES')).toBe(true)
  })
})
