/**
 * S362 (screens, owner 5/12): «back» returns to the SAME list — same filters, same place on the page. Pure rules;
 * components/layout/ListMemory.tsx does the browser part.
 */

/** pure: a link to `href` clicked on `pathname` is a «back to the list» when the page is inside that list */
export function isBackToList(href: string, pathname: string): boolean {
  if (!href.startsWith('/dashboard/') || href.includes('?') || href.includes('#')) return false
  const h = href.replace(/\/+$/, '')
  return pathname !== h && pathname.startsWith(`${h}/`)
}

/** pure: the remembered address of a list (with its filters, or the bare list — then only the scroll place comes back) */
export function rememberedList(href: string, memory: Record<string, string>): string | null {
  const h = href.replace(/\/+$/, '')
  const m = memory[h]
  if (!m || (m !== h && !m.startsWith(`${h}?`))) return null
  return m
}
