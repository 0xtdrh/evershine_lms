/** 2-هـ (S2069): the family board — which family first. Pure. */
export type ReasonKind = 'CALL' | 'TASK' | 'RENEW_NO' | 'RISK' | 'QUIET'
export interface Reason { kind: ReasonKind; studentId?: string; guardianId?: string; ref: string; /** YYYY-MM-DD: due / since */ on: string | null; text: string; textAr?: string }
export interface Kid { id: string; name: string; parents: { id: string; name: string; phone: string }[] }
export interface FamilyRow { guardianId: string; name: string; phone: string; children: { id: string; name: string }[]; reasons: Reason[]; points: number }
/** a promise we made first, then who said no, who is at risk, a task, a quiet child */
const WEIGHT: Record<ReasonKind, number> = { CALL: 40, RENEW_NO: 35, RISK: 30, TASK: 25, QUIET: 15 }

export function mergeFamilies(reasons: Reason[], kids: Kid[], today: string): FamilyRow[] {
  const by = new Map<string, FamilyRow>()
  for (const r of reasons) {
    const kid = r.studentId ? kids.find((k) => k.id === r.studentId) : kids.find((k) => k.parents.some((p) => p.id === r.guardianId))
    // a mother and a father of the same child are one family: the first parent on the child's file
    const p = kid?.parents[0]
    if (!kid || !p) continue
    const f = by.get(p.id) ?? { guardianId: p.id, name: p.name, phone: p.phone, children: kids.filter((k) => k.parents[0]?.id === p.id).map((k) => ({ id: k.id, name: k.name })), reasons: [], points: 0 }
    if (!f.reasons.some((x) => x.kind === r.kind && x.ref === r.ref)) {
      f.reasons.push(r)
      f.points += WEIGHT[r.kind] + ((r.kind === 'CALL' || r.kind === 'TASK') && r.on && r.on < today ? 10 : 0)
    }
    by.set(p.id, f)
  }
  for (const f of by.values()) f.reasons.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind])
  return [...by.values()].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name))
}
