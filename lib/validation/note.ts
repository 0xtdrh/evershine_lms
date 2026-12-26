import { z } from 'zod'
import { NOTE_MAX } from '@/lib/db/note'

/** S2724: a note on an invoice / payment / expense / absence. Longer than its column = a clear answer, never an error at the save. */
export const NOTE_TOO_LONG = `The note is longer than ${NOTE_MAX} letters: shorten it · الملاحظة أطول من ${NOTE_MAX} حرف، قصّرها`
export const noteText = () => z.string().max(NOTE_MAX, NOTE_TOO_LONG)

/** S2662: a short box (191 letters in the database). Many had a wider limit or none, so a long text ended in «unexpected error». */
export const SHORT_MAX = 191
export const SHORT_TOO_LONG = `Too long: this box takes ${SHORT_MAX} letters, shorten it · الكلام طويل: الخانة دي بتاخد ${SHORT_MAX} حرف، قصّره`
