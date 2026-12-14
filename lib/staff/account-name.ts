/**
 * The name of an account for a screen. An account without a name never shows its e-mail (owner rule): «الإدارة».
 */
export function accountName(u: { displayName?: string | null }, empty = 'الإدارة'): string {
  const n = (u.displayName ?? '').trim()
  return n && !n.includes('@') ? n : empty
}
