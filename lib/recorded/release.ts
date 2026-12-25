/**
 * S904–S910 (owner 12/12): growing a recorded course while people are subscribed. Pure (tests/recorded-release.test.ts).
 * - S905: a lesson may wait for a release moment (`CurriculumSession.releaseAt`): locked for students until then.
 * - S910: before «move every subscriber to the newest version», a summary of what moves and what changes.
 * - S906: «what's new» for a moved group (added lessons), shown to the student for NEWS_DAYS days.
 */

import { isRealDay } from '@/lib/validation/day'
import { AR_NOUN, arCount } from '../i18n/plural'

export const NEWS_DAYS = 14
const DAY = 86_400_000

export interface ReleaseLock { en: string; ar: string }

/** Cairo wall time «YYYY-MM-DD» + «HH:MM» → the UTC moment (the offset is read from Intl, so Egypt's summer time is right). */
export function cairoMoment(day: string, time: string): Date | null {
  if (!isRealDay(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null
  const guess = new Date(`${day}T${time}:00Z`)
  if (Number.isNaN(guess.getTime())) return null
  // the offset of Cairo at that moment (2 or 3 hours), read from Intl so summer time is right
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(guess)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const asCairo = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
  return new Date(guess.getTime() - (asCairo - guess.getTime()))
}

/** The Cairo day and time of a moment, for the date / time inputs. */
export function cairoParts(at: Date): { day: string; time: string } {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(at)
  const g = (t: string) => f.find((p) => p.type === t)?.value ?? ''
  return { day: `${g('year')}-${g('month')}-${g('day')}`, time: `${g('hour')}:${g('minute')}` }
}

export function isReleased(releaseAt: Date | string | null | undefined, now: Date): boolean {
  if (!releaseAt) return true
  return new Date(releaseAt).getTime() <= now.getTime()
}

/** «Comes out on Tuesday 16/12 at 18:00» — the lock text a student sees. */
export function releaseLock(releaseAt: Date | string | null | undefined, now: Date): ReleaseLock | null {
  if (isReleased(releaseAt, now)) return null
  const d = new Date(releaseAt!)
  const en = d.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
  // no hidden right-to-left marks: they split «15/12» and the screen shows it as «12/15»
  const day = d.toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'Africa/Cairo' }).replace(/\u200f/g, '')
  const time = d.toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })
  return { en: `Comes out on ${en}.`, ar: `الدرس ده هينزل يوم ${day} الساعة ${time}.` }
}

export interface SessionLite { number: number; titleEn: string; titleAr: string }

/** What a move from one version to another adds and takes away (by lesson number, the same key the move uses). */
export function editionDiff(oldSessions: SessionLite[], newSessions: SessionLite[]) {
  const oldNo = new Set(oldSessions.map((s) => s.number))
  const newNo = new Set(newSessions.map((s) => s.number))
  return {
    added: newSessions.filter((s) => !oldNo.has(s.number)),
    removed: oldSessions.filter((s) => !newNo.has(s.number)),
  }
}

export interface EditionNews { at: string; from: number; to: number; added: SessionLite[] }

/** The «what's new» card is shown for NEWS_DAYS days after the move, and only when something was added. */
export function activeNews(v: unknown, now: Date): EditionNews | null {
  if (!v || typeof v !== 'object') return null
  const n = v as Partial<EditionNews>
  if (typeof n.at !== 'string' || !Array.isArray(n.added) || !n.added.length) return null
  const at = Date.parse(n.at)
  if (Number.isNaN(at) || now.getTime() - at > NEWS_DAYS * DAY || at > now.getTime() + DAY) return null
  return { at: n.at, from: Number(n.from) || 0, to: Number(n.to) || 0, added: n.added.slice(0, 20).map((s) => ({ number: Number(s.number), titleEn: String(s.titleEn ?? ''), titleAr: String(s.titleAr ?? '') })) }
}

/** The S910 sentence for the confirm box. */
export function moveSummaryText(p: { groups: number; students: number; ticksMoved: number; added: number; removed: number; removedWithProgress: number }): { en: string; ar: string } {
  const en = `${p.students} student(s) move to the newest version; ${p.ticksMoved} finished part(s) move with them; ${p.added} new lesson(s)` +
    (p.removed ? `; ${p.removed} lesson(s) are not in the new version${p.removedWithProgress ? ` (${p.removedWithProgress} finished part(s) there stay in the record)` : ''}` : '') + '.'
  const ar = `${arCount(p.students, AR_NOUN.student)} هيتنقلوا للنسخة الأحدث، و${arCount(p.ticksMoved, AR_NOUN.part)} خلّصوه هيتنقل معاهم، و${arCount(p.added, AR_NOUN.lesson)} جديد` +
    (p.removed ? `، و${arCount(p.removed, AR_NOUN.lesson)} مش موجود في النسخة الجديدة${p.removedWithProgress ? ` (${arCount(p.removedWithProgress, AR_NOUN.part)} خلّصوه فيه هيفضل في السجل)` : ''}` : '') + '.'
  return { en, ar }
}
