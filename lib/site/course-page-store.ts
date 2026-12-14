/** The course page — draft, publish, older versions, photos and videos. Server only. Rules: lib/site/course-page.ts. */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { staffNames } from '@/lib/contacts/contact-log'
import { SLUG_RE } from './campaigns'
import { sectionsSchema, slugFrom, type SectionKey } from './courses'
import { getCoursesSettings } from './courses-store'
import { changedParts, MAX_MEDIA, mediaBlocked, pageSchema, readControl, type CoursePage } from './course-page'
import type { z } from 'zod'
import type { mediaPatchSchema, mediaSchema } from './course-page'

export interface Ref { kind: 'TRACK' | 'COURSE'; id: string }
export class CoursePageError extends Error { constructor(message: string, public status = 400) { super(message) } }

const json = (v: unknown) => v as Prisma.InputJsonValue
const key = (r: Ref) => ({ refType_refId: { refType: r.kind, refId: r.id } })

async function nameOf(r: Ref): Promise<string | null> {
  const row = r.kind === 'TRACK' ? await prisma.track.findUnique({ where: { id: r.id }, select: { name: true } }) : await prisma.academicSubject.findUnique({ where: { id: r.id }, select: { name: true } })
  return row?.name ?? null
}

type Row = { titleAr: string | null; titleEn: string | null; summaryAr: string | null; summaryEn: string | null; sections: unknown; control: unknown }
const pageOf = (l: Row | null): CoursePage => ({
  titleAr: l?.titleAr ?? null, titleEn: l?.titleEn ?? null, summaryAr: l?.summaryAr ?? null, summaryEn: l?.summaryEn ?? null,
  sections: sectionsSchema.safeParse(l?.sections ?? {}).data ?? {}, control: readControl(l?.control),
})

/** The listing of a course; made hidden the first time something is written for it. */
async function ensureListing(r: Ref, userId: string) {
  const have = await prisma.courseListing.findUnique({ where: key(r) })
  if (have) return have
  const name = await nameOf(r)
  if (!name) throw new CoursePageError('Course not found · الكورس مش موجود', 404)
  const base = slugFrom(name)
  const taken = new Set((await prisma.courseListing.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((x) => x.slug))
  let slug = base
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`
  return prisma.courseListing.create({ data: { refType: r.kind, refId: r.id, slug, show: false, updatedById: userId } })
}

export async function getCoursePage(r: Ref) {
  const name = await nameOf(r)
  if (!name) return null
  const [l, settings, media] = await Promise.all([
    prisma.courseListing.findUnique({ where: key(r) }), getCoursesSettings(),
    prisma.courseMedia.findMany({ where: { refType: r.kind, refId: r.id }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }),
  ])
  const versions = l ? await prisma.courseListingVersion.findMany({ where: { listingId: l.id }, orderBy: { createdAt: 'desc' }, take: 10 }) : []
  const people = await staffNames(versions.map((v) => v.savedById))
  const live = pageOf(l)
  return {
    name, slug: l?.slug ?? slugFrom(name), show: l?.show ?? false, oldImageUrl: media.length ? null : l?.imageUrl ?? null, oldVideoUrl: media.length ? null : l?.introVideoUrl ?? null,
    live, draft: l?.draft ? pageSchema.safeParse(l.draft).data ?? null : null, sectionDefaults: settings.sections as Record<SectionKey, boolean>,
    media: media.map((m) => ({ ...m, blocked: mediaBlocked(m) })),
    versions: versions.map((v) => {
      const page = pageSchema.safeParse(v.snapshot).data
      return { id: v.id, at: v.createdAt, by: people.get(v.savedById) ?? '', parts: page ? changedParts(page, live) : [] }
    }),
  }
}
export type CoursePageData = NonNullable<Awaited<ReturnType<typeof getCoursePage>>>

export async function saveDraft(r: Ref, userId: string, page: CoursePage) {
  const l = await ensureListing(r, userId)
  // the same as what is published = no draft left
  const same = changedParts(page, pageOf(l)).length === 0
  await prisma.courseListing.update({ where: { id: l.id }, data: { draft: same ? (Prisma.DbNull) : json(page), updatedById: userId } })
}

export async function discardDraft(r: Ref) {
  await prisma.courseListing.updateMany({ where: { refType: r.kind, refId: r.id }, data: { draft: Prisma.DbNull } })
}

/** Puts the draft (or what is there) in front of the families; the page before it is kept as an older version. */
export async function publishPage(r: Ref, userId: string, newSlug?: string) {
  const l = await ensureListing(r, userId)
  const before = pageOf(l)
  const page = l.draft ? pageSchema.safeParse(l.draft).data ?? before : before
  if (!page.summaryAr && !page.summaryEn) throw new CoursePageError('Write the short description first · اكتب الوصف القصير الأول')
  const slug = newSlug?.trim().toLowerCase() || l.slug
  if (slug !== l.slug) {
    if (!SLUG_RE.test(slug)) throw new CoursePageError('The link name: small English letters, numbers and - only · اسم اللينك: حروف إنجليزي صغيرة وأرقام و - بس')
    if (await prisma.courseListing.findUnique({ where: { slug }, select: { id: true } })) throw new CoursePageError('This link name is used by another course · اسم اللينك ده مستخدم في كورس تاني')
  }
  const changed = changedParts(before, page).length > 0
  await prisma.$transaction([
    ...(changed && (l.show || before.summaryAr || before.summaryEn) ? [prisma.courseListingVersion.create({ data: { listingId: l.id, snapshot: json(before), savedById: userId } })] : []),
    prisma.courseListing.update({ where: { id: l.id }, data: {
      slug, show: true, titleAr: page.titleAr || null, titleEn: page.titleEn || null, summaryAr: page.summaryAr || null, summaryEn: page.summaryEn || null,
      sections: json(page.sections), control: json(page.control), draft: Prisma.DbNull, updatedById: userId,
    } }),
  ])
}

export async function hidePage(r: Ref, userId: string) {
  await prisma.courseListing.updateMany({ where: { refType: r.kind, refId: r.id }, data: { show: false, updatedById: userId } })
}

/** An older version comes back as a DRAFT: the person looks at it, then publishes. */
export async function restoreVersion(r: Ref, userId: string, versionId: string) {
  const l = await prisma.courseListing.findUnique({ where: key(r), select: { id: true } })
  const v = l && (await prisma.courseListingVersion.findFirst({ where: { id: versionId, listingId: l.id } }))
  const page = v ? pageSchema.safeParse(v.snapshot).data : null
  if (!page) throw new CoursePageError('This version was not found · النسخة دي مش موجودة', 404)
  await saveDraft(r, userId, page)
}

// ── photos and videos (they apply at once; each one says where it shows) ──

export async function addMedia(r: Ref, userId: string, v: z.infer<typeof mediaSchema>) {
  await ensureListing(r, userId)
  const rows = await prisma.courseMedia.findMany({ where: { refType: r.kind, refId: r.id }, select: { sortOrder: true, isCover: true, kind: true } })
  if (rows.length >= MAX_MEDIA) throw new CoursePageError(`At most ${MAX_MEDIA} photos and videos for a course · أقصى حاجة ${arCount(MAX_MEDIA, AR_NOUN.photo)} وفيديو للكورس`)
  const { consent, ...data } = v
  return prisma.courseMedia.create({ data: {
    ...(data as Required<typeof data>), refType: r.kind, refId: r.id, sortOrder: Math.max(-1, ...rows.map((x) => x.sortOrder)) + 1, createdById: userId,
    isCover: v.kind === 'IMAGE' && !rows.some((x) => x.isCover), ...(v.childFace && consent && { consentAt: new Date(), consentById: userId }),
  } })
}

const own = async (r: Ref, id: string) => {
  const m = await prisma.courseMedia.findFirst({ where: { id, refType: r.kind, refId: r.id } })
  if (!m) throw new CoursePageError('Not found · مش موجودة', 404)
  return m
}

export async function patchMedia(r: Ref, userId: string, id: string, v: z.infer<typeof mediaPatchSchema>) {
  const m = await own(r, id)
  const { consent, isCover, ...data } = v
  if (isCover && m.kind !== 'IMAGE') throw new CoursePageError('The cover is a photo · الغلاف لازم يكون صورة')
  await prisma.$transaction([
    ...(isCover ? [prisma.courseMedia.updateMany({ where: { refType: r.kind, refId: r.id }, data: { isCover: false } })] : []),
    prisma.courseMedia.update({ where: { id }, data: {
      ...data, ...(isCover && { isCover: true }),
      ...(consent === true && !m.consentAt && { consentAt: new Date(), consentById: userId }), ...(consent === false && { consentAt: null, consentById: null }),
    } }),
  ])
}

export async function deleteMedia(r: Ref, id: string) {
  const m = await own(r, id)
  await prisma.courseMedia.delete({ where: { id } })
  if (m.isCover) {
    const next = await prisma.courseMedia.findFirst({ where: { refType: r.kind, refId: r.id, kind: 'IMAGE' }, orderBy: { sortOrder: 'asc' } })
    if (next) await prisma.courseMedia.update({ where: { id: next.id }, data: { isCover: true } })
  }
}

/** The whole order at once; ids of another course are ignored. */
export async function orderMedia(r: Ref, ids: string[]) {
  await prisma.$transaction(ids.map((id, i) => prisma.courseMedia.updateMany({ where: { id, refType: r.kind, refId: r.id }, data: { sortOrder: i } })))
}
