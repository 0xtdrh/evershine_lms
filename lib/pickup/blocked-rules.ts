/**
 * S2663 (owner 25/12): «must not collect» — a court order or a dispute. The manager marks one parent; it holds for the brothers and
 * sisters too. Pure rules, tested in tests/pickup-blocked.test.ts.
 */
import { cleanPhone } from './rules'

export interface KidParents { id: string; guardianIds: string[] }

/**
 * Children of this parent the mark covers together with `kid`: himself + those who share ANOTHER parent with him. A half-brother of a
 * new marriage is another family (his other parent is not in the dispute) and is marked on his own page.
 */
export const sameFamily = (kid: KidParents, other: KidParents, guardianId: string) =>
  other.guardianIds.includes(guardianId) && (kid.id === other.id || kid.guardianIds.some((g) => g !== guardianId && other.guardianIds.includes(g)))

/** Who must not collect each child: marked on him, or on a brother / sister (a child registered after the mark is covered as well). */
export function blockedOf(kids: KidParents[], marked: { guardianId: string; kid: KidParents }[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>()
  for (const k of kids) for (const m of marked) if (k.guardianIds.includes(m.guardianId) && (m.kid.id === k.id || sameFamily(m.kid, k, m.guardianId))) out.set(k.id, (out.get(k.id) ?? new Set()).add(m.guardianId))
  return out
}

/** Notices that ask a parent to come and collect (or say who did): never to a parent who must not. */
export const PICKUP_EVENTS = new Set(['PICKUP', 'PICKUP_LATE'])

const letters = (s: string) => s.trim().toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064b-\u0652\u0640]/g, '').replace(/\s+/g, ' ')
/** The same person under another door: his phone among the allowed people, or his name typed as «someone else». */
export function isBlockedPerson(p: { name: string; phone?: string | null }, blocked: { name: string; phone: string | null }[]): boolean {
  const tel = p.phone ? cleanPhone(p.phone) : ''
  return blocked.some((b) => (tel && b.phone && cleanPhone(b.phone) === tel) || letters(b.name) === letters(p.name))
}
