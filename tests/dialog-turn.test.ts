/**
 * FB08 (22/12): windows that open BY THEMSELVES must wait in one queue (hooks/use-dialog-turn.ts). A self-opening window
 * outside the queue made the late-fee reminder hide itself for good (the parent home tips). Each one listed here must
 * use useDialogTurn and mark itself with data-turn.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SELF_OPENING = [
  'components/portal/FirstTimeTips.tsx',
  'components/student/FeeOverdueModal.tsx',
  'components/onboarding/StaffTour.tsx',
  'components/feedback/GuardianFeedbackModal.tsx',
  'components/birthdays/BirthdayCelebration.tsx',
]

describe('self-opening windows wait their turn', () => {
  for (const f of SELF_OPENING) {
    it(f, () => {
      const src = readFileSync(join(process.cwd(), f), 'utf8')
      expect(src).toMatch(/useDialogTurn\(TURN\.[A-Z_]+/)
      expect(src).toMatch(/data-turn=\{TURN\.[A-Z_]+\}/)
    })
  }
})
