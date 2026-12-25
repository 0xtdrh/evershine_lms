import { withNamedLock } from '@/lib/db/named-lock'

/**
 * «Is this instructor free at this time?» and saving the booking are two steps: two people booking him at the same moment both read
 * «free» (S2626). Whoever gives an instructor a time holds this for the check AND the save. Never take it twice in one request.
 */
export const INSTRUCTOR_BUSY = 'This instructor is being booked right now, try again · المدرب ده بيتحجز دلوقتي، جرّب تاني'
/** One change at a time to who covers one session of a group. Taken around withInstructor. */
export const withCover = <T, B>(groupId: string, day: string, fn: () => Promise<T>, onBusy: () => B) => withNamedLock(`tn-cover:${groupId}:${day}`, fn, onBusy, 20)
/** One booking of rooms / names at a time in a place. Taken inside withInstructor, never around it. */
export const withPlace = <T, B>(campusId: string, fn: () => Promise<T>, onBusy: () => B) => withNamedLock(`tn-o2o-place:${campusId}`, fn, onBusy, 20)
export const withInstructor = <T, B>(teacherId: string, fn: () => Promise<T>, onBusy: () => B) => withNamedLock(`tn-o2o-t:${teacherId}`, fn, onBusy, 20)
