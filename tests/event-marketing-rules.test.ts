import { describe, expect, it } from 'vitest'
import {
  CHANNEL_RE, MARKETING_DEFAULTS, MOMENTS, abWinner, bestOffer, byImportance, cleanMarketingSettings, cut, faqFor, inviteText, marketingOf, mayTell, ownChannel, postPlan, readSrc, results,
  seatsAr, seatsLine, srcOf, suggestMoments, tagsFor, textFor, type Facts,
} from '@/lib/events/marketing-rules'
import { sourceOf } from '@/lib/forms/rules'

const F: Facts = {
  kind: 'WORKSHOP', titleAr: 'ورشة الروبوت', titleEn: 'Robot workshop', aboutAr: 'نبني روبوت بيمشي', aboutEn: 'We build a walking robot', whenAr: 'الجمعة 25 ديسمبر 10:00', whenEn: 'Friday 25 December 10:00',
  placeAr: 'الكوثر', placeEn: 'Kawthar', ageFrom: 6, ageTo: 12, seats: null, early: null,
}

describe('event marketing: links', () => {
  it('a channel and its second version pass through the booking form unchanged', () => {
    for (const [c, v] of [['FB', 'A'], ['FB', 'B'], ['PARTNER:cabcdefghijklmnopqrstuvwx', 'B'], ['X-radio-nile', 'A'], ['REF:TN-REF-KERO12', 'A']] as const) {
      const src = srcOf(c, v)
      expect(src.length).toBeLessThanOrEqual(40)
      expect(sourceOf({ src }).source).toBe(src)
      expect(readSrc(src)).toEqual({ channel: c, variant: v })
    }
    expect(readSrc('<script>')).toBeNull()
    expect(readSrc('')).toBeNull()
  })
  it('our own channel is a safe short name; nobody makes the system ones by hand', () => {
    expect(ownChannel('Radio  Nile FM!')).toBe('X-radio-nile-fm')
    for (const [c, ok] of [['X-radio', true], ['X-', false], ['REF:TN-REF-A1', false], ['GP:ABC', false]] as const) expect(CHANNEL_RE.test(c)).toBe(ok)
  })
})

describe('event marketing: the seats line', () => {
  it('changes by itself', () => {
    expect(seatsLine(null, 5, true)).toBeNull()
    expect(seatsLine(6, 5, true)).toBeNull()
    expect(seatsLine(5, 5, true)!.ar).toBe('باقي 5 أماكن بس')
    expect(seatsLine(1, 5, true)).toEqual({ en: 'Only 1 seat left', ar: 'باقي مكان واحد بس' })
    expect(seatsLine(0, 5, true)!.ar).toContain('قائمة الانتظار')
    expect(seatsLine(0, 5, false)!.en).toBe('Fully booked')
    expect([seatsAr(2), seatsAr(10), seatsAr(11)]).toEqual(['مكانين', '10 أماكن', '11 مكان'])
  })
})

describe('event marketing: texts', () => {
  const every = (f: Facts) => (['PARENTS', 'TEENS', 'SCHOOLS', 'TOURISTS'] as const).flatMap((a) => (['short', 'long'] as const).map((s) => textFor(a, s, f, 'https://x/s/abc')))
  it('never a price, the link is the last line, English for tourists', () => {
    const all = every({ ...F, seats: seatsLine(3, 5, true) })
    for (const x of all) {
      expect(x.split('\n').at(-1)).toBe('https://x/s/abc')
      expect(x).not.toMatch(/جنيه|EGP|ج\.م|\n{3,}|undefined|null/)
    }
    expect(all[6] + all[7]).not.toMatch(/[\u0600-\u06ff]/)
    expect(all[0]).toContain('باقي 3 أماكن')
  })
  it('no empty lines of missing facts', () => {
    for (const x of every({ ...F, placeAr: '', placeEn: '', ageFrom: null, ageTo: null, aboutAr: null, aboutEn: null })) expect(x).not.toMatch(/📍|👧|\n{3,}/)
  })
  it('the own headline, the early offer, tomorrow, the thank-you', () => {
    expect(textFor('PARENTS', 'short', F, 'L', { ar: 'ابني روبوتك' })).toContain('✨ ابني روبوتك')
    expect(textFor('PARENTS', 'short', { ...F, early: { pct: 15, until: '2026-12-20' } }, 'L')).toContain('خصم 15% للي يحجز لحد 20 ديسمبر')
    expect(textFor('PARENTS', 'short', F, 'L', undefined, 'TOMORROW').startsWith('⏰ بكرة!')).toBe(true)
    const r = textFor('PARENTS', 'long', { ...F, seats: seatsLine(2, 5, true) }, 'L', undefined, 'RECAP')
    expect(r).toContain('شكرًا')
    expect(r).not.toContain('باقي')
  })
  it('hashtags: ours, the kind, the own ones once', () => {
    expect(tagsFor('CAMP', true, ['#صيف 2027', 'TechNova'])).toBe('#TechNova #الغردقة #روبوتيكس #برمجة_للأطفال #معسكر #صيف_2027')
  })
})

describe('event marketing: the posting plan', () => {
  const plan = (a: string, b: string, t: string) => postPlan(a, b, t).map((p) => `${p.kind}:${p.due}`)
  it('two weeks before, then 7, 3, 1, the day, and the day after the last day', () => {
    expect(plan('2027-01-20', '2027-01-22', '2026-12-19')).toEqual(['ANNOUNCE:2027-01-06', 'REMIND:2027-01-13', 'LAST_SEATS:2027-01-17', 'TOMORROW:2027-01-19', 'LIVE:2027-01-20', 'RECAP:2027-01-23'])
  })
  it('published late: announced today, the passed ones left out', () => {
    expect(plan('2026-12-23', '2026-12-23', '2026-12-19')).toEqual(['ANNOUNCE:2026-12-19', 'LAST_SEATS:2026-12-20', 'TOMORROW:2026-12-22', 'LIVE:2026-12-23', 'RECAP:2026-12-24'])
    expect(plan('2026-12-19', '2026-12-19', '2026-12-19')).toEqual(['ANNOUNCE:2026-12-19', 'LIVE:2026-12-19', 'RECAP:2026-12-20'])
  })
})

describe('event marketing: one offer, the biggest', () => {
  const f = { today: '2026-12-19', friendPct: 0, winBackPct: 0, variant: 'A' as const }
  it('picks the biggest and never adds them up', () => {
    expect(bestOffer({}, f)).toBeNull()
    expect(bestOffer({ earlyPct: 10, earlyUntil: '2026-12-19' }, f)).toEqual({ pct: 10, why: 'EARLY' })
    expect(bestOffer({ earlyPct: 10, earlyUntil: '2026-12-18' }, f)).toBeNull()
    expect(bestOffer({ earlyPct: 10, earlyUntil: '2026-12-30' }, { ...f, friendPct: 15 })).toEqual({ pct: 15, why: 'FRIEND' })
    expect(bestOffer({ versionB: { on: true, offerPct: 20 } }, { ...f, variant: 'B' })!.why).toBe('VERSION_B')
    expect(bestOffer({ versionB: { on: false, offerPct: 20 } }, { ...f, variant: 'B' })).toBeNull()
  })
  it('the cut is to the piastre', () => {
    expect(cut(99, 15)).toBe(84.15)
    expect(cut(100, 0)).toBe(100)
  })
})

describe('event marketing: who is told', () => {
  it('the weekly limit, switched off, told before, booked', () => {
    const ok = { muted: false, last7: 1, max: 2, toldThis: false, booked: false }
    expect(mayTell(ok)).toBe(true)
    for (const x of [{ muted: true }, { last7: 2 }, { toldThis: true }, { booked: true }]) expect(mayTell({ ...ok, ...x })).toBe(false)
  })
  it('every moment has a place in the order and kind words', () => {
    expect([...MOMENTS].sort(byImportance)[0]).toBe('NOT_CONTINUING')
    const f = { titleEn: 'E', titleAr: 'ف', whenEn: 'w', whenAr: 'و', pct: 0 }
    for (const m of MOMENTS) {
      const x = inviteText(m, 'كيرو', f)
      expect(`${x.titleAr} ${x.messageAr}`).not.toMatch(/خطر|undefined|خصم/)
      expect(byImportance(m, m)).toBe(0)
    }
    expect(inviteText('WIN_BACK', 'كيرو', { ...f, pct: 20 }).messageAr).toContain('خصم 20%')
    expect(suggestMoments('OTHER')).toEqual([])
  })
})

describe('event marketing: saved data, questions, results', () => {
  it('one bad old field never hides the rest; settings keep their defaults', () => {
    expect(marketingOf({ earlyPct: 900, headlineAr: 'هاي' })).toEqual({ headlineAr: 'هاي' })
    expect(marketingOf(null)).toEqual({})
    const s = cleanMarketingSettings({ weeklyMax: 99, seatsAt: 3, rules: { AT_RISK: false } })
    expect([s.weeklyMax, s.seatsAt, s.rules.AT_RISK, s.rules.WAITING]).toEqual([2, 3, false, true])
    expect(MARKETING_DEFAULTS.rules.AT_RISK).toBe(true)
  })
  it('the own questions come first; a free event does not talk about money', () => {
    const q = faqFor({ ageFrom: 6, ageTo: 12, cancelHours: 24, waitingList: false, photoRule: 'NONE', online: false, certificate: false, paid: false }, [{ qAr: 'فيه أكل؟', aAr: 'أيوه' }])
    expect(q[0]).toEqual({ qAr: 'فيه أكل؟', aAr: 'أيوه', qEn: 'فيه أكل؟', aEn: 'أيوه' })
    expect(q.some((x) => x.aAr.includes('المحفظة') || x.qAr.includes('تصوّروا') || x.qAr.includes('كملت'))).toBe(false)
  })
  it('counts per channel and version; cancelled bookings are out; unknown channels are direct', () => {
    const l = (channel: string, variant: 'A' | 'B', views: number, cost = 0) => ({ channel, variant, label: null, code: 'x', opens: views, views, cost })
    const b = (channel: string | null, status: string, children: number, paid: number) => ({ channel, status, children, paid })
    const r = results([l('FB', 'A', 100, 300), l('FB', 'B', 100), l('IG', 'A', 10)], [
      b('FB', 'CONFIRMED', 2, 200), b('FB', 'WAITING', 1, 0), b('FB', 'CANCELLED', 5, 0), ...Array.from({ length: 12 }, () => b('FB.B', 'CONFIRMED', 1, 50)), b('GP:ABC', 'CONFIRMED', 1, 0), b(null, 'CONFIRMED', 1, 0),
    ], 40)
    expect(r.rows[0]).toMatchObject({ channel: 'FB', variant: 'B', bookings: 12, rate: 12 })
    expect(r.rows[1]).toMatchObject({ bookings: 2, children: 3, income: 200, perBooking: 150 })
    expect(r.friends).toEqual({ bookings: 1, children: 1, income: 0 })
    expect(r.direct).toEqual({ views: 40, bookings: 1, children: 1, income: 0 })
    expect(r.total).toMatchObject({ views: 250, bookings: 16, cost: 300 })
    expect(abWinner(r.rows).better).toBe('B')
    expect(abWinner(r.rows.slice(1)).better).toBe('WAIT')
  })
})
