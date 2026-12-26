/**
 * S2424 (owner 24/12 «قبل الاطلاق»): how well TechNova kept its word with a partner in a period. Pure (tests/partner-settings-s2411.test.ts).
 * - Sessions kept: held ÷ (held + missed + cancelled by us). Sessions the partner cancelled and holidays are not ours to count.
 * - Same instructor: the share of held sessions given by the group's own instructor (a substitute counts as «another»).
 * - Our replies: the middle time (hours) between a partner's request and our answer; still open ones are counted apart.
 * Goes into the term («impact») report and the renewal talk.
 */
export interface CommitmentFacts {
  held: number
  missed: number
  cancelledByUs: number
  cancelledByPartner: number
  ownInstructor: number
  taughtKnown: number
  substitutes: number
  replyHours: number[]
  openRequests: number
}
export interface Commitment {
  keptPct: number | null
  sameInstructorPct: number | null
  replyMedianHours: number | null
  facts: CommitmentFacts
  tone: 'good' | 'ok' | 'bad' | 'none'
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export function commitmentOf(f: CommitmentFacts): Commitment {
  const due = f.held + f.missed + f.cancelledByUs
  const keptPct = due ? Math.round((f.held / due) * 100) : null
  const sameInstructorPct = f.taughtKnown ? Math.round((f.ownInstructor / f.taughtKnown) * 100) : null
  const med = median(f.replyHours)
  const replyMedianHours = med == null ? null : Math.round(med * 10) / 10
  const tone = keptPct == null ? 'none' : keptPct >= 95 ? 'good' : keptPct >= 85 ? 'ok' : 'bad'
  return { keptPct, sameInstructorPct, replyMedianHours, facts: f, tone }
}
