/** LMS settings (AppSetting `lms.settings`). Server-only. */

import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { DEFAULT_UNLOCK_MODE, type UnlockMode } from './unlock'

export interface LmsSettings {
  /** company default way lessons open (owner 2026-10-09: when attendance is recorded) */
  unlockMode: UnlockMode
  /** moving / repeated watermark with the student's name on lesson content */
  watermark: boolean
  /** students this age or younger get kid mode (big, one item per screen, read-aloud) */
  kidModeMaxAge: number
  /** 2026-10-18 session gates: a handed-in homework still not graded opens the next session after N days (null = wait) */
  gateUngradedOpensAfterDays: number | null
  /** the instructor may open a gated session for one student */
  instructorStudentUnlock: boolean
  /** S59 (owner 28/11): the parent's «join the online class» button shows for children this age or younger (and any child with no own account) */
  parentJoinMaxAge: number
}

export const LMS_DEFAULTS: LmsSettings = { unlockMode: DEFAULT_UNLOCK_MODE, watermark: true, kidModeMaxAge: 7, gateUngradedOpensAfterDays: null, instructorStudentUnlock: true, parentJoinMaxAge: 8 }

export const getLmsSettings = async (): Promise<LmsSettings> => ({ ...LMS_DEFAULTS, ...(await getSetting<Partial<LmsSettings>>('lms.settings', LMS_DEFAULTS)) })
export const saveLmsSettings = (v: LmsSettings, userId: string) => setSetting('lms.settings', v, userId)
