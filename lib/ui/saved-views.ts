/**
 * S354 (screens, owner 5/12): «saved views» — a person keeps a filter of a list under a name («late, Kawthar branch»)
 * and opens it again with one tap. A view = the list's path + the link's query (the filters already live in the link,
 * S110), so sharing one with a colleague is just sending its link. Kept per person on the server (AppSetting
 * `views.<userId>`), so it follows them to any device. Pure rules here.
 */
export interface SavedView { id: string; name: string; path: string; query: string }

export const MAX_VIEWS = 40
export const viewsKey = (userId: string) => `views.${userId}`

const PATH = /^\/dashboard(\/[A-Za-z0-9_\-[\]]+)*$/

/** pure: only well-formed views (a dashboard path, a short query, a short name), no duplicates, at most MAX_VIEWS */
export function cleanViews(input: unknown): SavedView[] {
  if (!Array.isArray(input)) return []
  const out: SavedView[] = []
  const seen = new Set<string>()
  for (const v of input) {
    if (!v || typeof v !== 'object') continue
    const r = v as Record<string, unknown>
    const name = typeof r.name === 'string' ? r.name.trim().slice(0, 40) : ''
    const path = typeof r.path === 'string' ? r.path : ''
    let query = typeof r.query === 'string' ? r.query : ''
    if (query && !query.startsWith('?')) query = `?${query}`
    const id = typeof r.id === 'string' && /^[a-z0-9]{4,24}$/i.test(r.id) ? r.id : ''
    if (!name || !id || !PATH.test(path) || query.length > 600 || /[\s<>"']/.test(query)) continue
    if (seen.has(id) || seen.has(`${path}${query}`)) continue
    seen.add(id); seen.add(`${path}${query}`)
    out.push({ id, name, path, query })
    if (out.length >= MAX_VIEWS) break
  }
  return out
}

/** pure: the views of one list */
export const viewsOf = (views: SavedView[], path: string) => views.filter((v) => v.path === path)
