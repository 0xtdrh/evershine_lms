/**
 * Registration د5 «after the confirmation» (owner 6/12) — pure rules. Engine: lib/register/welcome-engine.ts.
 * - S420 welcome card: the first session, where (branch + map) or the online link, what to bring; the same text goes to
 *   WhatsApp (owner: «يتبعت على الواتس») and into a calendar file (.ics).
 * - S434 «was registering easy?»: 1–5; only 1–2 open a call task (owner: «3 مش مهم»).
 */
import { z } from 'zod'
import { cairoDateTimeToUtc } from '@/lib/dates/cairo'

export type Bi = { en: string; ar: string }
export type WelcomeCard = {
  bookingId: string
  childName: string
  course: Bi
  groupName: string
  online: boolean
  /** null = the group has no times yet («we will call you») */
  firstSession: { date: string; time: string } | null
  place: { name: string; address: string | null; mapUrl: string | null } | null
  onlineUrl: string | null
  bring: Bi
  confirmed: boolean
  /** C03 (11/12): a recorded course — no first session, place or «bring»; the lessons are in the account */
  recorded?: boolean
}

const pad = (n: number) => String(n).padStart(2, '0')
/** «HH:MM» → «6:30 pm» / «6:30 م». */
export function time12(t: string, lang: 'en' | 'ar'): string {
  const [h, m] = t.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return t
  const am = h < 12
  return `${h % 12 || 12}:${pad(m)} ${lang === 'ar' ? (am ? 'ص' : 'م') : am ? 'am' : 'pm'}`
}

/** The welcome text (WhatsApp + notification). `when` = the session day already written for the reader (e.g. «السبت 12/12»). */
export function welcomeMessage(c: WelcomeCard, lang: 'en' | 'ar', when: string | null, link: string): string {
  const ar = lang === 'ar'
  if (c.recorded) {
    return [
      ar ? `أهلاً بـ ${c.childName} في TechNova! 🎫` : `Welcome to TechNova, ${c.childName}! 🎫`,
      `${ar ? c.course.ar : c.course.en} — ${ar ? 'كورس مسجّل' : 'recorded course'}`,
      ar ? 'الدروس مفتوحة في حسابه: يتفرج في أي وقت وعلى راحته.' : 'The lessons are open in the account: watch any time.',
      link,
    ].join('\n')
  }
  const lines = [
    ar ? `أهلاً بـ ${c.childName} في TechNova! 🎫` : `Welcome to TechNova, ${c.childName}! 🎫`,
    `${ar ? c.course.ar : c.course.en} — ${c.groupName}`,
    c.firstSession && when
      ? (ar ? `أول حصة: ${when} الساعة ${time12(c.firstSession.time, 'ar')}` : `First session: ${when} at ${time12(c.firstSession.time, 'en')}`)
      : (ar ? 'ميعاد أول حصة: هنكلّمك ونأكده' : 'First session: we will call you to confirm it'),
  ]
  if (c.online) lines.push(ar ? 'أونلاين — لينك الحصة في حسابك' : 'Online — the class link is in your account')
  else if (c.place) {
    lines.push(`${ar ? 'المكان' : 'Place'}: ${c.place.name}${c.place.address ? ` — ${c.place.address}` : ''}`)
    if (c.place.mapUrl) lines.push(`${ar ? 'الخريطة' : 'Map'}: ${c.place.mapUrl}`)
  }
  lines.push(`${ar ? 'تجيب معاك' : 'Bring'}: ${ar ? c.bring.ar : c.bring.en}`)
  lines.push(link)
  return lines.join('\n')
}

const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const icsTime = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`
/** Lines of 75 octets at most (RFC 5545 folding; Arabic letters are 2 bytes, so cut by characters safely at 60). */
const fold = (line: string) => (line.length <= 60 ? line : line.match(/.{1,60}/gu)!.join('\r\n '))

/** A calendar file for the first session (Cairo time → UTC, so every phone shows the right hour). null = no time yet. */
export function welcomeIcs(c: WelcomeCard, opts: { minutes: number; now: Date; description: string }): string | null {
  if (!c.firstSession || c.recorded) return null
  const start = cairoDateTimeToUtc(c.firstSession.date, c.firstSession.time)
  const end = new Date(start.getTime() + opts.minutes * 60_000)
  const where = c.online ? 'Online' : c.place ? [c.place.name, c.place.address].filter(Boolean).join(' — ') : ''
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TechNova//Registration//AR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${c.bookingId}@technova`,
    `DTSTAMP:${icsTime(opts.now)}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(end)}`,
    fold(`SUMMARY:${icsText(`TechNova — ${c.childName} · ${c.course.ar}`)}`),
    ...(where ? [fold(`LOCATION:${icsText(where)}`)] : []),
    fold(`DESCRIPTION:${icsText(opts.description)}`),
    'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:TechNova', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR', '',
  ].join('\r\n')
}

// ── S434 «was registering easy?» ─────────────────────────────────────────────

export const feedbackSchema = z.object({
  /** the first booking of this registration: one answer per registration */
  bookingId: z.string().min(5).max(40),
  score: z.number().int().min(1).max(5),
  note: z.string().trim().max(500).nullish(),
})
export type FeedbackInput = z.infer<typeof feedbackSchema>

/** Owner 6/12: only 1–2 need a call («3 مش مهم»). */
export const feedbackNeedsCall = (score: number) => score <= 2

/** Average + spread for the team (null average when nobody answered). */
export function feedbackSummary(scores: number[]): { count: number; average: number | null; low: number; byScore: number[] } {
  const byScore = [1, 2, 3, 4, 5].map((s) => scores.filter((x) => x === s).length)
  const count = scores.length
  return { count, average: count ? Math.round((scores.reduce((a, b) => a + b, 0) / count) * 10) / 10 : null, low: byScore[0] + byScore[1], byScore }
}
