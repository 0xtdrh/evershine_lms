/** S2422 (owner 24/12): a partner person of one branch (or a few) — pure where fragments, used through lib/partner-portal/server. */
type HasPlaces = { places?: string[] | null }
/** the places a portal person may see (null = all of the partner's) */
export const branchOnly = (ctx: HasPlaces) => (ctx.places && ctx.places.length ? ctx.places : null)
/** a where fragment on `campusId` for a branch person ({} for everyone else) */
export const placeWhere = (ctx: HasPlaces) => { const p = branchOnly(ctx); return p ? { campusId: { in: p } } : {} }
/** … the same, letting partner-wide rows (campusId null) through */
export const placeOrAllWhere = (ctx: HasPlaces) => { const p = branchOnly(ctx); return p ? { OR: [{ campusId: { in: p } }, { campusId: null }] } : {} }
