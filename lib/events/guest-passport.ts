/**
 * S1331 the guest passport (owner 18/12, docs/design-guest-passport.md) — making the passports of an event and everything the
 * FAMILY does with the secret link /gp/<token>: the stamp, the certificate, the instructor's sentence, the photos, the gift (a
 * piece of a recorded session or the gift course), the two tests, the discount, «bring a friend», «book a trial», «call me».
 * The staff side (list, sending, turning into a student, the report) is ./guest-staff.ts. Pure rules: ./guest-rules.ts.
 *
 * Security: the link is a secret token (only its hash is kept; it is rebuilt from the id, so staff can send it again). The page
 * never shows a mobile, a price, a group or the whole family name, and the child's photos only with the family's consent.
 */
import { createHash, createHmac, randomInt, randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { signingSecret } from '@/lib/security/secret'
import { curriculumMediaUrl } from '@/lib/cloudinary'
import { EventsError } from './engine'
import { ageFits, ageOn, code as makeCode, sortDays, startsAt } from './rules'
import {
  DONE_PCT, believedPct, cleanGuestSettings, giftFor, guestSettingsSchema, nextDrop, pickGift, rewardNow, settingsOf, shortName, type GiftLevel,
} from './guest-rules'

const KEY = 'events.guest'
export const guestSettings = async () => cleanGuestSettings(await getSetting<unknown>(KEY, {}))
export async function saveGuestSettings(input: unknown, userId: string) {
  const v = guestSettingsSchema.parse(input)
  await setSetting(KEY, v, userId)
  return v
}

type Row = NonNullable<Awaited<ReturnType<typeof prisma.guestPassport.findUnique>>>
const DAY = 86_400_000
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const tokenOf = (id: string, ver: number) => createHmac('sha256', signingSecret()).update(`guest-passport:${id}:${ver}`).digest('base64url').slice(0, 32)
const notFound = () => new EventsError('NOT_FOUND', 'This page was not found or its time ended · الصفحة دي مش موجودة أو وقتها خلص', 404)
export const siteOrigin = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')

/** The link of a passport. After a change of the sign-in secret the rebuilt token is different: its hash is stored again. */
export async function passportLink(p: { id: string; tokenVer: number; tokenHash: string }, origin = siteOrigin()) {
  const token = tokenOf(p.id, p.tokenVer)
  if (sha(token) !== p.tokenHash) await prisma.guestPassport.update({ where: { id: p.id }, data: { tokenHash: sha(token) } })
  return `${origin}/gp/${token}`
}

export async function byToken(token: string): Promise<Row> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) throw notFound()
  const p = await prisma.guestPassport.findUnique({ where: { tokenHash: sha(token) } })
  if (!p || p.expiresAt <= new Date()) throw notFound()
  return p
}

// ── the sessions that can be a gift ─────────────────────────────────────────

type VideoData = { protected?: { videoId?: string; durationSec?: number }; media?: { publicId?: string; resourceType?: string; format?: string }; url?: string; interactive?: unknown }

/** Every level with the sessions of its newest published version that have a video a family may see. */
export async function giftLevels(): Promise<GiftLevel[]> {
  const levels = await prisma.level.findMany({ where: { isActive: true, subject: { isActive: true } }, select: { id: true, order: true, subjectId: true, subject: { select: { trackId: true, track: { select: { minAge: true, maxAge: true } } } } } })
  const editions = await prisma.curriculumEdition.findMany({ where: { status: 'PUBLISHED', variantId: null, levelId: { in: levels.map((l) => l.id) } }, orderBy: { number: 'desc' }, select: { id: true, levelId: true } })
  const newest = new Map<string, string>()
  for (const e of editions) if (!newest.has(e.levelId)) newest.set(e.levelId, e.id)
  const sessions = await prisma.curriculumSession.findMany({ where: { editionId: { in: [...newest.values()] } }, select: { id: true, editionId: true, number: true } })
  const blocks = await prisma.curriculumBlock.findMany({ where: { sessionId: { in: sessions.map((s) => s.id) }, type: 'VIDEO', audience: { not: 'INSTRUCTOR' } }, orderBy: { order: 'asc' }, select: { id: true, sessionId: true, data: true } })
  const videoIds = blocks.map((b) => (b.data as VideoData)?.protected?.videoId).filter(Boolean) as string[]
  const ready = new Set((videoIds.length ? await prisma.protectedVideo.findMany({ where: { id: { in: videoIds }, status: 'READY' }, select: { id: true } }) : []).map((v) => v.id))
  const bySession = new Map<string, string>()
  for (const b of blocks) {
    const d = (b.data ?? {}) as VideoData
    const ok = d.protected?.videoId ? ready.has(d.protected.videoId) : !!(d.media?.publicId || d.url)
    if (ok && !bySession.has(b.sessionId)) bySession.set(b.sessionId, b.id)
  }
  return levels.map((l) => ({
    id: l.id, order: l.order, subjectId: l.subjectId, trackId: l.subject.trackId, minAge: l.subject.track?.minAge ?? null, maxAge: l.subject.track?.maxAge ?? null,
    sessions: sessions.filter((s) => s.editionId === newest.get(l.id) && bySession.has(s.id)).map((s) => ({ number: s.number, blockId: bySession.get(s.id)! })),
  }))
}

// ── making the passports ────────────────────────────────────────────────────

/** A guest = never in a group here (a recorded gift course does not count). A paid event makes a student record, so «no student» is not the test. */
async function learnedHere(studentIds: string[]): Promise<Set<string>> {
  if (!studentIds.length) return new Set()
  const rows = await prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, classSection: { kind: { not: 'RECORDED' } } }, select: { studentId: true }, distinct: ['studentId'] })
  return new Set(rows.map((r) => r.studentId))
}

/**
 * The passports of the children who came (once per child per event). `ready` = the event is closed: before that a passport exists
 * only for the printed card, and its page says «after the event». Safe to run again.
 */
export async function makePassports(eventId: string, o: { ready?: boolean } = {}) {
  const e = await prisma.event.findUnique({ where: { id: eventId }, include: { days: true } })
  if (!e) return { made: 0, noVideo: 0 }
  const s = settingsOf(await guestSettings(), e.guest)
  if (!s.on) return { made: 0, noVideo: 0 }
  const came = await prisma.eventAttendee.findMany({
    where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' }, checkins: { some: {} } },
    select: { id: true, name: true, birthDate: true, studentId: true, memberId: true, bookingId: true, booking: { select: { guardianId: true } } },
  })
  const have = new Map((await prisma.guestPassport.findMany({ where: { attendeeId: { in: came.map((c) => c.id) } } })).map((p) => [p.attendeeId, p]))
  const ours = await learnedHere(came.map((c) => c.studentId).filter(Boolean) as string[])
  const levels = s.gift === 'PART' && o.ready ? await giftLevels() : []
  const day = sortDays(e.days)[0]
  let made = 0, noVideo = 0
  for (const c of came) {
    let p = have.get(c.id) ?? null
    const kind = c.studentId && ours.has(c.studentId) ? 'THANKS' as const : 'GUEST' as const
    if (!p) {
      const id = randomUUID().replace(/-/g, '').slice(0, 30)
      p = await prisma.guestPassport.create({
        data: {
          id, eventId, attendeeId: c.id, bookingId: c.bookingId, kind, guardianId: c.booking.guardianId, memberId: c.memberId, studentId: c.studentId, childName: c.name, birthDate: c.birthDate, campusId: e.campusId,
          tokenHash: sha(tokenOf(id, 1)), expiresAt: new Date(Date.now() + s.linkDays * DAY), inviteCode: makeCode(8, () => randomInt(0, 2 ** 30) / 2 ** 30),
        },
      }).catch(() => prisma.guestPassport.findUnique({ where: { attendeeId: c.id } })) // made at the same moment
      made++
    }
    if (!p || !o.ready || p.readyAt) continue
    const age = c.birthDate && day ? ageOn(c.birthDate, day.date) : null
    const pick = kind === 'GUEST' && s.gift === 'PART' ? pickGift(levels, { age, subjectId: e.subjectId }) : null
    const g = giftFor({ kind, wanted: s.gift, hadGift: kind === 'GUEST' && (await hadGift(p)), hasVideo: !!pick })
    if (g.why === 'NO_VIDEO') noVideo++
    const reward = kind === 'GUEST' && s.reward && g.gift !== 'NONE'
    await prisma.guestPassport.update({
      where: { id: p.id },
      data: {
        kind, studentId: c.studentId ?? p.studentId, readyAt: new Date(), expiresAt: new Date(Date.now() + s.linkDays * DAY), gift: g.gift, giftWhy: g.why, giftBlockId: g.gift === 'PART' ? pick!.blockId : null,
        rewardPct: reward ? s.rewardPct : null, rewardDays: reward ? s.rewardDays : null, rewardStep: reward ? s.weeklyStep : null,
      },
    })
  }
  if (noVideo) await noVideoAlert(e, noVideo)
  return { made, noVideo }
}

/** The gift is once per child: an older passport of the same child that had one. */
async function hadGift(p: Row) {
  const same = [...(p.studentId ? [{ studentId: p.studentId }] : []), ...(p.memberId ? [{ memberId: p.memberId }] : []), ...(p.guardianId ? [{ guardianId: p.guardianId, childName: p.childName }] : [])]
  return same.length > 0 && (await prisma.guestPassport.count({ where: { id: { not: p.id }, gift: { not: 'NONE' }, OR: same } })) > 0
}

async function noVideoAlert(e: { id: string; titleEn: string; titleAr: string; campusId: string | null }, n: number) {
  try {
    const { notifyUsers, usersWithPermission } = await import('@/lib/notifications/events')
    await notifyUsers(await usersWithPermission('events', 'update', e.campusId), 'EVENT_UPDATE', {
      title: 'No gift video for event guests', titleAr: 'مفيش فيديو هدية لضيوف الفعالية', relatedId: e.id,
      message: `«${e.titleEn}»: ${n} guests got the passport without a gift, because no published lesson of their age has a video. Publish one.`,
      messageAr: `«${e.titleAr}»: ${n} ضيوف خدوا الباسبور من غير هدية، لأن مفيش حصة منشورة لسنهم فيها فيديو. انشر واحدة.`,
    })
  } catch (err) { console.warn('[GUEST_NO_VIDEO]', err) }
}

// ── the child behind a passport ─────────────────────────────────────────────

export async function personOf(p: { guardianId: string | null; memberId: string | null; studentId: string | null }) {
  if (!p.guardianId) return null
  const { familyOf } = await import('@/lib/accounts/engine')
  const fam = await familyOf(p.guardianId)
  return fam.find((x) => (p.studentId && x.studentId === p.studentId) || (p.memberId && x.memberId === p.memberId)) ?? null
}

/** The tests page takes a try FOR the child of a passport (/t/<slug>?gp=<token>) without a sign-in. */
export async function testPersonOf(token: string) {
  const p = await byToken(token)
  const person = await personOf(p)
  return p.readyAt && person && p.guardianId ? { guardianId: p.guardianId, person: person.key } : null
}

async function testsOf(p: Row, age: number | null) {
  const person = await personOf(p)
  if (!person || !p.guardianId) return { trackTest: null, levelTest: null, track: null, level: null }
  const [{ familyPaths }, { trackTests, levelTestOf }] = await Promise.all([import('@/lib/tests/path'), import('@/lib/accounts/journey')])
  const path = (await familyPaths(p.guardianId, [person])).get(person.key) ?? null
  return {
    person: person.key, track: path?.track ?? null, level: path?.level ?? null,
    trackTest: (await trackTests([age]))[0], levelTest: await levelTestOf(path?.track?.courseSlug ?? null, age),
  }
}

/** The course behind a course page slug. */
async function courseOfSlug(slug: string | null | undefined) {
  const l = slug ? await prisma.courseListing.findUnique({ where: { slug }, select: { refType: true, refId: true } }) : null
  return l ? (l.refType === 'TRACK' ? { trackId: l.refId, subjectId: null } : { trackId: null, subjectId: l.refId }) : { trackId: null, subjectId: null }
}

/** After a test the gift moves to the session of the result — while it is not finished, and only to a different session. */
async function followTests(p: Row, t: Awaited<ReturnType<typeof testsOf>>, age: number | null): Promise<Row> {
  if (p.gift !== 'PART' || p.giftDoneAt || !(t.track || t.level)) return p
  const c = await courseOfSlug(t.track?.courseSlug)
  const pick = pickGift(await giftLevels(), { age, levelId: t.level?.levelId ?? null, trackId: c.trackId, subjectId: c.subjectId })
  if (!pick || pick.blockId === p.giftBlockId) return p
  return prisma.guestPassport.update({ where: { id: p.id }, data: { giftBlockId: pick.blockId, giftPct: 0, giftPlays: 0, giftStartAt: null, giftAnswers: Prisma.DbNull } })
}

// ── the page ────────────────────────────────────────────────────────────────

const mediaLink = (m: unknown) => {
  const x = m as { publicId?: string; resourceType?: 'image' | 'video'; format?: string } | null
  if (!x?.publicId || !x.resourceType) return null
  try { return { url: curriculumMediaUrl(x.publicId, x.resourceType, x.format), type: x.resourceType } } catch { return null }
}
/** The family agreed: the small box at booking, or photos are part of the event's terms. */
export const photosAllowed = (e: { photoRule: string }, b: { photoConsent: boolean | null; termsAt: Date | null }) => b.photoConsent === true || (e.photoRule === 'TERMS' && !!b.termsAt)

async function giftBlock(id: string | null) {
  if (!id) return null
  const b = await prisma.curriculumBlock.findUnique({ where: { id }, select: { id: true, sessionId: true, titleEn: true, titleAr: true, data: true } })
  if (!b) return null
  const s = await prisma.curriculumSession.findUnique({ where: { id: b.sessionId }, select: { titleEn: true, titleAr: true, editionId: true } })
  const ed = s ? await prisma.curriculumEdition.findUnique({ where: { id: s.editionId }, select: { levelId: true } }) : null
  const l = ed ? await prisma.level.findUnique({ where: { id: ed.levelId }, select: { id: true, name: true, subject: { select: { id: true, name: true, trackId: true } } } }) : null
  return { ...b, data: (b.data ?? {}) as VideoData, session: s, level: l }
}

/** Two questions at most, multiple choice / true-false, without their answers. */
async function giftQuestions(data: VideoData, seed: string) {
  const { parseInteractive, stripInteractive } = await import('@/lib/videos/interactive')
  const iv = parseInteractive(data.interactive)
  if (!iv) return []
  return stripInteractive(iv, seed).items.filter((i) => i.kind === 'QUESTION' && ['MCQ', 'TF'].includes((i as { qtype?: string }).qtype ?? '')).slice(0, 2)
    .map((i) => { const q = i as unknown as { id: string; textEn: string; textAr: string; qtype: string; options: { id: string; textEn: string; textAr: string }[] }; return { id: q.id, textEn: q.textEn, textAr: q.textAr, qtype: q.qtype, options: q.options } })
}

/** The next open event a friend of this age may book (the same branch first). */
async function nextEvent(p: Row, age: number | null) {
  const rows = await prisma.event.findMany({ where: { status: 'PUBLISHED', inviteOnly: false, host: { is: null }, audience: 'ANYONE', formId: { not: null }, days: { some: { date: { gte: cairoToday() } } } }, include: { days: true }, take: 100 })
  const open = rows.map((e) => ({ e, first: sortDays(e.days)[0] })).filter((x) => x.first && startsAt(x.first) > new Date() && ageFits(x.e, age ?? x.e.ageFrom))
  open.sort((a, b) => Number(b.e.campusId === p.campusId) - Number(a.e.campusId === p.campusId) || a.first.date.localeCompare(b.first.date))
  const x = open[0]
  return x ? { slug: x.e.slug, title: { en: x.e.titleEn, ar: x.e.titleAr }, date: x.first.date, start: x.first.start } : null
}

/** A few words of the track for the map: the first station lit by the event, the others under fog. */
async function mapOf(trackId: string | null, subjectId: string | null) {
  const subject = subjectId ? await prisma.academicSubject.findUnique({ where: { id: subjectId }, select: { trackId: true } }) : null
  const tid = trackId ?? subject?.trackId ?? null
  const levels = await prisma.level.findMany({ where: { isActive: true, subject: { isActive: true, ...(tid ? { trackId: tid } : subjectId ? { id: subjectId } : { id: '-' }) } }, orderBy: [{ subject: { trackOrder: 'asc' } }, { order: 'asc' }], take: 5, select: { id: true, name: true, subject: { select: { name: true } } } }).catch(() => [])
  const track = tid ? await prisma.track.findUnique({ where: { id: tid }, select: { name: true, color: true } }) : null
  return { track: track?.name ?? null, color: track?.color ?? null, levels: levels.map((l) => ({ id: l.id, name: l.name, course: l.subject.name })) }
}

export async function passportPage(token: string, o: { count: boolean }) {
  let p = await byToken(token)
  const [e, att] = await Promise.all([
    prisma.event.findUnique({ where: { id: p.eventId }, include: { days: true } }),
    prisma.eventAttendee.findUnique({ where: { id: p.attendeeId }, include: { booking: { select: { id: true, guardianId: true, photoConsent: true, termsAt: true, rating: true, status: true } } } }),
  ])
  if (!e || !att || att.booking.status !== 'CONFIRMED') throw notFound()
  const days = sortDays(e.days)
  const guardian = p.guardianId ? await prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { lastName: true } }) : null
  const name = shortName(p.childName, guardian?.lastName)
  const event = { title: { en: e.titleEn, ar: e.titleAr }, date: days[0]?.date ?? '', days: days.length, kind: e.kind }
  if (!p.readyAt) return { state: 'SOON' as const, name, event }

  const now = new Date()
  const s = settingsOf(await guestSettings(), e.guest)
  const age = p.birthDate ? ageOn(p.birthDate, cairoToday()) : null
  if (o.count) {
    const first = !p.openedAt
    p = await prisma.guestPassport.update({ where: { id: p.id }, data: { views: { increment: 1 }, lastOpenAt: now, expiresAt: new Date(now.getTime() + s.linkDays * DAY), ...(first ? { openedAt: now } : {}) } })
    if (first) await crm(p, 'VISIT', `🎫 ${e.titleAr}`)
  }
  const guest = p.kind === 'GUEST'
  const tests = guest ? await testsOf(p, age) : null
  if (tests) p = await followTests(p, tests, age)

  const block = p.gift === 'PART' ? await giftBlock(p.giftBlockId) : null
  const course = await courseOfSlug(tests?.track?.courseSlug)
  const reg = guest ? tests?.level?.courseSlug ?? tests?.track?.courseSlug ?? (await slugFor(block?.level?.subject ?? null, e.subjectId)) : null
  const registered = await isRegistered(p)
  // the code failed when the gift was finished: make it now (one minute later, so it never runs beside the first try)
  if (guest && o.count && p.giftDoneAt && p.rewardPct && !p.rewardCode && !registered && now.getTime() - p.giftDoneAt.getTime() > 60_000) {
    const claim = await prisma.guestPassport.updateMany({ where: { id: p.id, rewardCode: null, views: p.views }, data: { views: { increment: 1 } } }) // two pages at once make one code
    if (claim.count) { const r = await makeReward(p); if (r.code) p = { ...p, rewardCode: r.code, rewardCodePct: r.pct, rewardEnds: r.ends } }
  }
  const stampCode = await prisma.passportStamp.findUnique({ where: { code: 'EVENT_ATTENDED' }, select: { color: true, icon: true, shape: true } })
  const skills = s.skillIds.length ? await prisma.courseSkill.findMany({ where: { id: { in: s.skillIds } }, orderBy: { order: 'asc' }, select: { nameEn: true, nameAr: true } }) : []
  const pieces = (Array.isArray(e.plan) ? (e.plan as { kind?: string; title?: { en?: string; ar?: string } }[]) : []).filter((x) => ['STATION', 'CHALLENGE', 'SHOW', 'ACTIVITY'].includes(x.kind ?? '')).map((x) => ({ nameEn: x.title?.en || x.title?.ar || '', nameAr: x.title?.ar || x.title?.en || '' })).filter((x) => x.nameAr)
  const teacher = att.noteById ? await prisma.teacher.findFirst({ where: { userId: att.noteById }, select: { firstName: true } }) : null
  const giftCourse = p.gift === 'COURSE' && !registered ? await giftCourseFor(p, age) : null
  const { inventorTitle, mapLook } = await import('@/lib/profile/journey')

  return {
    state: 'READY' as const, kind: p.kind as 'GUEST' | 'THANKS', name, firstName: p.childName.split(/\s+/)[0], age, event, registered,
    stamp: e.stamp ? { color: stampCode?.color ?? '#4f46e5', icon: stampCode?.icon || '🎪', shape: stampCode?.shape ?? 'ROUND' } : null,
    certificate: e.certificate, title: inventorTitle(0), look: mapLook(age, 13),
    note: att.note ? { text: att.note, by: teacher?.firstName ?? null } : null, noteVideo: mediaLink(att.noteVideo)?.url ?? null,
    photos: photosAllowed(e, att.booking) ? ((att.photos as unknown[] | null) ?? []).map(mediaLink).filter(Boolean) : [],
    project: att.projectUrl, tried: [...skills, ...pieces].slice(0, 8),
    map: await mapOf(course.trackId ?? block?.level?.subject.trackId ?? null, course.subjectId ?? e.subjectId),
    gift: p.gift === 'PART' && block
      ? {
          kind: 'PART' as const, title: { en: block.titleEn || block.session?.titleEn || '', ar: block.titleAr || block.session?.titleAr || '' }, level: block.level ? `${block.level.subject.name} — ${block.level.name}` : '',
          pct: p.giftPct, done: !!p.giftDoneAt, playsLeft: Math.max(0, s.maxPlays - p.giftPlays), protectedVideo: !!block.data.protected?.videoId,
          questions: await giftQuestions(block.data, p.id), answers: (p.giftAnswers ?? {}) as Record<string, boolean>,
        }
      : giftCourse ? { kind: 'COURSE' as const, done: !!p.giftDoneAt, ...giftCourse } : null,
    reward: guest && p.rewardPct && !registered
      ? { pct: p.rewardCode ? p.rewardCodePct : rewardNow(p.rewardPct, p.rewardStep, p.readyAt, now), days: p.rewardDays, code: p.rewardCode, ends: p.rewardEnds, next: p.rewardCode ? null : nextDrop(p.rewardPct, p.rewardStep, p.readyAt, now) }
      : null,
    tests: tests && !registered ? { track: tests.track && { en: tests.track.titleEn, ar: tests.track.titleAr, emoji: tests.track.emoji }, level: tests.level && { en: tests.level.titleEn, ar: tests.level.titleAr, emoji: tests.level.emoji }, trackTest: tests.trackTest, levelTest: tests.levelTest, person: tests.person ?? null } : null,
    register: reg, asked: { trial: !!p.trialAt, call: !!p.callAt },
    friend: { next: await nextEvent(p, age), code: p.inviteCode, came: p.friends },
    rate: { open: att.booking.rating == null && !!e.closedAt && now.getTime() - e.closedAt.getTime() < 30 * DAY, rating: att.booking.rating },
  }
}
export type PassportPage = Awaited<ReturnType<typeof passportPage>>

async function slugFor(subject: { id: string; trackId: string | null } | null, eventSubjectId: string | null) {
  const id = subject?.id ?? eventSubjectId
  if (!id) return null
  const trackId = subject?.trackId ?? (await prisma.academicSubject.findUnique({ where: { id }, select: { trackId: true } }))?.trackId ?? null
  const rows = await prisma.courseListing.findMany({ where: { show: true, OR: [{ refType: 'COURSE', refId: id }, ...(trackId ? [{ refType: 'TRACK', refId: trackId }] : [])] }, select: { slug: true, refType: true } })
  return (rows.find((r) => r.refType === 'COURSE') ?? rows[0])?.slug ?? null
}

/** The child learns in a group now (or did after the event). */
export async function isRegistered(p: { memberId: string | null; studentId: string | null; convertedId: string | null; kind?: string }) {
  const sid = p.convertedId ?? p.studentId ?? (p.memberId ? (await prisma.familyMember.findUnique({ where: { id: p.memberId }, select: { studentId: true } }))?.studentId : null)
  return sid ? (await learnedHere([sid])).has(sid) : false
}

// ── the gift: a piece of a recorded session ─────────────────────────────────

const viewer = (p: { id: string }) => `gp:${p.id}`
const ready = (p: Row) => { if (!p.readyAt) throw notFound(); return p }

/** Press play: counts a start, one device at a time, the child's name on the picture. */
export async function playGift(token: string, v: { device: string; ip: string | null; userAgent: string | null }) {
  const p = ready(await byToken(token))
  const block = p.gift === 'PART' ? await giftBlock(p.giftBlockId) : null
  if (!block) throw new EventsError('NO_GIFT', 'There is no gift video here · مفيش فيديو هدية هنا', 404)
  const max = settingsOf(await guestSettings(), null).maxPlays
  // the count is taken in one step, so two taps never pass the limit
  const got = await prisma.guestPassport.updateMany({ where: { id: p.id, giftPlays: { lt: max } }, data: { giftPlays: { increment: 1 } } })
  if (!got.count) throw new EventsError('PLAYS', 'The gift was opened as many times as allowed. Register to go on learning · الهدية اتفتحت أكبر عدد مسموح. سجّل علشان تكمّل', 409)
  const first = await prisma.guestPassport.updateMany({ where: { id: p.id, giftStartAt: null }, data: { giftStartAt: new Date() } })
  if (first.count) await crm(p, 'GIFT_START', '🎁')
  const guardian = p.guardianId ? await prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { lastName: true } }) : null
  const name = `${shortName(p.childName, guardian?.lastName)} · TechNova`
  const d = block.data
  if (d.protected?.videoId) {
    const { openViewing } = await import('@/lib/videos/engine')
    const out = await openViewing(d.protected.videoId, block.id, { userId: viewer(p), studentId: null, groupId: null, device: v.device, ip: v.ip, userAgent: v.userAgent }, { deviceLimit: 1 })
    return { kind: 'PROTECTED' as const, token: out.token, manifest: `/api/public/guest-passport/${token}/m?v=${out.token}`, name }
  }
  if (d.media?.publicId) { const m = mediaLink({ ...d.media, resourceType: 'video' }); if (m) return { kind: 'FILE' as const, url: m.url, name } }
  const { videoEmbedUrl } = await import('@/lib/curriculum/blocks')
  const embed = d.url ? videoEmbedUrl(d.url) : null
  if (!embed) throw new EventsError('NO_GIFT', 'This video cannot be opened now · الفيديو ده مش بيفتح دلوقتي', 404)
  return { kind: 'EMBED' as const, url: embed, name }
}

export async function giftManifest(token: string, view: string) {
  const p = await byToken(token)
  return (await import('@/lib/videos/engine')).manifestFor(view, viewer(p), `/api/public/guest-passport/${token}/k?v=${view}`)
}
export async function giftKey(token: string, view: string) {
  const p = await byToken(token)
  return (await import('@/lib/videos/engine')).keyFor(view, viewer(p), async (s) => s.blockId === p.giftBlockId)
}
export async function giftAlive(token: string, view: string, end: boolean) {
  const p = await byToken(token)
  const v = await import('@/lib/videos/engine')
  if (end) await v.endViewing(view, viewer(p)); else await v.heartbeat(view, viewer(p))
}

/** The page says how much was watched; the server believes only what the time allows. 90% = the gift is finished. */
export async function giftProgress(token: string, claimed: number) {
  const p = ready(await byToken(token))
  if (p.gift !== 'PART' || !p.giftStartAt) return { pct: p.giftPct, done: !!p.giftDoneAt }
  const block = await giftBlock(p.giftBlockId)
  const videoId = block?.data.protected?.videoId
  const durationSec = videoId ? (await prisma.protectedVideo.findUnique({ where: { id: videoId }, select: { durationSec: true } }))?.durationSec ?? null : null
  const pct = believedPct({ claimed, before: p.giftPct, startedAt: p.giftStartAt, now: new Date(), durationSec: durationSec ? Number(durationSec) : null })
  if (pct > p.giftPct) await prisma.guestPassport.updateMany({ where: { id: p.id, giftPct: { lt: pct } }, data: { giftPct: pct } })
  if (pct >= DONE_PCT && !p.giftDoneAt) await finishGift(p.id)
  const now = await prisma.guestPassport.findUnique({ where: { id: p.id }, select: { giftDoneAt: true, rewardCode: true } })
  return { pct: Math.max(pct, p.giftPct), done: !!now?.giftDoneAt, code: now?.rewardCode ?? null }
}

/** One answer per question; graded here (the page never gets the right answer before). */
export async function giftAnswer(token: string, itemId: string, answer: string | boolean) {
  const p = ready(await byToken(token))
  const block = p.gift === 'PART' ? await giftBlock(p.giftBlockId) : null
  const { gradeItem, parseInteractive } = await import('@/lib/videos/interactive')
  const item = parseInteractive(block?.data.interactive)?.items.find((i) => i.id === itemId && i.kind === 'QUESTION' && ['MCQ', 'TF'].includes(i.qtype))
  if (!item) throw new EventsError('NOT_FOUND', 'Question not found · السؤال مش موجود', 404)
  const g = gradeItem(item, answer, undefined, p.id)
  const before = (p.giftAnswers ?? {}) as Record<string, boolean>
  if (!(itemId in before)) await prisma.guestPassport.update({ where: { id: p.id }, data: { giftAnswers: { ...before, [itemId]: !!g.correct } } })
  return { correct: !!g.correct, right: g.rightText, explain: { en: item.explainEn, ar: item.explainAr } }
}

/** The discount code of a finished gift: the percent of the moment it was finished. A failure is tried again when the page opens. */
async function makeReward(p: Row) {
  const id = p.id
  const pct = rewardNow(p.rewardPct, p.rewardStep, p.readyAt, p.giftDoneAt ?? new Date())
  let code: string | null = null, ends: string | null = null
  if (pct) {
    try {
      const { rewardFor } = await import('@/lib/recorded/gift')
      const r = rewardFor(pct, p.rewardDays, cairoToday())!
      const actor = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
      const { createBatch } = await import('@/lib/site/codes-store')
      const made = await createBatch(actor!.id, { batch: 'EVENT', count: 1, kind: 'PERCENT', value: pct, duration: 'FIRST_CYCLE', scope: 'ANY', scopeIds: [], maxUses: 1, expiresAt: r.expiresAt, note: `Event passport ${p.childName}`, unlocks: false } as never)
      code = made.codes[0] ?? null; ends = code ? r.expiresAt : null
      await prisma.guestPassport.update({ where: { id }, data: { rewardCode: code, rewardCodePct: code ? pct : null, rewardEnds: ends } })
    } catch (err) { console.error('[GUEST_REWARD]', err) }
  }
  return { code, ends, pct }
}

/** The gift is finished (once): the discount code, the family's file, the message and the team hears at once. */
export async function finishGift(id: string) {
  const claimed = await prisma.guestPassport.updateMany({ where: { id, giftDoneAt: null }, data: { giftDoneAt: new Date() } })
  if (!claimed.count) return
  const p = (await prisma.guestPassport.findUnique({ where: { id } }))!
  const { code, ends, pct } = await makeReward(p)
  await crm(p, 'GIFT_DONE', `🏁 ${code ?? ''}`)
  const staff = await import('./guest-staff')
  await staff.tellTeam(p, 'GIFT_DONE')
  await staff.sendTo({ ...p, rewardCode: code, rewardCodePct: pct, rewardEnds: ends }, 'GUEST_GIFT_DONE').catch((err) => console.warn('[GUEST_DONE_MSG]', err))
}

// ── the gift course (kind COURSE) ───────────────────────────────────────────

async function giftCourseFor(p: Row, age: number | null) {
  const { publicGifts } = await import('@/lib/recorded/gift-engine')
  const g = (await publicGifts()).find((x) => x.seatsLeft !== 0 && (x.minAge == null || (age != null && age >= x.minAge)) && (x.maxAge == null || (age != null && age <= x.maxAge)))
  const mine = p.guardianId ? await prisma.giftClaim.findFirst({ where: { guardianId: p.guardianId, source: 'EVENT', childName: p.childName }, select: { levelId: true, status: true } }) : null
  return g ? { levelId: g.levelId, title: { en: g.title, ar: g.title }, lessons: g.lessons, asked: !!mine } : mine ? { levelId: mine.levelId, title: { en: '', ar: '' }, lessons: null, asked: true } : null
}

/** «Open the gift course»: kept for the child, and the branch sends the family its account link (never shown here: whoever holds this page is not proved to be the parent). */
export async function askGiftCourse(token: string) {
  const p = ready(await byToken(token))
  if (p.gift !== 'COURSE' || !p.guardianId) throw new EventsError('NO_GIFT', 'There is no gift course here · مفيش كورس هدية هنا', 404)
  const g = await giftCourseFor(p, p.birthDate ? ageOn(p.birthDate, cairoToday()) : null)
  if (!g) throw new EventsError('NO_GIFT', 'The gift course is full or closed now · الكورس الهدية كامل أو مقفول دلوقتي', 409)
  if (g.asked) return { ok: true }
  const { withNamedLock } = await import('@/lib/db/named-lock')
  await withNamedLock(`gift:${g.levelId}`, async () => {
    if (await prisma.giftClaim.findFirst({ where: { guardianId: p.guardianId!, levelId: g.levelId, childName: p.childName }, select: { id: true } })) return
    await prisma.giftClaim.create({ data: { levelId: g.levelId, guardianId: p.guardianId!, memberId: p.memberId, childName: p.childName.slice(0, 80), source: 'EVENT', status: 'REQUESTED' } })
  }, () => { throw new EventsError('BUSY', 'Try again in a moment · جرّب كمان شوية', 409) })
  const cid = await crm(p, 'GIFT_START', `🎁 ${g.title.ar}`)
  await prisma.guestPassport.updateMany({ where: { id: p.id, giftStartAt: null }, data: { giftStartAt: new Date() } })
  await task(cid, `Send the family account link so ${p.childName} opens the gift course · ابعت لينك حساب العيلة علشان ${p.childName} يفتح الكورس الهدية`)
  return { ok: true }
}

/** Called by the gift course's reward step: an event gift follows the EVENT's discount, not the course's. false = not an event gift. */
export async function finishCourseGift(c: { guardianId: string; childName: string | null }): Promise<{ code: string | null; percent: number | null; ends: string | null } | false> {
  const p = await prisma.guestPassport.findFirst({ where: { guardianId: c.guardianId, gift: 'COURSE', ...(c.childName ? { childName: c.childName } : {}) }, orderBy: { createdAt: 'desc' } })
  if (!p) return false
  await finishGift(p.id)
  const x = await prisma.guestPassport.findUnique({ where: { id: p.id }, select: { rewardCode: true, rewardCodePct: true, rewardEnds: true } })
  return { code: x?.rewardCode ?? null, percent: x?.rewardCodePct ?? null, ends: x?.rewardEnds ?? null }
}

// ── asking for a trial / a call, and the rating ─────────────────────────────

/** The team gets a call task with the nearest group that has a seat (the page itself never shows groups or prices). */
export async function askTeam(token: string, what: 'TRIAL' | 'CALL') {
  const p = ready(await byToken(token))
  const field = what === 'TRIAL' ? 'trialAt' : 'callAt'
  const got = await prisma.guestPassport.updateMany({ where: { id: p.id, [field]: null }, data: { [field]: new Date() } })
  if (!got.count) return { ok: true }
  const group = p.guardianId ? await nearestGroup(p) : null
  const ar = what === 'TRIAL' ? 'عايز حصة تجربة' : 'طالب حد يكلّمه عن التسجيل', en = what === 'TRIAL' ? 'wants a trial session' : 'asks for a call about registering'
  const cid = await crm(p, 'REPLY', `${p.childName}: ${ar}${group ? ` — ${group}` : ''}`)
  await task(cid, `${p.childName} ${en}${group ? ` (${group})` : ''} · ${p.childName} ${ar}${group ? ` (${group})` : ''}`)
  await (await import('./guest-staff')).tellTeam({ ...p, [field]: new Date() }, what)
  return { ok: true }
}

async function nearestGroup(p: Row): Promise<string | null> {
  try {
    const person = await personOf(p)
    if (!person) return null
    const { suggest } = await import('@/lib/register/engine')
    const t = await testsOf(p, person.age)
    const r = await suggest({ guardianId: p.guardianId, person: person.key, campusId: p.campusId, slug: t.level?.courseSlug ?? t.track?.courseSlug ?? null, showAll: true })
    const g = r.all.find((x) => x.mode === 'BRANCH' && !x.waiting && (!p.campusId || x.campusId === p.campusId)) ?? r.all.find((x) => !x.waiting)
    return g ? [g.title?.ar, g.groupName, g.campusName].filter(Boolean).join(' — ').slice(0, 90) : null
  } catch (err) { console.warn('[GUEST_GROUP]', err); return null }
}

export async function ratePassport(token: string, input: unknown) {
  const p = ready(await byToken(token))
  const g = p.guardianId ? await prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { id: true, userId: true } }) : null
  if (!g) throw notFound()
  return (await import('./engine')).rateBooking({ userId: g.userId, guardianId: g.id }, p.bookingId, input)
}

// ── bring a friend ──────────────────────────────────────────────────────────

/** The name shown to a friend on the next event's page («يوسف م. عازمك»). */
export async function inviterName(codeText: string | null | undefined): Promise<string | null> {
  if (!codeText || !/^[A-Z2-9]{8}$/.test(codeText)) return null
  const p = await prisma.guestPassport.findUnique({ where: { inviteCode: codeText }, select: { childName: true, guardianId: true } })
  if (!p) return null
  const g = p.guardianId ? await prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { lastName: true } }) : null
  return shortName(p.childName, g?.lastName)
}

/** A booking that came by a child's link: he is an ambassador (the stamp at once when he is a student). Never for his own family. */
export async function friendBooked(channel: string | null | undefined, guardianId: string, eventId: string) {
  const m = /^GP:([A-Z2-9]{8})$/.exec(channel ?? '')
  if (!m) return
  const p = await prisma.guestPassport.findUnique({ where: { inviteCode: m[1] } })
  if (!p || p.guardianId === guardianId) return
  const before = await prisma.eventBooking.count({ where: { channel, guardianId, status: { not: 'CANCELLED' } } })
  if (before > 1) return // the same friend books again: counted once
  await prisma.guestPassport.update({ where: { id: p.id }, data: { friends: { increment: 1 } } })
  const sid = p.convertedId ?? p.studentId
  if (sid) await ambassadorStamp(sid, eventId)
}

export async function ambassadorStamp(studentId: string, eventId: string) {
  try {
    const st = await import('@/lib/passport/engine')
    await st.ensureBuiltinStamps()
    const stamp = await prisma.passportStamp.findUnique({ where: { code: 'AMBASSADOR' }, select: { id: true, active: true } })
    if (!stamp?.active) return
    await st.ensurePassport(studentId)
    if (await prisma.studentStamp.count({ where: { stampId: stamp.id, studentId } })) return
    await prisma.studentStamp.create({ data: { stampId: stamp.id, studentId, refKey: '', label: 'جاب صاحبه لفعالية', source: 'EVENT', note: `EVENT:${eventId}` } })
  } catch (err) { console.warn('[GUEST_AMBASSADOR]', err) }
}

// ── small helpers ───────────────────────────────────────────────────────────

export async function crm(p: Pick<Row, 'id' | 'guardianId' | 'childName' | 'campusId' | 'kind'>, kind: 'VISIT' | 'GIFT_START' | 'GIFT_DONE' | 'REPLY' | 'WHATSAPP' | 'CALL', note: string, byUserId?: string | null) {
  if (!p.guardianId || (p.kind !== 'GUEST' && kind !== 'REPLY')) return null
  try {
    const g = await prisma.guardian.findUnique({ where: { id: p.guardianId }, select: { phoneNumber: true, firstName: true, lastName: true } })
    if (!g) return null
    const { touchContact } = await import('@/lib/crm/engine')
    const id = await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId: p.guardianId, campusId: p.campusId, source: null, byUserId: byUserId ?? null, event: { kind, refType: 'GUEST_PASSPORT', refId: p.id, note: note.slice(0, 500) } })
    if (id) {
      const c = await prisma.crmContact.findUnique({ where: { id }, select: { tags: true } })
      const tags = Array.isArray(c?.tags) ? (c!.tags as string[]) : []
      if (!tags.includes('EVENT_GUEST')) await prisma.crmContact.update({ where: { id }, data: { tags: [...tags, 'EVENT_GUEST'] } })
    }
    return id
  } catch (err) { console.warn('[GUEST_CRM]', err); return null }
}

async function task(contactId: string | null, title: string) {
  if (!contactId) return
  try {
    const t = title.slice(0, 200)
    if (await prisma.crmTask.findFirst({ where: { contactId, title: t, doneAt: null }, select: { id: true } })) return
    const ownerId = (await prisma.crmContact.findUnique({ where: { id: contactId }, select: { ownerId: true } }))?.ownerId ?? null
    await prisma.crmTask.create({ data: { contactId, assignedToId: ownerId, title: t, dueAt: new Date() } })
  } catch (err) { console.warn('[GUEST_TASK]', err) }
}
