/** The one place for courses — reads for the page and makes a new course in one step. Server only. */

import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { campusWhere, groupWhere, loadPlaces, type Who } from '@/lib/places/server'
import { cleanModes, effectiveModes, type Mode } from '@/lib/delivery/modes'
import { sectionsSchema } from '@/lib/site/courses'
import { codeFromName, uniqueCode } from '@/lib/ids/auto-code'
import { missingOf, newLevels, priceRange, type HubLevel, type HubListing, type Missing } from './hub-rules'

export interface HubAccess { levels: boolean; curriculum: boolean; display: boolean; recorded: boolean; oneToOne: boolean; groups: boolean }

/** Who opens the page: the people who make courses, write the curriculum or edit the website. */
export function hubAccess(role: Role): HubAccess | null {
  const can = (r: Parameters<typeof checkPermission>[1], a: Parameters<typeof checkPermission>[2]) => checkPermission(role, r, a)
  if (!can('class_sections', 'create') && !can('website', 'update') && !can('curriculum', 'create')) return null
  return {
    levels: can('class_sections', 'read'), curriculum: can('curriculum', 'read'), display: can('website', 'read'),
    recorded: can('recorded_courses', 'read'), oneToOne: can('one_to_one', 'read'), groups: can('class_sections', 'read'),
  }
}

export interface HubCourse { id: string; name: string; code: string; description: string | null; modes: Mode[] }
export interface HubItem {
  kind: 'TRACK' | 'COURSE'; id: string; name: string; description: string | null; color: string | null
  minAge: number | null; maxAge: number | null; modes: Mode[]
  courses: HubCourse[]; levels: HubLevel[]; listing: HubListing | null
  groups: number; students: number; priceRange: ReturnType<typeof priceRange>; missing: Missing[]
}

const num = (v: unknown) => (v == null ? null : Number(v))

export async function hubItems(user: Who, access: HubAccess): Promise<HubItem[]> {
  const places = await loadPlaces(user)
  const [tracks, courses, levels, editions, listings, groups, media] = await Promise.all([
    prisma.track.findMany({ where: { isActive: true }, orderBy: { createdAt: 'asc' } }),
    prisma.academicSubject.findMany({ where: { isActive: true }, orderBy: [{ trackOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, code: true, description: true, trackId: true, allowedModes: true } }),
    prisma.level.findMany({ orderBy: { order: 'asc' } }),
    access.curriculum ? prisma.curriculumEdition.findMany({ where: { variantId: null, status: { in: ['DRAFT', 'IN_REVIEW', 'PUBLISHED'] } }, select: { id: true, levelId: true, number: true, status: true } }) : [],
    access.display ? prisma.courseListing.findMany() : [],
    access.groups ? prisma.classSection.findMany({ where: { AND: [{ status: 'ACTIVE', isActive: true, levelId: { not: null } }, groupWhere(places)] }, select: { id: true, levelId: true } }) : [],
    access.display ? prisma.courseMedia.groupBy({ by: ['refId', 'kind'], _count: { _all: true } }) : [],
  ])
  // the newest published curriculum of each level, with how many lessons it has
  const published = new Map<string, { id: string; number: number }>()
  for (const e of editions) if (e.status === 'PUBLISHED' && e.number > (published.get(e.levelId)?.number ?? 0)) published.set(e.levelId, e)
  const [lessons, enrolled] = await Promise.all([
    published.size ? prisma.curriculumSession.groupBy({ by: ['editionId'], where: { editionId: { in: [...published.values()].map((e) => e.id) } }, _count: { _all: true } }) : [],
    groups.length ? prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSectionId: { in: groups.map((g) => g.id) } }, select: { studentId: true, classSectionId: true } }) : [],
  ])
  const lessonCount = new Map((lessons as { editionId: string; _count: { _all: number } }[]).map((l) => [l.editionId, l._count._all] as const))
  const groupLevel = new Map((groups as { id: string; levelId: string | null }[]).map((g) => [g.id, g.levelId as string] as const))

  const build = (kind: 'TRACK' | 'COURSE', x: { id: string; name: string; description: string | null; color: string | null; minAge: number | null; maxAge: number | null; allowedModes: unknown }, own: typeof courses): HubItem => {
    const lv: HubLevel[] = own.flatMap((c) => levels.filter((l) => l.subjectId === c.id).map((l) => {
      const p = published.get(l.id)
      const eds = editions.filter((e) => e.levelId === l.id)
      return {
        id: l.id, subjectId: c.id, course: c.name, name: l.name, order: l.order, isActive: l.isActive, months: l.numberOfMonths, sessions: l.numberOfSessions,
        pricingType: l.pricingType, price: access.levels ? num(l.pricingType === 'MONTHLY' ? l.monthlyPrice : l.fullLevelPrice) : null,
        groups: groups.filter((g) => g.levelId === l.id).length,
        curriculum: { published: p?.number ?? null, lessons: p ? lessonCount.get(p.id) ?? 0 : 0, draft: eds.some((e) => e.status === 'DRAFT'), review: eds.some((e) => e.status === 'IN_REVIEW') },
      }
    }))
    const row = listings.find((l) => l.refType === kind && l.refId === x.id)
    const sections = row ? sectionsSchema.safeParse(row.sections ?? {}).data : undefined
    const has = (k: string) => media.some((m) => m.refId === x.id && m.kind === k)
    const listing: HubListing | null = row ? {
      show: row.show, slug: row.slug, hasImage: !!row.imageUrl || has('IMAGE'), hasVideo: !!row.introVideoUrl || has('VIDEO'), hasSummary: !!(row.summaryAr || row.summaryEn), outcomes: sections?.outcomes?.items?.length ?? 0,
    } : null
    const ids = new Set(lv.map((l) => l.id))
    const core = { kind, minAge: x.minAge, maxAge: x.maxAge, levels: lv, listing }
    const track = kind === 'TRACK' ? x.allowedModes : null
    return {
      ...core, id: x.id, name: x.name, description: x.description, color: x.color,
      modes: own.length === 1 ? effectiveModes({ course: own[0].allowedModes, track }).modes : effectiveModes({ track }).modes,
      courses: own.map((c) => ({ id: c.id, name: c.name, code: c.code, description: c.description, modes: cleanModes(c.allowedModes) ?? [] })),
      groups: lv.reduce((n, l) => n + l.groups, 0),
      students: new Set(enrolled.filter((e) => ids.has(groupLevel.get(e.classSectionId) ?? '')).map((e) => e.studentId)).size,
      priceRange: access.levels ? priceRange(lv) : null,
      missing: missingOf(core, { levels: access.levels, curriculum: access.curriculum, display: access.display }),
    }
  }
  const trackIds = new Set(tracks.map((t) => t.id))
  const order = (i: HubItem) => listings.find((l) => l.refType === i.kind && l.refId === i.id)?.sortOrder ?? 0
  return [
    ...tracks.map((t) => build('TRACK', t, courses.filter((c) => c.trackId === t.id))),
    ...courses.filter((c) => !c.trackId || !trackIds.has(c.trackId)).map((c) => build('COURSE', { ...c, color: null, minAge: null, maxAge: null }, [c])),
  ].sort((a, b) => (a.minAge ?? 99) - (b.minAge ?? 99) || order(a) - order(b))
}

export interface HubDetail {
  places: { id: string; name: string; kind: string; prices: Record<string, number | null> }[]
  groups: { id: string; name: string; level: string; place: string; students: number; max: number | null; slots: { dayOfWeek: number; time: string }[] }[]
  recorded: { levelId: string; oneTimePrice: number | null; subscriptionPrice: number | null; subscriptionDays: number | null; isActive: boolean }[]
  oneToOne: { levelId: string; price: number; plan: string; sessions: number }[]
}

/** The rest of one course: special prices of the viewer's places, its running groups, recorded and One-to-One prices. */
export async function hubDetail(user: Who, access: HubAccess, kind: 'TRACK' | 'COURSE', id: string): Promise<HubDetail | null> {
  const courses = await prisma.academicSubject.findMany({ where: kind === 'TRACK' ? { trackId: id } : { id }, select: { id: true, levels: { select: { id: true, name: true, pricingType: true } } } })
  if (!courses.length && !(kind === 'TRACK' && (await prisma.track.findUnique({ where: { id }, select: { id: true } })))) return null
  const levels = courses.flatMap((c) => c.levels)
  const ids = levels.map((l) => l.id)
  const places = await loadPlaces(user)
  const role = user.role as Role
  const branches = checkPermission(role, 'campuses', 'read')
  const partners = checkPermission(role, 'partners', 'read')
  const [campuses, prices, groups, recorded, oneToOne] = await Promise.all([
    access.levels ? prisma.campus.findMany({ where: { AND: [{ isActive: true }, campusWhere(places, 'id')] }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, kind: true, partner: { select: { name: true } } } }) : [],
    access.levels && ids.length ? prisma.placePrice.findMany({ where: { levelId: { in: ids } } }) : [],
    access.groups && ids.length ? prisma.classSection.findMany({
      where: { AND: [{ status: 'ACTIVE', isActive: true, kind: 'GROUP', levelId: { in: ids } }, groupWhere(places)] }, orderBy: { createdAt: 'desc' }, take: 100,
      select: { id: true, className: true, sectionName: true, levelId: true, maxStudents: true, scheduleSlots: true, campus: { select: { name: true } }, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } },
    }) : [],
    access.recorded && ids.length ? prisma.recordedCourse.findMany({ where: { levelId: { in: ids } } }) : [],
    access.oneToOne && ids.length ? prisma.oneToOnePrice.findMany({ where: { levelId: { in: ids }, isActive: true, scopeKey: 'ALL' } }) : [],
  ])
  const monthly = new Map(levels.map((l) => [l.id, l.pricingType === 'MONTHLY']))
  return {
    places: campuses.filter((c) => (c.kind === 'PARTNER' ? partners : branches)).map((c) => ({
      id: c.id, name: c.kind === 'PARTNER' && c.partner ? `${c.name} — ${c.partner.name}` : c.name, kind: c.kind, prices: Object.fromEntries(prices.filter((p) => p.campusId === c.id).map((p) => [p.levelId, num(monthly.get(p.levelId) ? p.monthlyPrice : p.fullLevelPrice)])),
    })),
    groups: groups.map((g) => ({
      id: g.id, name: [g.className, g.sectionName].filter(Boolean).join(' · '), level: levels.find((l) => l.id === g.levelId)?.name ?? '', place: g.campus?.name ?? '',
      students: g._count.enrollments, max: g.maxStudents, slots: Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as { dayOfWeek: number; time: string }[]).filter((s) => typeof s?.dayOfWeek === 'number' && typeof s?.time === 'string') : [],
    })),
    recorded: recorded.map((r) => ({ levelId: r.levelId, oneTimePrice: num(r.oneTimePrice), subscriptionPrice: num(r.subscriptionPrice), subscriptionDays: r.subscriptionDays, isActive: r.isActive })),
    oneToOne: oneToOne.map((o) => ({ levelId: o.levelId, price: Number(o.price), plan: o.plan, sessions: o.sessions })),
  }
}

export interface NewCourse { name: string; minAge?: number | null; maxAge?: number | null; description?: string | null; color?: string | null; levels: number; months: number; sessions: number; pricingType: 'MONTHLY' | 'FULL_LEVEL'; price: number }

/** A new course in one step: the track, its course and its levels — all or nothing. */
export async function createHubCourse(userId: string, v: NewCourse): Promise<{ id: string } | 'NAME_TAKEN'> {
  if (await prisma.track.findUnique({ where: { name: v.name }, select: { id: true } })) return 'NAME_TAKEN'
  const code = uniqueCode(codeFromName(v.name), (await prisma.academicSubject.findMany({ select: { code: true } })).map((c) => c.code))
  return prisma.$transaction(async (tx) => {
    const track = await tx.track.create({ data: { name: v.name, minAge: v.minAge ?? null, maxAge: v.maxAge ?? null, description: v.description || null, color: v.color || null } })
    const course = await tx.academicSubject.create({ data: { name: v.name, code, description: v.description || null, trackId: track.id, trackOrder: 1 } })
    for (const l of newLevels(v.levels)) await tx.level.create({ data: {
      subjectId: course.id, name: l.name, order: l.order, numberOfMonths: v.months, numberOfSessions: v.sessions, pricingType: v.pricingType,
      monthlyPrice: v.pricingType === 'MONTHLY' ? v.price : null, fullLevelPrice: v.pricingType === 'FULL_LEVEL' ? v.price : null,
    } })
    await tx.auditLog.create({ data: { userId, action: 'CREATE', entityType: 'Track', entityId: track.id, changes: { ...v } } })
    return { id: track.id }
  })
}
