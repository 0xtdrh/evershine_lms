/**
 * S1012 (owner 15/12): «عندي ملاحظة» in the TRAINING copy only. Pure rules here; the API is app/api/training-notes.
 * The button never exists unless the host sets TRAINING_MODE=1 (the owner's own copy and the real launch never show it).
 */
import { safeCell } from '@/lib/security/password-policy'

export const isTrainingMode = () => process.env.TRAINING_MODE === '1'

export interface NoteInput { text?: unknown; page?: unknown; screen?: unknown }
export type CleanNote = { ok: true; text: string; page: string; screen: string } | { ok: false; message: string }

export function cleanNote(v: NoteInput): CleanNote {
  const text = typeof v.text === 'string' ? v.text.replace(/\s+\n/g, '\n').trim() : ''
  if (text.length < 3) return { ok: false, message: 'Write the note first · اكتب الملاحظة الأول' }
  if (text.length > 2000) return { ok: false, message: 'The note is too long (2000 letters) · الملاحظة طويلة أوي (2000 حرف)' }
  // the page only, never a query string (it may hold a token or a name)
  const raw = typeof v.page === 'string' ? v.page : ''
  const page = (raw.startsWith('/') ? raw.split(/[?#]/)[0] : '/').slice(0, 191)
  const screen = typeof v.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(v.screen) ? v.screen : '-'
  return { ok: true, text, page, screen }
}

/** pure: one CSV row (Excel opens it with the BOM the route adds) */
export function csvCell(v: unknown): string {
  const s = safeCell(v) // security night 25/12: a note that starts with = is text for Excel, never a formula
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
