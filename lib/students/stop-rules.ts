/**
 * S2665 (owner 25/12): why a child stopped. Written by STAFF only; the family is never asked and never sees it. Pure rules.
 *  MOVED / PAUSED — information; NO_CONTACT — no offers, no follow-up messages; DECEASED — every message and new invoice about the child
 *  stops from the moment it is written (the front desk writes, a manager confirms; not true → everything goes back).
 */
export const STOP_KINDS = ['MOVED', 'PAUSED', 'NO_CONTACT', 'DECEASED'] as const
export type StopKind = (typeof STOP_KINDS)[number]
export const STOP_LABEL: Record<StopKind, [string, string]> = {
  MOVED: ['Travelled or moved', 'سافر أو نقل'],
  PAUSED: ['Paused for now', 'وقف مؤقتًا'],
  NO_CONTACT: ['The family does not want to be contacted', 'مش عايزين تواصل'],
  DECEASED: ['Passed away', 'اتوفى'],
}

const MANAGERS = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER']
export const isStopManager = (role: string | null | undefined) => MANAGERS.includes(String(role ?? ''))
/** Who may write it: managers and the front desk. */
export const mayRecordStop = (role: string | null | undefined) => isStopManager(role) || role === 'SECRETARY'

/** Offers and «come back / are you continuing?» messages. Money, absence, times and safety are never here. */
const OFFERS = new Set(['BIRTHDAY', 'NOVA_RANK', 'NOVA_CHALLENGE', 'NOVA_BADGE', 'NOVA_STORE', 'DAILY_REMIND', 'DAILY_MONTH', 'DAILY_TRIAL_END', 'GIFT_COURSE', 'EVENT_INVITE',
  'REFERRAL_UPDATE', 'COMMUNITY_WIN', 'PLATFORM_INACTIVE', 'RENEWAL_REQUEST', 'FEEDBACK_REQUEST', 'SCHEDULE_WISH', 'WAITING_LIST', 'WAITING_POLL', 'SEAT_OFFER', 'REGISTER_RESUME',
  'OPEN_COURSE', 'PROFILE_RECAP', 'FIRST_WEEK_ASK', 'GUARANTEE_ASK'])

/** Is this message about this child held back? */
export const stopMutes = (kind: string | null | undefined, key: string) => kind === 'DECEASED' || (kind === 'NO_CONTACT' && OFFERS.has(key))
/** «Bring them back» calls: not for a family that left the city or asked us not to call. */
export const noWinBack = (kind: string | null | undefined) => kind === 'MOVED' || kind === 'NO_CONTACT' || kind === 'DECEASED'
