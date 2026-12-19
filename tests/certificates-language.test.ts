import { describe, expect, it } from 'vitest'
import { certTitleIn, isPaper, levelNameIn } from '@/lib/certificates/title'
import { copiesOf, fieldLines, fieldText, inLanguage, LANGS, plainDesign, type PrintData, type TemplateDesign } from '@/lib/certificates/design'
import { cleanDesign } from '@/lib/certificates/templates'
import { cleanCertSettings } from '@/lib/certificates/settings'
import { localizeMessage } from '@/lib/i18n/api-messages'

const data: PrintData = { number: 'TN-CERT-2026-00001', title: 'Robotics — Level Completion', nameAr: 'عمر', nameEn: 'Omar', course: 'Robotics', level: 'Level 1', track: null, campus: null, issuedOn: '2026-12-10', finalScore: null }
const two: TemplateDesign = { ...plainDesign('TWO'), front: { backgroundUrl: '/a', backgroundUrlEn: '/b', layout: [] }, back: { backgroundUrl: '/c', layout: [] } }

describe('S890: certificate language', () => {
  it('system titles are translated both ways; a typed title stays', () => {
    expect(certTitleIn('Robotics — Level Completion', 'ar')).toBe('إتمام المستوى — Robotics')
    expect(certTitleIn('Robotics — Level Completion', 'en')).toBe('Robotics — Level Completion')
    expect(certTitleIn('Builders — Track Graduation', 'ar')).toBe('تخرّج من المسار — Builders')
    expect(certTitleIn('Star of the Month — Kawthar — 2026-11', 'ar')).toBe('نجم الشهر — Kawthar — نوفمبر 2026')
    expect(certTitleIn('NovaBuilders — Level 1', 'ar')).toBe('NovaBuilders — المستوى 1')
    expect(certTitleIn('مدرّب الشهر — 2026-11', 'en')).toBe('Instructor of the Month — November 2026')
    expect(certTitleIn('شكر وتقدير — 2 سنتين مع TechNova', 'en')).toBe('Appreciation — 2 years with TechNova')
    expect(certTitleIn('Robotics Day Hurghada', 'ar')).toBe('Robotics Day Hurghada')
    expect(levelNameIn('المستوى 3', 'en')).toBe('Level 3')
    expect(levelNameIn('Beginner', 'ar')).toBe('Beginner')
  })
  it('four choices; TWO prints an Arabic then an English certificate, each with its own picture', () => {
    expect(LANGS).toEqual(['AR', 'EN', 'TWO', 'BOTH'])
    expect(copiesOf(two).map((d) => [d.language, d.front.backgroundUrl, d.back?.backgroundUrl])).toEqual([['AR', '/a', '/c'], ['EN', '/b', '/c']])
    expect(copiesOf(plainDesign('BOTH'))).toHaveLength(1)
    expect(inLanguage(two, 'EN').language).toBe('EN')
    expect(inLanguage(two, null)).toBe(two)
  })
  it('one certificate with both languages: the title on two lines, the rest as before', () => {
    expect(fieldLines('title', data, 'BOTH')).toEqual(['إتمام المستوى — Robotics', 'Robotics — Level Completion'])
    expect(fieldLines('title', { ...data, title: 'Robotics Day' }, 'BOTH')).toEqual(['Robotics Day'])
    expect(fieldLines('title', data, 'AR')).toEqual(['إتمام المستوى — Robotics'])
    expect(fieldText('levelName', data, 'BOTH')).toBe('Level 1 · المستوى 1')
    expect(fieldLines('trackName', data, 'EN')).toEqual([])
  })
  it('S1346: papers of the documents centre have a name in the language of the screen, and are not a moment to share', () => {
    expect(certTitleIn('Generated BONAFIDE Document', 'ar')).toBe('إفادة قيد')
    expect(certTitleIn('Generated ID CARD Document', 'en')).toBe('Student ID card')
    expect(isPaper('Generated BONAFIDE Document')).toBe(true)
    expect(isPaper('Robotics — Level Completion')).toBe(false)
  })
  it('free text in two languages', () => {
    const t = 'We certify {name} || نشهد أن {name}'
    expect(fieldText('text', data, 'AR', t)).toBe('نشهد أن عمر')
    expect(fieldText('text', data, 'EN', t)).toBe('We certify Omar')
    expect(fieldLines('text', data, 'BOTH', t)).toHaveLength(2)
    expect(fieldText('text', data, 'EN', 'plain {number}')).toBe('plain TN-CERT-2026-00001')
  })
  it('saved designs + settings keep the language; a wrong one falls back', () => {
    expect(cleanDesign({ language: 'TWO' }).language).toBe('TWO')
    expect(cleanDesign({ language: 'FR' }).language).toBe('AR')
    expect(cleanDesign({ front: { backgroundUrlEn: 'https://evil.example/x.png', layout: [] } }).front.backgroundUrlEn).toBeUndefined()
    expect(cleanCertSettings({ language: 'TWO' }).language).toBe('TWO')
    expect(cleanCertSettings({}).language).toBe('BOTH')
  })
})

describe('S912: a locked lesson answers in the language of the screen', () => {
  const m = 'Comes out on Tuesday 15/12, 18:00. · الدرس ده هينزل يوم الثلاثاء 15/12 الساعة 6:00 م.'
  it('one side only', () => {
    expect(localizeMessage(m, 'ar')).toBe('الدرس ده هينزل يوم الثلاثاء 15/12 الساعة 6:00 م.')
    expect(localizeMessage(m, 'en')).toBe('Comes out on Tuesday 15/12, 18:00.')
  })
})
