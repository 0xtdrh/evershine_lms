import type { BoardSettings, Step, SchoolStage, SchoolState, Worth, BadTime } from '@/lib/schools/board-rules'
export type { BoardSettings, Step, SchoolStage, SchoolState, Worth, BadTime }
export interface BoardRow {
  id: string; name: string; contactId: string | null; partnerId: string | null; contactName: string | null; phone: string | null
  campusId: string | null; campus: string | null; owner: string | null
  stage: SchoolStage; state: SchoolState; step: Step; worth: Worth | null; needsWorkshop: boolean
  workshops: number; nextWorkshop: string | null; lastWorkshop: string | null
  came: number; usedCode: number; booked: number; paid: number; stayed: number; stayedOf: number
  target: number | null; hasCode: boolean
  partner: { groups: number; children: number; happyPct: number | null; faces: number; contractDaysLeft: number | null } | null
  money: { income: number; cost: number; net: number; perPaying: number | null } | null
  ours: number; waiting: number
}
export interface Board {
  rows: BoardRow[]; settings: BoardSettings; money: boolean; noBranch: number
  totals: { schools: number; came: number; usedCode: number; booked: number; paid: number; stayed: number; stayedOf: number; worth: number; needWorkshop: number; working: number }
  bestMonth: { month: number; came: number; workshops: number } | null
}
export interface SchoolFile {
  row: BoardRow; settings: BoardSettings; money: boolean
  people: { id: string; name: string; role: string | null; phone: string | null; href: string | null }[]
  workshops: { id: string; title: { en: string; ar: string }; date: string; done: boolean; booked: number; came: number; income: number | null; cost: number | null }[]
  codes: { code: string; uses: number; maxUses: number | null; expiresAt: string | null; isActive: boolean }[]
  children: { name: string; paid: boolean; active: boolean; started: string | null }[]
  log: { id: string; kind: string; outcome: string | null; text: string | null; at: string }[]
  desk: { schoolId: string | null; school: string | null; codeBatch: string | null; target: number | null; badTimes: BadTime[]; quietUntil: string | null; eventIds: string[]; otherCodes: string[]; codesHidden: boolean; codesOwn: boolean }
}
