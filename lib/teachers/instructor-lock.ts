import { withNamedLock } from '@/lib/db/named-lock'

/**
 * «Is this instructor free at this time?» and saving the booking are two steps: two people booking him at the same moment both read
 * «free» (S2626). Whoever gives an instructor a time holds this for the check AND the save. Never take it twice in one request.
 */
export const withInstructor = <T, B>(teacherId: string, fn: () => Promise<T>, onBusy: () => B) => withNamedLock(`tn-o2o-t:${teacherId}`, fn, onBusy, 20)
