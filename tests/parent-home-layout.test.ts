import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * S600 (owner 9/12): the parent home never gets a new card. Something the parent must do = a row in «needs your answer»
 * (lib/portal/parent-home-calc.ts Need), something about one child = the child's screen, anything else = «More».
 * Adding a component to app/dashboard/parent-home/page.tsx fails here on purpose: put it in one of those places instead,
 * or (if the owner agrees) add it to the list below with the place it sits in.
 */
const ALLOWED: Record<string, string> = {
  FirstTimeTips: 'S597: 3 tips the first time (an overlay, not a card)',
  Thumb: 'child photo',
  AppCard: 'getting started',
  PasskeyCard: 'getting started: «sign in next time with your fingerprint» (schools part ب piece 3, design agreed 16/12; gone once added or «later»)',
  FirstWeekCard: 'needs your answer',
  SpotlightCards: 'needs your answer',
  useSpotlightCardCount: 'needs your answer (count)',
  ReadyPolls: 'needs your answer: does the time of a new group suit (waiting list, agreed 14/12)', useReadyPolls: 'the count of those questions',
  SeatOffers: 'needs your answer (incomplete group, design agreed 13/12)',
  WaitingCards: 'a strip under the child while he is in the waiting list (agreed 14/12)',
  TimeVotes: 'needs your answer (which times suit, incomplete group, design agreed 13/12)',
  useGathering: 'needs your answer (count)',
  GatheringStatus: 'a strip under the child while the group is being completed (design agreed 13/12)',
  GiftCards: 'getting started',
  GuaranteeCard: 'needs your answer',
  ProfileGapsCard: 'getting started',
  WelcomeCards: 'until the first session',
  BottomSheet: 'sheets',
  ParentRenewalsCard: 'sheet of a need row',
  ParentRatingsCard: 'sheet of a need row',
  NextMonthCard: 'inside the «continuing?» sheet (S640, 9/12)',
  JoinOnlineCard: 'live now (online class)',
  FamilyAccountCard: 'no child yet',
  BirthdayBanner: 'on the day only',
  SecondParentCard: 'getting started',
  SchoolChildrenCard: 'getting started: «is this your child?» for a child of a school list carrying this family mobile (schools pack B, agreed 16/12)',
  FamilySheet: 'sheet of the «pay» row',
  Sheet: 'type of the family sheet',
}

describe('parent home layout (S600)', () => {
  it('uses only the agreed parts', () => {
    const src = readFileSync('app/dashboard/parent-home/page.tsx', 'utf8')
    const used = [...src.matchAll(/import \{([^}]*)\} from '@\/components\/[^']*'/g)]
      .flatMap((m) => m[1].split(',').map((x) => x.trim().replace(/^type /, '').split(' as ')[0].trim()).filter(Boolean))
    expect(used.filter((n) => !(n in ALLOWED))).toEqual([])
  })
})
