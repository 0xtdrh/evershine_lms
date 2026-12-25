import { z } from 'zod'
import { NOTE_MAX } from '@/lib/db/note'

/** S2724: a note on an invoice / payment / expense / absence. Longer than its column = a clear answer, never an error at the save. */
export const NOTE_TOO_LONG = `The note is longer than ${NOTE_MAX} letters: shorten it · الملاحظة أطول من ${NOTE_MAX} حرف، قصّرها`
export const noteText = () => z.string().max(NOTE_MAX, NOTE_TOO_LONG)
