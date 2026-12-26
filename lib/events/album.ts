/**
 * S1405 (owner 20/12): an album for each child of an event — the team picks each child's own photos (only with the family's
 * consent, 6 at most, the same box as the guest passport: EventAttendee.photos); the family sees its own children's photos on
 * the booking; a child who is a student gets them in his profile album (ProjectUpload, APPROVED, description EVENT_ALBUM:<id>).
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { curriculumMediaUrl } from '@/lib/cloudinary'
import { photosAllowed } from './guest-passport'

const tag = (attendeeId: string) => `EVENT_ALBUM:${attendeeId}`
export const albumLink = (m: unknown) => {
  const x = m as { publicId?: string; resourceType?: 'image' | 'video'; format?: string } | null
  if (!x?.publicId || x.resourceType !== 'image') return null
  try { return curriculumMediaUrl(x.publicId, 'image', x.format) } catch { return null }
}

/** After the team changed a child's photos: a student's profile album follows (old event photos out, the current ones in). Never throws. */
export async function syncStudentAlbum(attendeeId: string, userId: string, role: string) {
  try {
    const a = await prisma.eventAttendee.findUnique({ where: { id: attendeeId }, select: { id: true, studentId: true, photos: true, booking: { select: { photoConsent: true, termsAt: true } }, event: { select: { titleAr: true, photoRule: true } } } })
    if (!a?.studentId) return
    await prisma.projectUpload.deleteMany({ where: { studentId: a.studentId, description: tag(a.id) } })
    if (!photosAllowed(a.event, a.booking)) return
    for (const m of (a.photos as unknown[] | null) ?? []) {
      await prisma.projectUpload.create({ data: { studentId: a.studentId, title: a.event.titleAr.slice(0, 160), description: tag(a.id), media: m as Prisma.InputJsonValue, uploaderRole: role.slice(0, 16), uploadedById: userId, status: 'APPROVED', decidedById: userId, decidedAt: new Date() } })
    }
  } catch (err) { console.error('[EVENT_ALBUM]', err) }
}

/** The family's own children on one booking: their photos (with consent only). */
export function familyAlbum(e: { photoRule: string }, b: { photoConsent: boolean | null; termsAt: Date | null }, people: { id: string; name: string; kind: string; photos: unknown }[]) {
  if (!photosAllowed(e, b)) return []
  return people.filter((p) => p.kind === 'CHILD').map((p) => ({ id: p.id, name: p.name, photos: ((p.photos as unknown[] | null) ?? []).map(albumLink).filter((x): x is string => !!x) })).filter((p) => p.photos.length)
}
