/**
 * S2402 — the session album (server only). Rules: ./rules.ts. Design: docs/design-session-album.md.
 * Upload: the group's instructor + managers. Check: a manager of the place. A family sees only photos of its own child; the partner only
 * sessions at its places; both only while every child in the photo still has consent. The files are private: only signed links.
 */
import { createHash } from 'crypto'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { curriculumMediaUrl, generateAuthenticatedUploadSignature, getBaseUploadFolder, isCloudinaryConfigured } from '@/lib/cloudinary'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import { isRealDay } from '@/lib/validation/day'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { canSeeGroup, canSeeStudent, loadPlaces, type Who } from '@/lib/places/server'
import { groupWhere } from '@/lib/places/rules'
import { nameInside, savedNames } from '@/lib/incidents/rules'
import { viewerGroups, type PortalCtx } from '@/lib/partner-portal/server'
import { ALBUM_DEFAULTS, ALBUM_FORMATS, NO_CONSENT, PAPER, albumSettingsSchema, answersMissing, cleanConsent, combine, consentSchema, familySees, fileInFolder, marketingOk, partnerSees, photoActSchema, photoSchema, tagProblem, type AlbumSettings, type Consent } from './rules'

export class AlbumError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }
const no = (code: string, message: string, status = 400): never => { throw new AlbumError(code, message, status) }
const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
export const isManager = (role: string) => MANAGERS.includes(role)
const day = (s: string) => new Date(`${s}T00:00:00.000Z`)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const groupName = (g?: { className: string; sectionName: string } | null) => (g ? `${g.className} ${g.sectionName}`.trim() : '')

const KEY = 'albums.settings'
export const albumSettings = async (): Promise<AlbumSettings> => { const r = albumSettingsSchema.safeParse(await getSetting(KEY, ALBUM_DEFAULTS)); return r.success ? r.data : ALBUM_DEFAULTS }
export async function saveAlbumSettings(user: Who, patch: unknown) {
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') no('FORBIDDEN', 'The management sets this · الإدارة هي اللي بتحدد ده', 403)
  const next = albumSettingsSchema.parse({ ...(await albumSettings()), ...(patch as object) })
  await setSetting(KEY, next, user.id)
  return next
}

// ── consent ────────────────────────────────────────────────────────────────

/** Every answer of these children + who is linked to them now, joined by the rule «a no from anybody wins». */
async function answersOf(ids: string[]) {
  const all = [...new Set(ids)], user = { select: { userId: true } }
  const [rows, kids] = await Promise.all([prisma.studentPhotoConsent.findMany({ where: { studentId: { in: all } }, select: { studentId: true, who: true, album: true, marketing: true } }), prisma.student.findMany({ where: { id: { in: all } }, select: { id: true, guardians: user, parents: user } })])
  return new Map(kids.map((k) => { const mine = rows.filter((r) => r.studentId === k.id); return [k.id, { rows: mine, ...combine(mine, new Set([...k.guardians, ...k.parents].flatMap((g) => (g.userId ? [g.userId] : [])))) }] as const }))
}
async function consents(ids: string[]) {
  const all = [...(await answersOf(ids))]
  return { album: new Set(all.filter(([, a]) => a.album).map(([id]) => id)), marketing: new Set(all.filter(([, a]) => a.marketing).map(([id]) => id)), answered: new Set(all.filter(([, a]) => a.answered).map(([id]) => id)) }
}
/** What applies to the child, for our own people. */
export async function consentOf(studentId: string) {
  const a = (await answersOf([studentId])).get(studentId)
  return a ? { album: a.album, marketing: a.marketing, answered: a.answered, familyNo: a.familyNo } : { ...NO_CONSENT, answered: false, familyNo: NO_CONSENT }
}
/** The same for a parent: what applies + his own answer («mine»), never what the other one said. */
export async function consentForParent(studentId: string, userId: string) {
  const a = (await answersOf([studentId])).get(studentId), me = a?.rows.find((r) => r.who === userId)
  return { album: !!a?.album, marketing: !!a?.marketing, answered: !!a?.answered, mine: { album: !!me?.album, marketing: !!me?.marketing, answered: !!me } }
}
async function putConsent(studentId: string, c: Consent, who: string, byUserId: string) {
  const v = { ...cleanConsent(c), byUserId }, key = { studentId_who: { studentId, who } }
  const before = await prisma.studentPhotoConsent.findUnique({ where: key, select: { album: true, marketing: true } })
  await prisma.studentPhotoConsent.upsert({ where: key, create: { studentId, who, ...v }, update: v })
  await prisma.auditLog.create({ data: { userId: byUserId, action: before ? 'UPDATE' : 'CREATE', entityType: 'StudentPhotoConsent', entityId: studentId, changes: { before, after: { ...cleanConsent(c), from: who === PAPER ? PAPER : 'FAMILY' } } as never } }).catch(() => null)
}
/** One parent's own answer (the route already checked the parent, the child and the photos area). */
export async function familyConsent(userId: string, studentId: string, raw: unknown) {
  await putConsent(studentId, consentSchema.parse(raw) as Consent, userId, userId)
  return consentForParent(studentId, userId)
}
/** A signed paper, entered by the branch. A parent's «no» in the app is never turned into «yes» here. */
export async function paperConsent(user: Who, studentId: string, raw: unknown) {
  if (!checkPermission(user.role as never, 'students', 'update') || user.role === 'TEACHER' || !(await canSeeStudent(user, studentId))) no('FORBIDDEN', 'Not your student · مش طالب عندك', 403)
  const want = cleanConsent(consentSchema.parse(raw) as Consent), now = await consentOf(studentId)
  if ((want.album && now.familyNo.album) || (want.marketing && now.familyNo.marketing)) no('FAMILY_SAID_NO', 'A parent said no in the app: only that parent can change it · ولي أمر قال لأ من التطبيق: هو بس اللي يغيّرها', 409)
  await putConsent(studentId, want, PAPER, user.id)
  return consentOf(studentId)
}

// ── one session ────────────────────────────────────────────────────────────

async function childrenThere(groupId: string, date: string) {
  const rows = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: day(date), status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { classSectionId: groupId } }, select: { studentEnrollment: { select: { student: { select: { id: true, firstName: true, lastName: true, fullNameAr: true, fullNameEn: true } } } } } })
  const seen = new Map(rows.map((r) => [r.studentEnrollment.student.id, r.studentEnrollment.student]))
  return [...seen.values()].map((s) => ({ id: s.id, firstName: s.firstName, name: `${s.firstName} ${s.lastName}`.trim(), saved: savedNames(s) })).sort((a, b) => a.name.localeCompare(b.name))
}

const isVideo = (m: unknown) => (m as { resourceType?: string } | null)?.resourceType === 'video'
const url = (m: unknown) => {
  const x = m as { publicId?: string; format?: string; resourceType?: string } | null
  if (!x?.publicId || !isCloudinaryConfigured()) return null
  // formats a browser cannot open are delivered as jpg / mp4
  if (isVideo(m)) try { return curriculumMediaUrl(x.publicId, 'video', 'mp4') } catch { return null }
  try { return curriculumMediaUrl(x.publicId, 'image', x.format === 'heic' ? 'jpg' : x.format) } catch { return null }
}
const include = { children: { select: { studentId: true } } }
type Row = Prisma.SessionPhotoGetPayload<{ include: typeof include }>
const facts = (p: Row) => ({ status: p.status, noFaces: p.noFaces, studentIds: p.children.map((c) => c.studentId) })

async function dress(rows: Row[]) {
  const ids = [...new Set(rows.flatMap((r) => r.children.map((c) => c.studentId)))]
  const [ok, students, groups, names] = await Promise.all([
    consents(ids), prisma.student.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.classSection.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.classSectionId))] } }, select: { id: true, className: true, sectionName: true } }),
    import('@/lib/contacts/contact-log').then((m) => m.staffNames([...new Set(rows.map((r) => r.uploadedById))])),
  ])
  return rows.map((r) => {
    const f = facts(r)
    return {
      id: r.id, groupId: r.classSectionId, group: groupName(groups.find((g) => g.id === r.classSectionId)), date: ymd(r.sessionDate), url: url(r.media), video: isVideo(r.media), caption: r.caption, status: r.status, hiddenWhy: r.hiddenWhy, noFaces: r.noFaces, marketing: r.marketing && marketingOk(f, ok.album, ok.marketing), marketingOk: marketingOk(f, ok.album, ok.marketing),
      by: names.get(r.uploadedById) ?? '', at: r.createdAt,
      children: r.children.map((c) => { const s = students.find((x) => x.id === c.studentId); return { id: c.studentId, name: s ? `${s.firstName} ${s.lastName}`.trim() : '—', agreed: ok.album.has(c.studentId) } }),
    }
  })
}

async function mayUpload(user: Who, groupId: string) {
  if (!(await canManageGroupLessons(user, groupId))) no('FORBIDDEN', 'Not your group · مش جروبك', 403)
}
export async function sessionAlbum(user: Who, groupId: string, date: string) {
  if (!isRealDay(date)) no('DATE', 'Pick a day · اختار يوم')
  const canUpload = await canManageGroupLessons(user, groupId)
  if (!canUpload && !(await canSeeGroup(user, groupId))) no('FORBIDDEN', 'Not your group · مش جروبك', 403)
  const s = await albumSettings()
  const [kids, rows] = await Promise.all([childrenThere(groupId, date), prisma.sessionPhoto.findMany({ where: { classSectionId: groupId, sessionDate: day(date) }, include, orderBy: { createdAt: 'asc' } })])
  const ok = await consents(kids.map((k) => k.id))
  return { on: s.on, ready: isCloudinaryConfigured(), perSession: s.perSession, left: Math.max(0, s.perSession - rows.filter((r) => r.status !== 'HIDDEN').length), canUpload: canUpload && s.on, canCheck: isManager(user.role), children: kids.map((k) => ({ id: k.id, name: k.name, agreed: ok.album.has(k.id) })), photos: await dress(rows) }
}

const folderOf = (groupId: string, date: string) => `${getBaseUploadFolder()}/albums/${groupId}/${date}`
async function switchedOn() {
  const s = await albumSettings()
  if (!s.on) no('OFF', 'The album is switched off · الألبوم مقفول', 409)
  return s
}
async function roomLeft(groupId: string, date: string) {
  const s = await switchedOn()
  if (date > cairoToday()) no('FUTURE', 'This session has not happened yet · الحصة دي لسه ماحصلتش')
  if ((await prisma.sessionPhoto.count({ where: { classSectionId: groupId, sessionDate: day(date), status: { not: 'HIDDEN' } } })) >= s.perSession) no('FULL', `${s.perSession} photos at most in one session · ${s.perSession} صورة بالكتير في الحصة`, 409)
  return s
}
async function signFor(groupId: string, date: string) {
  if (!isRealDay(date)) no('DATE', 'Pick a day · اختار يوم')
  await roomLeft(groupId, date)
  if (!isCloudinaryConfigured()) no('NO_STORAGE', 'Photos storage is not connected yet · مكان حفظ الصور لسه ماتوصّلش', 503)
  return generateAuthenticatedUploadSignature(folderOf(groupId, date), ALBUM_FORMATS)
}
export async function signPhoto(user: Who, groupId: string, date: string) { await mayUpload(user, groupId); return signFor(groupId, date) }

export async function addPhoto(user: Who, groupId: string, raw: unknown) {
  await mayUpload(user, groupId)
  return savePhoto(user.id, groupId, photoSchema.parse(raw), isManager(user.role))
}
/** `trusted` = a manager of ours; anybody else's photo waits (a partner's always, whatever the setting says). */
async function savePhoto(userId: string, groupId: string, v: ReturnType<typeof photoSchema.parse>, trusted: boolean, partner = false) {
  const s = await roomLeft(groupId, v.date)
  if (!fileInFolder(v.media.publicId, folderOf(groupId, v.date))) no('FILE', 'The file is not in the right place · الملف مش في مكانه')
  if (await prisma.sessionPhoto.count({ where: { classSectionId: groupId, sessionDate: day(v.date), media: { path: '$.publicId', equals: v.media.publicId } } })) no('TWICE', 'This photo is already here · الصورة دي موجودة', 409)
  const kids = await childrenThere(groupId, v.date)
  const ids = [...new Set(v.studentIds)], bad = tagProblem(ids, new Set(kids.map((k) => k.id)), (await consents(ids)).album)
  if (bad?.why === 'NOT_THERE') no('NOT_THERE', 'A chosen child was not in this session · فيه طفل مختار ماكانش في الحصة دي')
  if (bad) { const n = kids.find((k) => k.id === bad.id)?.firstName ?? ''; no('NO_CONSENT', `«${n}»: the family did not agree to photos, use a photo without this child · أهل «${n}» ماوافقوش على التصوير: استخدم صورة من غير الطفل ده`, 409) }
  const named = v.caption ? nameInside(v.caption, kids.flatMap((k) => k.saved)) : null
  if (named) no('NAMES', `No child names in the caption: «${named}» · من غير أسماء أطفال في الكلام: «${named}»`)
  const direct = trusted || (!s.check && !partner)
  const p = await prisma.sessionPhoto.create({ data: { classSectionId: groupId, sessionDate: day(v.date), media: v.media as Prisma.InputJsonValue, caption: v.caption || null, noFaces: v.noFaces, uploadedById: userId, status: direct ? 'APPROVED' : 'PENDING', ...(direct && { decidedById: userId, decidedAt: new Date() }), children: { create: ids.map((studentId) => ({ studentId })) } } })
  if (direct) await tell(groupId, v.date, ids)
  return { id: p.id, status: p.status }
}

/** One message per child and session, whatever the number of photos; a school that talks to its own families gets none. */
async function tell(groupId: string, date: string, ids: string[]) {
  try {
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { familyMessages: true } })
    if (!ids.length || g?.familyMessages === false) return
    const { notifyFamilies } = await import('@/lib/notifications/events')
    for (const id of ids) {
      const ref = `${id}|${groupId}|${date}`
      if (await prisma.notification.count({ where: { type: 'SESSION_PHOTOS', relatedId: ref } })) continue
      await notifyFamilies([id], 'SESSION_PHOTOS', (st) => ({ title: `New photos of ${st.firstName}`, titleAr: `صور جديدة لـ ${st.firstName}`, message: 'Photos from the session are in the album.', messageAr: 'صور من الحصة نزلت في الألبوم.', relatedId: ref }))
    }
  } catch (e) { console.warn('[ALBUM_TELL]', e) }
}

async function photoFor(user: Who, id: string) {
  const p = await prisma.sessionPhoto.findUnique({ where: { id }, include })
  if (!p || !(await canSeeGroup(user, p.classSectionId))) return no('NOT_FOUND', 'Photo not found · الصورة مش موجودة', 404)
  return p
}
/** Approve / hide / pick for marketing: managers of the place. The one who uploaded may hide his own photo. Nothing is erased. */
export async function actPhoto(user: Who, id: string, raw: unknown) {
  const v = photoActSchema.parse(raw), p = await photoFor(user, id)
  if (!isManager(user.role) && !(v.action === 'HIDE' && p.uploadedById === user.id)) no('FORBIDDEN', 'A manager decides this · المدير هو اللي بيقرر ده', 403)
  const ids = p.children.map((c) => c.studentId), ok = await consents(ids)
  if (v.action === 'APPROVE') {
    if (p.status === 'APPROVED') return { id, status: p.status }
    const changed = () => no('CHANGED', `Somebody hid this photo${p.hiddenWhy ? `: ${p.hiddenWhy}` : ''}. Reload the page and look again · حد خفى الصورة دي${p.hiddenWhy ? `: ${p.hiddenWhy}` : ''}. حدّث الصفحة وبص تاني`, 409)
    if (v.seen && v.seen !== p.status) changed()
    // a hidden photo gave its place to another one: it needs a place again; nobody is told about an album that is switched off
    if (p.status === 'HIDDEN') await roomLeft(p.classSectionId, ymd(p.sessionDate))
    else await switchedOn()
    if (ids.some((x) => !ok.album.has(x))) no('NO_CONSENT', 'A family in this photo has not agreed (any more): hide it · فيه أهل في الصورة دي مش موافقين (أو سحبوا موافقتهم): اخفيها', 409)
    if (!(await prisma.sessionPhoto.updateMany({ where: { id, status: p.status }, data: { status: 'APPROVED', hiddenWhy: null, decidedById: user.id, decidedAt: new Date() } })).count) {
      // two at the same moment: the other one showed it, or hid it
      if ((await prisma.sessionPhoto.findUnique({ where: { id }, select: { status: true } }))?.status === 'APPROVED') return { id, status: 'APPROVED' }
      changed()
    }
    await tell(p.classSectionId, ymd(p.sessionDate), ids)
  } else if (v.action === 'HIDE') {
    // hidden already: the first reason stays
    await prisma.sessionPhoto.updateMany({ where: { id, status: { not: 'HIDDEN' } }, data: { status: 'HIDDEN', hiddenWhy: v.why, marketing: false, decidedById: user.id, decidedAt: new Date() } })
  } else {
    if (v.on && !marketingOk(facts(p), ok.album, ok.marketing)) no('NO_MARKETING', 'Not every family in it agreed to our page · مش كل الأهالي اللي فيها موافقين على صفحتنا', 409)
    await prisma.sessionPhoto.updateMany({ where: { id, ...(v.on && { status: 'APPROVED' }) }, data: { marketing: v.on } })
  }
  return { id, status: v.action === 'APPROVE' ? 'APPROVED' : v.action === 'HIDE' ? 'HIDDEN' : p.status }
}

// ── the check list + today ─────────────────────────────────────────────────

async function mineWhere(user: Who): Promise<Prisma.SessionPhotoWhereInput> {
  const p = await loadPlaces(user)
  if (p.all) return {}
  const g = await prisma.classSection.findMany({ where: groupWhere(p), select: { id: true } })
  return { classSectionId: { in: g.map((x) => x.id) } }
}
export async function photosToCheck(user: Who) {
  if (!isManager(user.role)) return 0
  return prisma.sessionPhoto.count({ where: { AND: [await mineWhere(user), { status: 'PENDING' }] } })
}
export async function checkList(user: Who, status: string) {
  if (!isManager(user.role)) no('FORBIDDEN', 'Managers only · للمديرين بس', 403)
  const mine = await mineWhere(user), st = ['PENDING', 'APPROVED', 'HIDDEN'].includes(status) ? status : null
  const where: Prisma.SessionPhotoWhereInput = { AND: [mine, status === 'MARKETING' ? { marketing: true, status: 'APPROVED' } : st ? { status: st } : {}] }
  const [rows, counts] = await Promise.all([prisma.sessionPhoto.findMany({ where, include, orderBy: { createdAt: st === 'PENDING' ? 'asc' : 'desc' }, take: 120 }), prisma.sessionPhoto.groupBy({ by: ['status'], where: mine, _count: true })])
  const n = (k: string) => counts.find((c) => c.status === k)?._count ?? 0
  return { ready: isCloudinaryConfigured(), rows: (await dress(rows)).filter((r) => status !== 'MARKETING' || r.marketing), totals: { pending: n('PENDING'), approved: n('APPROVED'), hidden: n('HIDDEN') }, settings: await albumSettings(), canSet: user.role !== 'BRANCH_MANAGER' }
}

// ── the family and the partner ─────────────────────────────────────────────

const cover = (r: Row, g?: { className: string; sectionName: string }) => ({ id: r.id, date: ymd(r.sessionDate), group: groupName(g), caption: r.caption, url: url(r.media), video: isVideo(r.media) })
async function finish(rows: Row[], sees: (r: Row, agreed: Set<string>) => boolean) {
  if (!(await albumSettings()).on) return []
  const ok = await consents(rows.flatMap((r) => r.children.map((c) => c.studentId)))
  const seen = rows.filter((r) => sees(r, ok.album))
  const groups = await prisma.classSection.findMany({ where: { id: { in: [...new Set(seen.map((r) => r.classSectionId))] } }, select: { id: true, className: true, sectionName: true } })
  return seen.map((r) => cover(r, groups.find((g) => g.id === r.classSectionId))).filter((r) => r.url)
}
export async function familyAlbum(studentId: string, userId: string) {
  const rows = await prisma.sessionPhoto.findMany({ where: { status: 'APPROVED', children: { some: { studentId } } }, include, orderBy: [{ sessionDate: 'desc' }, { createdAt: 'asc' }], take: 200 })
  return { consent: await consentForParent(studentId, userId), photos: await finish(rows, (r, ok) => familySees(facts(r), ok, studentId)) }
}
export async function partnerAlbum(ctx: PortalCtx) {
  if (ctx.demo) return []
  const only = await viewerGroups(ctx)
  const places = (await prisma.campus.findMany({ where: { partnerId: ctx.partnerId }, select: { id: true } })).map((p) => p.id).filter((id) => !ctx.places?.length || ctx.places.includes(id))
  const groups = (await prisma.classSection.findMany({ where: { campusId: { in: places } }, select: { id: true } })).map((g) => g.id).filter((id) => !only || only.includes(id))
  const rows = await prisma.sessionPhoto.findMany({ where: { status: 'APPROVED', classSectionId: { in: groups } }, include, orderBy: [{ sessionDate: 'desc' }, { createdAt: 'asc' }], take: 120 })
  return finish(rows, (r, ok) => partnerSees(facts(r), ok))
}

// ── S2493: a partner's own people (a class teacher: only the classes given to him) send photos; our manager always checks ──

/** The portal never shows our student ids: a key that means something only for this group. */
const keyOf = (groupId: string, studentId: string) => createHash('sha256').update(`${groupId}|${studentId}`).digest('hex').slice(0, 20)
async function portalGroupOf(ctx: PortalCtx, groupId: string) {
  if (ctx.demo || ctx.preview) no('LOOKING', 'You are only looking · إنت بتتفرج بس', 403)
  const only = await viewerGroups(ctx)
  const g = only && !only.includes(groupId) ? null : await prisma.classSection.findFirst({ where: { id: groupId, campus: { partnerId: ctx.partnerId } }, select: { id: true } })
  if (!g) no('NOT_FOUND', 'Class not found · الفصل مش موجود', 404)
}
export async function portalAlbum(ctx: PortalCtx, groupId: string, wanted: string | null) {
  await portalGroupOf(ctx, groupId)
  const days = await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { classSectionId: groupId }, attendanceDate: { lte: day(cairoToday()) } }, distinct: ['attendanceDate'], orderBy: { attendanceDate: 'desc' }, take: 6, select: { attendanceDate: true } })
  const dates = days.map((d) => ymd(d.attendanceDate)), date = wanted && dates.includes(wanted) ? wanted : dates[0] ?? null
  const s = await albumSettings()
  const kids = date ? await childrenThere(groupId, date) : []
  const [ok, rows] = await Promise.all([consents(kids.map((k) => k.id)), date ? prisma.sessionPhoto.findMany({ where: { classSectionId: groupId, sessionDate: day(date), status: { not: 'HIDDEN' } }, select: { status: true } }) : []])
  return { on: s.on, ready: isCloudinaryConfigured(), dates, date, perSession: s.perSession, left: Math.max(0, s.perSession - rows.length), shown: rows.filter((r) => r.status === 'APPROVED').length, waiting: rows.filter((r) => r.status === 'PENDING').length, children: kids.map((k) => ({ id: keyOf(groupId, k.id), name: k.name, agreed: ok.album.has(k.id) })) }
}
export async function portalSign(ctx: PortalCtx, groupId: string, date: string) { await portalGroupOf(ctx, groupId); return signFor(groupId, date) }
export async function portalAdd(ctx: PortalCtx, groupId: string, raw: unknown) {
  await portalGroupOf(ctx, groupId)
  const v = photoSchema.parse(raw), kids = await childrenThere(groupId, v.date)
  // an unknown key (also a real student id) is refused as «was not in this session»
  const r = await savePhoto(ctx.userId, groupId, { ...v, studentIds: v.studentIds.map((k) => kids.find((c) => keyOf(groupId, c.id) === k)?.id ?? `?${k}`) }, false, true)
  return { status: r.status }
}

// ── S2494: sessions with no photos + groups whose families have not answered ───────────────

export async function albumGaps(user: Who) {
  if (!isManager(user.role)) no('FORBIDDEN', 'Managers only · للمديرين بس', 403)
  const p = await loadPlaces(user), today = cairoToday(), from = new Date(day(today).getTime() - 14 * 86_400_000)
  const groups = await prisma.classSection.findMany({ where: { AND: [groupWhere(p), { status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' } }] }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true } }, enrollments: { where: { status: 'ACTIVE' }, select: { studentId: true } } } })
  const ids = groups.map((g) => g.id)
  const [answers, held, photos] = await Promise.all([
    consents(groups.flatMap((g) => g.enrollments.map((e) => e.studentId))),
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: { gte: from, lte: day(today) }, status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { classSectionId: { in: ids } } }, select: { attendanceDate: true, studentEnrollment: { select: { classSectionId: true, studentId: true } } } }),
    prisma.sessionPhoto.findMany({ where: { classSectionId: { in: ids }, sessionDate: { gte: from }, status: { not: 'HIDDEN' } }, select: { classSectionId: true, sessionDate: true } }),
  ])
  const yes = answers.album, has = new Set(photos.map((x) => `${x.classSectionId}|${ymd(x.sessionDate)}`))
  const name = (id: string) => { const g = groups.find((x) => x.id === id)!; return { groupId: id, group: groupName(g), place: g.campus?.name ?? '' } }
  // only a session where at least one child may be photographed
  const could = new Set(held.filter((h) => yes.has(h.studentEnrollment.studentId)).map((h) => `${h.studentEnrollment.classSectionId}|${ymd(h.attendanceDate)}`))
  return {
    sessions: [...could].filter((k) => !has.has(k)).map((k) => ({ ...name(k.split('|')[0]), date: k.split('|')[1] })).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 100),
    answers: groups.map((g) => ({ ...name(g.id), ...answersMissing(g.enrollments.map((e) => e.studentId), answers.answered) })).filter((g) => g.missing > 0).sort((a, b) => b.missing - a.missing).slice(0, 100),
  }
}
