/**
 * S2579: may this save change the child's medical note? Someone who reads it may change it as they like; someone who may not
 * read it (the front desk) can only write the FIRST one — never wipe or replace a note they cannot see. Pure.
 */
export function keepsMedicalNote(v: { stored: string | null | undefined; typed: unknown; mayRead: boolean }): boolean {
  if (v.mayRead) return true
  return !v.stored?.trim() && typeof v.typed === 'string' && v.typed.trim().length > 0
}
