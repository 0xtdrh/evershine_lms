/**
 * Registration د4 S426 «meet your instructor» (owner 6/12: «مش عايزينها للعامه» + «خليها فى الاعدادات»):
 * - a visitor sees NOTHING about the instructor (the public site / APIs never get it);
 * - a signed-in family and the branch desk see the instructor's FIRST name on the group card;
 * - the photo shows only for instructors switched on in register settings (AppSetting `register.instructors`, all off at first).
 * Pure part: instructorView. Server part: photo list + the instructor of each group (SubjectOffering.teacherId).
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'

export type CardInstructor = { firstName: string; photoUrl: string | null }

/** First name only; the photo only when switched on AND the instructor has one. */
export function instructorView(t: { id: string; firstName: string; profilePicture: string | null }, photoIds: ReadonlySet<string>): CardInstructor | null {
  const firstName = String(t.firstName ?? '').trim().split(/\s+/)[0] ?? ''
  if (!firstName) return null
  return { firstName, photoUrl: photoIds.has(t.id) && t.profilePicture ? t.profilePicture : null }
}

const KEY = 'register.instructors'
export const instructorsSettingsSchema = z.object({ photoTeacherIds: z.array(z.string().min(1).max(40)).max(500) })

export async function photoTeacherIds(): Promise<string[]> {
  const { getSetting } = await import('@/lib/settings/app-settings')
  const v = await getSetting<{ photoTeacherIds?: unknown }>(KEY, { photoTeacherIds: [] })
  return instructorsSettingsSchema.catch({ photoTeacherIds: [] }).parse(v).photoTeacherIds
}

/** Switch the photo on / off for the instructors this person can see (others keep their value). */
export async function savePhotoTeacherIds(userId: string, visibleIds: string[], onIds: string[]) {
  const { setSetting } = await import('@/lib/settings/app-settings')
  const visible = new Set(visibleIds)
  const kept = (await photoTeacherIds()).filter((id) => !visible.has(id))
  const next = [...new Set([...kept, ...onIds.filter((id) => visible.has(id))])]
  await setSetting(KEY, { photoTeacherIds: next }, userId)
  return next
}

/** groupId → its instructor as the card shows it (first name, photo if allowed). */
export async function groupInstructors(groupIds: string[]): Promise<Map<string, CardInstructor>> {
  const out = new Map<string, CardInstructor>()
  if (!groupIds.length) return out
  const [rows, photos] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { classSectionId: { in: groupIds }, teacherId: { not: null } }, select: { classSectionId: true, teacher: { select: { id: true, firstName: true, profilePicture: true, isActive: true } } } }),
    photoTeacherIds(),
  ])
  const ids = new Set(photos)
  for (const r of rows) {
    if (!r.teacher?.isActive || out.has(r.classSectionId)) continue
    const v = instructorView(r.teacher, ids)
    if (v) out.set(r.classSectionId, v)
  }
  return out
}
