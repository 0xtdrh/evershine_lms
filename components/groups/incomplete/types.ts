import type { Solution } from '@/lib/groups/gathering-rules'
import type { VoteOption, VoteSlot } from '@/lib/groups/gather-join-rules'
import type { OtherGroup } from './VoteForm'

export interface Into { id: string; label: string; campus: string; teacher: string | null; count: number; free: number | null; held: number; sameBranch: boolean }
export interface Person { studentId: string; name: string; parent: string | null; phone: string | null }
export interface Offer extends Person { id: string; status: 'OFFERED' | 'ACCEPTED' | 'DECLINED' | 'EXPIRED' | 'CLOSED'; until: string }
/** a group this one can wait for */
export interface GatherWith { id: string; label: string; ready: string | null; total: number; sameTime: boolean; slots: VoteSlot[] }
interface JoinBase { withLabel: string | null; joiners: string[]; plannedById: string | null }
export type Join = JoinBase & (
  | { state: 'TARGET' }
  | { state: 'PLANNED'; ready: string | null }
  | { state: 'READY'; held: boolean; options: (VoteOption & { problem: string | null })[] }
  | { state: 'VOTING'; gatheringId: string; until: string; options: (VoteOption & { yes: number })[]; silent: Person[]; others: OtherGroup[]; voters: number; none: number }
)
export interface Row {
  id: string; name: string; branch: string; level: string; month: number; nextMonth: boolean; count: number; min: number | null; missing: number
  expectedStartDate: string | null; firstSession: string | null; startAnywayAllowed: boolean; waiting: number; mergeInto: Into[]; studentIds: string[]
  /** the month runs already and one seat is being filled */
  running: boolean
  gathering: { held: boolean; waitUntil: string; stage: 'WAIT' | 'DUE' | 'LATE'; offers: Offer[] } | null
  former: Person[]
  join: Join | null
  gatherWith: GatherWith[]
  best: Solution
}
export interface Risk {
  id: string; name: string; branch: string; level: string; sessionsLeft: number; min: number; yes: number; no: number; pending: number
  expected: number; missing: number; waiting: number; former: Person[]
}
