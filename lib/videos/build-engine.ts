/**
 * Item 7 (owner 30/11 «ابنيها على الكيت وصوّرها والمدرب يوافق»): the «build it» stop of an interactive video.
 *  - the student sends a photo (made small in the browser, kept on our server) → the question is «sent», the video goes on
 *  - the group's instructor (or a manager of its place — anyone who manages the group's lessons) approves it → the
 *    question's points count (VideoAnswer + the video's total in H5PResult), or asks for a new photo with a note
 *  - the photo is seen only by the student, the family and the group's staff
 * Server-only. Rules: interactive.ts (qtype BUILD).
 */
import { prisma } from '@/lib/prisma'
import { canManageGroupLessons } from '@/lib/lms/engine'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { canSeeGroup, loadPlaces } from '@/lib/places/server'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { notifyFamilies, notifyUsers } from '@/lib/notifications/events'
import { answerItem, refreshVideoResult } from './interactive-engine'
import { parseInteractive } from './interactive'

export const BUILD_MAX_BYTES = 600 * 1024

/** Owner 3/12: who approves a build photo — the group's instructor, and when he is away the branch manager or the admin;
 *  a setting changes it (the secretary can be added). The Super Admin always can. */
export const BUILD_APPROVER_ROLES = ['TEACHER', 'BRANCH_MANAGER', 'ADMIN', 'SECRETARY'] as const
export interface BuildSettings { approvers: string[] }
const BUILD_KEY = 'video.buildPhotos'
export async function buildSettings(): Promise<BuildSettings> {
  const raw = await getSetting<Partial<BuildSettings>>(BUILD_KEY, {})
  const list = Array.isArray(raw.approvers) ? raw.approvers.filter((r): r is string => (BUILD_APPROVER_ROLES as readonly string[]).includes(r)) : null
  return { approvers: list ?? ['TEACHER', 'BRANCH_MANAGER', 'ADMIN'] }
}
export const saveBuildSettings = (v: BuildSettings, userId: string) => setSetting(BUILD_KEY, { approvers: v.approvers.filter((r) => (BUILD_APPROVER_ROLES as readonly string[]).includes(r)) }, userId)

/** May this person approve photos of this group? (role in the setting + the group is his / in his places) */
export async function mayApproveBuild(user: User, groupId: string, s?: BuildSettings) {
  if (user.role === 'SUPER_ADMIN') return true
  const set = s ?? (await buildSettings())
  if (!set.approvers.includes(user.role)) return false
  if (user.role === 'SECRETARY') return canSeeGroup(user, groupId)
  return canManageGroupLessons(user, groupId)
}
const MIMES = ['image/jpeg', 'image/png', 'image/webp']
type User = { id: string; role: string; campusId?: string | null }
type Fail = { ok: false; code: string; message: string }
const fail = (code: string, en: string, ar: string): Fail => ({ ok: false, code, message: `${en} · ${ar}` })

/** «data:image/jpeg;base64,…» → bytes (only small pictures). */
export function decodePhoto(dataUrl: string): { mime: string; bytes: Buffer } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim())
  if (!m || !MIMES.includes(m[1])) return null
  const bytes = Buffer.from(m[2], 'base64')
  if (!bytes.length || bytes.length > BUILD_MAX_BYTES) return null
  // the real file must start like a picture (not text named .jpg)
  const jpg = bytes[0] === 0xff && bytes[1] === 0xd8, png = bytes[0] === 0x89 && bytes[1] === 0x50, webp = bytes.subarray(8, 12).toString('latin1') === 'WEBP'
  if (!(jpg || png || webp)) return null
  return { mime: m[1], bytes }
}

async function itemOf(blockId: string, itemId: string) {
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { data: true, titleAr: true, titleEn: true } })
  const iv = parseInteractive((b?.data as { interactive?: unknown } | null)?.interactive)
  const item = iv?.items.find((i) => i.id === itemId && i.kind === 'QUESTION' && i.qtype === 'BUILD')
  return item && iv ? { iv, item, title: b?.titleAr || b?.titleEn || '' } : null
}

/** The student sends (or sends again) the photo. */
export async function sendBuildPhoto(user: User, v: { groupId: string; blockId: string; itemId: string; dataUrl: string }) {
  if (user.role !== 'STUDENT') return fail('FORBIDDEN', 'Students send the photo', 'الطالب هو اللي بيبعت الصورة')
  const found = await itemOf(v.blockId, v.itemId)
  if (!found) return fail('NOT_FOUND', 'This «build it» stop was not found', 'وقفة «ابنيها» دي مش موجودة')
  const photo = decodePhoto(v.dataUrl)
  if (!photo) return fail('VALIDATION_ERROR', 'Send a photo (JPEG / PNG), up to 600 KB', 'ابعت صورة (JPEG / PNG) لحد 600 كيلو')
  const s = await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true } })
  if (!s) return fail('FORBIDDEN', 'No student account', 'مفيش حساب طالب')
  const approved = await prisma.buildPhoto.count({ where: { studentId: s.id, blockId: v.blockId, itemId: v.itemId, classSectionId: v.groupId, status: 'APPROVED' } })
  if (approved) return fail('CONFLICT', 'Your instructor already approved this build', 'المدرب وافق على البنا ده خلاص')
  // the lesson must be open for this student in this group (same checks as any answer)
  const r = await answerItem(user, { groupId: v.groupId, blockId: v.blockId, itemId: v.itemId, answer: 'photo' })
  if (!r.ok) return r as Fail
  await prisma.buildPhoto.deleteMany({ where: { studentId: s.id, blockId: v.blockId, itemId: v.itemId, classSectionId: v.groupId, status: 'PENDING' } })
  const p = await prisma.buildPhoto.create({ data: { blockId: v.blockId, classSectionId: v.groupId, studentId: s.id, itemId: v.itemId, mime: photo.mime, data: photo.bytes, size: photo.bytes.length }, select: { id: true } })
  await prisma.videoAnswer.updateMany({ where: { blockId: v.blockId, studentId: s.id, classSectionId: v.groupId, itemId: v.itemId }, data: { answer: p.id } })
  const offerings = await prisma.subjectOffering.findMany({ where: { classSectionId: v.groupId, teacherId: { not: null } }, select: { teacher: { select: { userId: true } } } })
  await notifyUsers(offerings.map((o) => o.teacher?.userId), 'BUILD_PHOTO', { title: 'A «build it» photo to check', titleAr: 'صورة «ابنيها» مستنياك', message: found.title, relatedId: p.id })
  return { ok: true as const, value: { photoId: p.id, status: 'PENDING' } }
}

/** May this person see this photo? The student, the family, or someone who manages the group's lessons. */
async function maySee(user: User, p: { studentId: string; classSectionId: string }) {
  if (user.role === 'STUDENT') return !!(await prisma.student.findFirst({ where: { userId: user.id, id: p.studentId }, select: { id: true } }))
  // X13: a photo of the child's work needs BOTH learning and photos open for this parent (same as the gallery)
  if (user.role === 'PARENT' || user.role === 'GUARDIAN') {
    const { parentMay } = await import('@/lib/family/access')
    return (await getChildrenForGuardianUser(user.id, 'LEARNING')).some((c) => c.id === p.studentId) && (await parentMay(user.id, p.studentId, 'MEDIA'))
  }
  return (await canManageGroupLessons(user, p.classSectionId)) || (await mayApproveBuild(user, p.classSectionId))
}

export async function buildPhotoFile(user: User, id: string) {
  const p = await prisma.buildPhoto.findUnique({ where: { id } })
  if (!p || !(await maySee(user, p))) return null
  return { mime: p.mime, data: p.data }
}

/** Photos waiting (or all) for the groups this person manages. */
export async function buildQueue(user: User, status: 'PENDING' | 'ALL' = 'PENDING') {
  let groupIds: string[] | null = null
  if (user.role === 'TEACHER') {
    const t = await getTeacherByUserId(user.id)
    groupIds = t ? await getTeacherClassSectionIds(t.id) : []
  } else if (user.role !== 'SUPER_ADMIN') {
    const p = await loadPlaces(user)
    if (!p.all) groupIds = (await prisma.classSection.findMany({ where: { campusId: { in: p.campusIds } }, select: { id: true } })).map((g) => g.id)
  }
  const rows = await prisma.buildPhoto.findMany({
    where: { ...(status === 'PENDING' ? { status: 'PENDING' } : {}), ...(groupIds ? { classSectionId: { in: groupIds } } : {}) },
    select: { id: true, blockId: true, classSectionId: true, studentId: true, itemId: true, status: true, note: true, createdAt: true, size: true },
    orderBy: { createdAt: 'asc' }, take: 200,
  })
  const [students, groups, blocks] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.classSectionId) } }, select: { id: true, className: true, sectionName: true } }),
    prisma.curriculumBlock.findMany({ where: { id: { in: rows.map((r) => r.blockId) } }, select: { id: true, titleAr: true, titleEn: true, data: true } }),
  ])
  const ok: typeof rows = []
  const set = await buildSettings()
  if (user.role !== 'SUPER_ADMIN' && !set.approvers.includes(user.role)) return []
  for (const r of rows) if (user.role === 'SUPER_ADMIN' || user.role === 'TEACHER' || (await mayApproveBuild(user, r.classSectionId, set))) ok.push(r)
  return ok.map((r) => {
    const b = blocks.find((x) => x.id === r.blockId)
    const item = parseInteractive((b?.data as { interactive?: unknown } | null)?.interactive)?.items.find((i) => i.id === r.itemId)
    const s = students.find((x) => x.id === r.studentId), g = groups.find((x) => x.id === r.classSectionId)
    return { ...r, student: s ? `${s.firstName} ${s.lastName}` : '—', group: g ? `${g.className} ${g.sectionName}`.trim() : '—', lesson: b?.titleAr || b?.titleEn || '', task: item?.textAr || item?.textEn || '', points: item?.points ?? 0 }
  })
}

/** The instructor approves (the points count) or asks for a new photo with a note. */
export async function reviewBuildPhoto(user: User, id: string, approve: boolean, note?: string | null) {
  const p = await prisma.buildPhoto.findUnique({ where: { id }, select: { id: true, blockId: true, classSectionId: true, studentId: true, itemId: true, status: true } })
  if (!p || p.status !== 'PENDING') return fail('NOT_FOUND', 'Nothing to check', 'مفيش حاجة تتراجع')
  if (!(await mayApproveBuild(user, p.classSectionId))) return fail('FORBIDDEN', 'You do not approve photos of this group', 'مش انت اللي بتوافق على صور الجروب ده')
  const found = await itemOf(p.blockId, p.itemId)
  if (!found) return fail('NOT_FOUND', 'The stop was removed from the video', 'الوقفة اتشالت من الفيديو')
  await prisma.buildPhoto.update({ where: { id }, data: { status: approve ? 'APPROVED' : 'REDO', note: note?.slice(0, 300) || null, reviewedById: user.id, reviewedAt: new Date() } })
  const key = { blockId_studentId_classSectionId_itemId: { blockId: p.blockId, studentId: p.studentId, classSectionId: p.classSectionId, itemId: p.itemId } }
  await prisma.videoAnswer.update({ where: key, data: approve ? { correct: true, firstCorrect: true, points: found.item.points, maxPoints: found.item.points } : { correct: false } })
  await refreshVideoResult(p.blockId, p.studentId, p.classSectionId)
  await notifyFamilies([p.studentId], 'BUILD_PHOTO_REVIEWED', (st) => approve
    ? { title: 'Your build was approved ✔', titleAr: 'البنا اتوافق عليه ✔', message: `${st.firstName}: ${found.title}`, messageAr: `${st.firstName}: ${found.title}`, relatedId: p.id }
    : { title: 'Send a new photo of your build', titleAr: 'ابعت صورة جديدة للبنا', message: `${found.title}${note ? `: ${note}` : ''}`, messageAr: `${found.title}${note ? `: ${note}` : ''}`, relatedId: p.id }, { includeStudent: true })
  return { ok: true as const, value: { status: approve ? 'APPROVED' : 'REDO' } }
}

/** The student's own photos of a video (to show «waiting / approved / send again» on the stop). */
export async function myBuildPhotos(studentId: string, blockId: string, groupId: string) {
  return prisma.buildPhoto.findMany({ where: { studentId, blockId, classSectionId: groupId }, select: { id: true, itemId: true, status: true, note: true, createdAt: true }, orderBy: { createdAt: 'desc' } })
}
