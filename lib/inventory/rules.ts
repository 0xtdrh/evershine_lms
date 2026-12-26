/**
 * KITS STAGE 1 (owner 24/12, docs/design-kits-inventory.md) — pure rules, no database.
 * Item («صنف») → unit with a QR («وحدة») → parts inside it (component list). Four forms: UNIT, SET, QTY, CONSUMABLE.
 * Every unit always has ONE place (locType) and every change is a move row (the unit's history).
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'

export const FORMS = ['UNIT', 'SET', 'QTY', 'CONSUMABLE'] as const
export type InvForm = (typeof FORMS)[number]
export const CATEGORIES = ['KIT', 'DEVICE', 'PART', 'TOOL', 'CONSUMABLE', 'BAG', 'OTHER'] as const
export const LOC_TYPES = ['PLACE', 'TEACHER', 'STUDENT', 'MAINTENANCE', 'LOST', 'GONE'] as const
export type LocType = (typeof LOC_TYPES)[number]
export const CONDITIONS = ['OK', 'MISSING', 'DAMAGED'] as const
export type Condition = (typeof CONDITIONS)[number]
export const MOVE_KINDS = ['RECEIVE', 'CHECKOUT', 'CHECKIN', 'TRANSFER', 'DAMAGE', 'LOST', 'FOUND', 'MAINT_START', 'MAINT_END', 'CONSUME', 'ADJUST', 'MISSING', 'REFILL', 'SALE', 'RENT', 'RETURN', 'WRITE_OFF', 'EDIT'] as const
export type MoveKind = (typeof MOVE_KINDS)[number]

/** Units are numbered; QTY / CONSUMABLE are counted per place. */
export const isNumbered = (form: string) => form === 'UNIT' || form === 'SET'
export const UNIT_PREFIX = 'TN-KT-'

export const FORM_LABEL: Record<InvForm, [string, string]> = {
  UNIT: ['Numbered unit', 'وحدة برقم'], SET: ['Set (kit / bag)', 'طقم (كيت / شنطة)'], QTY: ['Counted pieces', 'كمية بالعدد'], CONSUMABLE: ['Consumables', 'مستهلكات'],
}
export const CATEGORY_LABEL: Record<(typeof CATEGORIES)[number], [string, string]> = {
  KIT: ['Kit', 'كيت'], DEVICE: ['Device', 'جهاز'], PART: ['Part', 'قطعة'], TOOL: ['Tool', 'أداة'], CONSUMABLE: ['Consumable', 'مستهلكات'], BAG: ['Bag', 'شنطة'], OTHER: ['Other', 'تاني'],
}
export const LOC_LABEL: Record<LocType, [string, string]> = {
  PLACE: ['At the place', 'في المكان'], TEACHER: ['With an instructor', 'مع مدرب'], STUDENT: ['With a child', 'مع طفل'],
  MAINTENANCE: ['In maintenance', 'في الصيانة'], LOST: ['Lost', 'ضايع'], GONE: ['Out of stock (sold / written off)', 'خرج من المخزون'],
}
export const CONDITION_LABEL: Record<Condition, [string, string]> = { OK: ['Complete', 'سليم'], MISSING: ['Parts missing', 'ناقص قطع'], DAMAGED: ['Damaged', 'تالف'] }
export const MOVE_LABEL: Record<MoveKind, [string, string]> = {
  RECEIVE: ['Received', 'استلام للمخزون'], CHECKOUT: ['Taken by an instructor', 'استلمها مدرب'], CHECKIN: ['Returned', 'رجعت'],
  TRANSFER: ['Moved to another place', 'اتنقلت لمكان تاني'], DAMAGE: ['Marked damaged', 'اتسجلت تالفة'], LOST: ['Marked lost', 'اتسجلت ضايعة'],
  FOUND: ['Found', 'اتلقت'], MAINT_START: ['Sent to maintenance', 'دخلت الصيانة'], MAINT_END: ['Back from maintenance', 'خرجت من الصيانة'],
  CONSUME: ['Used in a session', 'اتصرفت في حصة'], ADJUST: ['Count correction', 'تسوية جرد'], MISSING: ['Parts missing noted', 'اتسجل ناقص'],
  REFILL: ['Parts completed', 'اتكمّلت القطع'], SALE: ['Sold to a child', 'اتباعت لطفل'], RENT: ['Rented to a child', 'اتأجرت لطفل'],
  RETURN: ['Returned by the child', 'رجعت من الطفل'], WRITE_OFF: ['Written off', 'اتشطبت'], EDIT: ['Details changed', 'اتعدلت البيانات'],
}

// ---------- settings ----------
export const settingsSchema = z.object({
  /** campusId → KEEP (the kits stay at the place) | CARRY (the instructor carries them). Missing: own branch KEEP, partner CARRY. */
  placeModes: z.record(z.string(), z.enum(['KEEP', 'CARRY'])).default({}),
  teacherReturnHours: z.number().int().min(1).max(24 * 31).default(12),
  teacherSelfCheckout: z.boolean().default(true),
  consumeOnAttendance: z.boolean().default(true),
  shortageWarning: z.boolean().default(true),
  shortageDaysBefore: z.number().int().min(0).max(60).default(7),
  countDay: z.number().int().min(1).max(28).default(25),
  countAutoApproveNoDiff: z.boolean().default(true),
  teacherMissingToManager: z.boolean().default(true),
  rentDays: z.number().int().min(1).max(365).default(30),
  /** 2-ج: a unit leaves its place by a scan; without one a reason is written (kept in its history) */
  scanToLeave: z.boolean().default(true),
  /** S2803 (owner 26/12): never without a scan, a written reason is not enough (a label that fell off is printed again first) */
  scanOnly: z.boolean().default(false),
})
export type InvSettings = z.infer<typeof settingsSchema>
export const DEFAULT_SETTINGS: InvSettings = settingsSchema.parse({})
export function cleanSettings(raw: unknown): InvSettings {
  const r = settingsSchema.safeParse(raw && typeof raw === 'object' ? raw : {})
  return r.success ? r.data : DEFAULT_SETTINGS
}
/** Where the kits of a place live: the setting, else own branch = KEEP, partner place = CARRY. */
export const placeMode = (s: InvSettings, campus: { id: string; kind?: string | null }): 'KEEP' | 'CARRY' =>
  s.placeModes[campus.id] ?? (campus.kind === 'PARTNER' ? 'CARRY' : 'KEEP')

// ---------- input schemas ----------
const money = z.union([z.number().min(0).max(1_000_000), z.null()]).optional()
export const itemSchema = z.object({
  code: z.string().trim().max(40).optional(),
  nameAr: z.string().trim().min(1).max(120),
  nameEn: z.string().trim().max(120).default(''),
  form: z.enum(FORMS),
  category: z.enum(CATEGORIES).default('OTHER'),
  unitCost: money, salePrice: money, rentMonthly: money, deposit: money,
  minStock: z.number().int().min(0).max(100000).default(0),
  maintenanceEveryDays: z.union([z.number().int().min(1).max(3650), z.null()]).optional(),
  photoUrl: z.string().trim().url().max(500).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  isActive: z.boolean().default(true),
  components: z.array(z.object({ partId: z.string().min(1).max(40), qty: z.number().int().min(1).max(10000) })).max(200).optional(),
})
export const unitsCreateSchema = z.object({
  itemId: z.string().min(1).max(40),
  campusId: z.string().min(1).max(40),
  count: z.number().int().min(1).max(200).default(1),
  serials: z.array(z.string().trim().max(80)).max(200).optional(),
  label: z.string().trim().max(80).optional(),
  shelf: z.string().trim().max(60).optional(),
  purchasedAt: realDay().optional(),
  cost: z.number().min(0).max(1_000_000).optional(),
})
export const ACTIONS = ['CHECKOUT', 'CHECKIN', 'TRANSFER', 'DAMAGE', 'LOST', 'FOUND', 'MAINT_START', 'MAINT_END', 'REFILL', 'RETURN', 'WRITE_OFF', 'MOVE_SHELF'] as const
export type UnitAction = (typeof ACTIONS)[number]
export const unitActionSchema = z.object({
  action: z.enum(ACTIONS),
  /** CHECKOUT: the instructor's user id (empty = the person scanning) */
  holderId: z.string().max(40).optional(),
  toCampusId: z.string().max(40).optional(),
  shelf: z.string().trim().max(60).optional(),
  /** CHECKIN / RETURN / MISSING: parts not returned {itemId: qty} */
  missing: z.record(z.string(), z.number().int().min(0).max(10000)).optional(),
  damaged: z.boolean().optional(),
  cost: z.number().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(500).optional(),
  groupId: z.string().max(40).optional(),
  /** 2-ج: the screen sends true when the unit was opened by its label */
  scanned: z.boolean().optional(),
})
export const stockMoveSchema = z.object({
  itemId: z.string().min(1).max(40),
  campusId: z.string().min(1).max(40),
  kind: z.enum(['RECEIVE', 'CONSUME', 'DAMAGE', 'LOST', 'TRANSFER', 'ADJUST']),
  /** RECEIVE / CONSUME / DAMAGE / LOST / TRANSFER: pieces (positive). ADJUST: the new count. */
  qty: z.number().int().min(0).max(1_000_000),
  toCampusId: z.string().max(40).optional(),
  minQty: z.number().int().min(0).max(1_000_000).nullable().optional(),
  shelf: z.string().trim().max(60).optional(),
  cost: z.number().min(0).max(1_000_000).optional(),
  note: z.string().trim().max(500).optional(),
})
export const needSchema = z.object({
  levelId: z.string().min(1).max(40),
  sessionNo: z.number().int().min(0).max(500).default(0),
  itemId: z.string().min(1).max(40),
  /** 0 = remove */
  qty: z.number().int().min(0).max(10000),
  perStudents: z.number().int().min(0).max(50).default(1),
  consume: z.boolean().default(false),
})
export const sellSchema = z.object({
  studentId: z.string().min(1).max(40),
  mode: z.enum(['SALE', 'RENT']),
  months: z.number().int().min(1).max(24).default(1),
  withDeposit: z.boolean().default(false),
  note: z.string().trim().max(300).optional(),
})

// ---------- unit state ----------
export type Missing = Record<string, number>
export function cleanMissing(m: unknown): Missing {
  const out: Missing = {}
  if (!m || typeof m !== 'object') return out
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) { const n = Math.floor(Number(v)); if (k && n > 0) out[k] = n }
  return out
}
/** Missing parts can never be more than the set holds; parts not in the set are dropped. */
export function capMissing(missing: Missing, components: { partId: string; qty: number }[]): Missing {
  const out: Missing = {}
  for (const c of components) { const n = Math.min(c.qty, missing[c.partId] ?? 0); if (n > 0) out[c.partId] = n }
  return out
}
export const missingCount = (m: Missing) => Object.values(m).reduce((a, b) => a + b, 0)
export const conditionOf = (missing: Missing, damaged: boolean): Condition => (damaged ? 'DAMAGED' : missingCount(missing) > 0 ? 'MISSING' : 'OK')

export interface UnitState { locType: string; condition: string; holderId: string | null; campusId: string }
/** What a person may do with a unit now (the screen shows ONE primary button = the first). */
export function allowedActions(u: UnitState, who: { userId: string; isTeacher: boolean; canManage: boolean; selfCheckout: boolean }): UnitAction[] {
  if (who.isTeacher && !who.canManage) {
    if (u.locType === 'TEACHER' && u.holderId === who.userId) return ['CHECKIN']
    if (u.locType === 'PLACE' && u.condition !== 'DAMAGED' && who.selfCheckout) return ['CHECKOUT']
    return []
  }
  if (!who.canManage) return []
  switch (u.locType) {
    case 'PLACE': return [...(u.condition !== 'DAMAGED' ? (['CHECKOUT'] as const) : []), 'TRANSFER', 'MOVE_SHELF', 'MAINT_START', 'DAMAGE', 'LOST', ...(u.condition === 'MISSING' ? (['REFILL'] as const) : []), 'WRITE_OFF']
    case 'TEACHER': return ['CHECKIN', 'LOST']
    case 'STUDENT': return ['RETURN', 'LOST']
    case 'MAINTENANCE': return ['MAINT_END', 'WRITE_OFF']
    case 'LOST': return ['FOUND', 'WRITE_OFF']
    default: return []
  }
}

export interface Transition { locType: LocType; holderId: string | null; campusId: string; dueBackAt: Date | null }
/** The unit's new place after an action (null = the action does not move it). */
export function placeAfter(action: UnitAction, u: UnitState, opts: { holderId?: string; toCampusId?: string; now: Date; returnHours: number }): Transition | null {
  const home = { holderId: null, campusId: u.campusId, dueBackAt: null }
  switch (action) {
    case 'CHECKOUT': return { locType: 'TEACHER', holderId: opts.holderId ?? null, campusId: u.campusId, dueBackAt: new Date(opts.now.getTime() + opts.returnHours * 3600_000) }
    case 'CHECKIN': case 'RETURN': case 'FOUND': case 'MAINT_END': return { locType: 'PLACE', ...home }
    case 'TRANSFER': return { locType: 'PLACE', holderId: null, campusId: opts.toCampusId ?? u.campusId, dueBackAt: null }
    case 'MAINT_START': return { locType: 'MAINTENANCE', ...home }
    case 'LOST': return { locType: 'LOST', ...home }
    case 'WRITE_OFF': return { locType: 'GONE', ...home }
    default: return null
  }
}

// ---------- session needs ----------
export interface NeedRow { levelId: string; sessionNo: number; itemId: string; qty: number; perStudents: number; consume: boolean }
/** Needs of one session: per item the session row wins over the level row; qty 0 rows are ignored. */
export function needsFor(rows: NeedRow[], levelId: string, sessionNo: number | null): NeedRow[] {
  const byItem = new Map<string, NeedRow>()
  for (const r of rows) if (r.levelId === levelId && r.sessionNo === 0) byItem.set(r.itemId, r)
  if (sessionNo) for (const r of rows) if (r.levelId === levelId && r.sessionNo === sessionNo) byItem.set(r.itemId, r)
  return [...byItem.values()].filter((r) => r.qty > 0)
}
/** How many of an item a session needs for this many students. perStudents 0 = qty for the whole group. */
export const needQty = (n: { qty: number; perStudents: number }, students: number) =>
  n.perStudents <= 0 ? n.qty : Math.ceil(Math.max(0, students) / n.perStudents) * n.qty

/** Taking pieces off a place: never below zero; the rest is the shortage. */
export function consumePlan(need: number, inStock: number) {
  const take = Math.max(0, Math.min(need, inStock))
  return { take, short: Math.max(0, need - take), left: inStock - take }
}

// ---------- tomorrow's bag ----------
export interface BagSession { groupId: string; groupName: string; campusId: string; campusName: string; time: string; students: number; mode: 'KEEP' | 'CARRY'; needs: { itemId: string; qty: number }[] }
export interface BagUnit { id: string; code: string; itemId: string; label: string | null; campusId: string; locType: string; holderId: string | null; condition: string }
/**
 * One instructor's bag for a day: for every CARRY session, the numbered items it needs; units already with him count first,
 * then free complete units of his places (own branch first). KEEP places: only a check that the place has enough.
 */
export function buildBag(sessions: BagSession[], units: BagUnit[], teacherUserId: string, homeCampusIds: string[]) {
  const mine = units.filter((u) => u.locType === 'TEACHER' && u.holderId === teacherUserId)
  const used = new Set<string>()
  const lines: { groupId: string; itemId: string; need: number; units: BagUnit[]; short: number }[] = []
  const sorted = [...sessions].sort((a, b) => a.time.localeCompare(b.time))
  for (const s of sorted) {
    for (const n of s.needs) {
      const picked: BagUnit[] = []
      if (s.mode === 'CARRY') {
        const pool = [
          ...mine.filter((u) => u.itemId === n.itemId),
          ...units.filter((u) => u.itemId === n.itemId && u.locType === 'PLACE' && u.condition !== 'DAMAGED')
            .sort((a, b) => Number(homeCampusIds.indexOf(b.campusId) >= 0) - Number(homeCampusIds.indexOf(a.campusId) >= 0) || (a.condition === 'OK' ? -1 : 1) - (b.condition === 'OK' ? -1 : 1) || a.code.localeCompare(b.code)),
        ]
        for (const u of pool) { if (picked.length >= n.qty) break; if (!used.has(u.id)) { used.add(u.id); picked.push(u) } }
        // a unit may serve two sessions the same day when the first one ends before (same instructor): reuse after the pool runs out
        if (picked.length < n.qty) for (const u of pool) { if (picked.length >= n.qty) break; if (!picked.includes(u)) picked.push(u) }
      } else {
        const here = units.filter((u) => u.itemId === n.itemId && u.campusId === s.campusId && u.locType === 'PLACE' && u.condition !== 'DAMAGED')
        picked.push(...here.slice(0, n.qty))
      }
      lines.push({ groupId: s.groupId, itemId: n.itemId, need: n.qty, units: picked, short: Math.max(0, n.qty - picked.length) })
    }
  }
  return lines
}

// ---------- shortage & counts ----------
/** A group's kits check: fewer usable units at its place than it needs = a WARNING only (owner decision 5). */
export const kitShortage = (need: number, available: number) => (need > available ? need - available : 0)

export interface CountLineIn { itemId: string; unitId: string | null; expected: number; counted: number | null }
export function countSummary(lines: CountLineIn[]) {
  let unitsMissing = 0, unitsFound = 0, piecesDiff = 0, notCounted = 0
  for (const l of lines) {
    if (l.counted === null) { notCounted++; if (l.unitId) unitsMissing++; continue }
    if (l.unitId) { if (l.expected === 1 && l.counted === 0) unitsMissing++; if (l.expected === 0 && l.counted > 0) unitsFound++ }
    else piecesDiff += Math.abs(l.counted - l.expected)
  }
  return { unitsMissing, unitsFound, piecesDiff, notCounted, clean: unitsMissing === 0 && unitsFound === 0 && piecesDiff === 0 }
}
/** The count of this month is due from the setting's day until the month ends. */
export const countDue = (todayYmd: string, countDay: number) => Number(todayYmd.slice(8, 10)) >= countDay

/** Low stock: below the place's own minimum, else the item's. */
export const isLow = (qty: number, minQty: number | null | undefined, itemMin: number) => {
  const min = minQty ?? itemMin
  return min > 0 && qty < min
}

/** Next maintenance date from the last one (or the purchase / creation date). */
export function nextMaintenance(from: Date, everyDays: number | null | undefined): Date | null {
  if (!everyDays || everyDays <= 0) return null
  return new Date(from.getTime() + everyDays * 86400_000)
}

/** A price is a door: empty / zero = that way is closed (owner decision 3). */
export const priceOpen = (p: unknown) => p !== null && p !== undefined && Number(p) > 0

/** QR content: a link so a phone camera opens the scan screen; the in-app scanner reads the code from it. */
export const unitQrLink = (origin: string, code: string) => `${origin.replace(/\/$/, '')}/dashboard/inventory/scan?code=${encodeURIComponent(code)}`
/** Reads a unit code from whatever the camera saw (a bare code, a link, lower case, spaces). */
export function readUnitCode(raw: string): string | null {
  const s = String(raw ?? '').trim()
  const m = s.match(/TN-KT-\d{1,8}/i)
  return m ? m[0].toUpperCase() : null
}

// ---------- 2-ج (S2766): scanning one after another ----------
export type ScanDir = 'OUT' | 'IN'
/** One scan of a unit: what it does now. HERE / OUT_ALREADY = nothing to do (scanned twice, or it never left). */
export function scanAction(dir: ScanDir, locType: string): UnitAction | 'HERE' | 'OUT_ALREADY' | 'NOT_READY' {
  if (dir === 'IN') return locType === 'TEACHER' ? 'CHECKIN' : locType === 'STUDENT' ? 'RETURN' : locType === 'MAINTENANCE' ? 'MAINT_END' : locType === 'LOST' ? 'FOUND' : locType === 'PLACE' ? 'HERE' : 'NOT_READY'
  return locType === 'PLACE' ? 'CHECKOUT' : locType === 'TEACHER' || locType === 'STUDENT' ? 'OUT_ALREADY' : 'NOT_READY'
}
/** The item code on our shelf label (ITM-0001), else null. */
export const readItemCode = (raw: string) => String(raw ?? '').match(/ITM-\d{1,13}/i)?.[0].toUpperCase() ?? null
export const cleanBarcode = (raw: string) => String(raw ?? '').trim().replace(/\s+/g, '').slice(0, 80)
/** S2803: scanning is a must — nothing leaves by hand. */
export const scanIsMust = (action: string, scanned: boolean, only: boolean) => only && !scanned && (action === 'CHECKOUT' || action === 'TRANSFER')
/** A unit leaves without its label being scanned: is a reason missing? */
export const needsReason = (action: string, scanned: boolean, note: string | undefined, on: boolean) =>
  on && !scanned && (action === 'CHECKOUT' || action === 'TRANSFER') && (note ?? '').trim().length < 3

const cost = z.number().min(0).max(1_000_000)
export const scanSchema = z.object({
  code: z.string().trim().min(1).max(300), dir: z.enum(['OUT', 'IN']),
  holderId: z.string().max(40).optional(), campusId: z.string().max(40).optional(), qty: z.number().int().min(1).max(10_000).default(1),
  /** an order of this item is open: put the pieces in without closing it */
  ignoreOrder: z.boolean().default(false),
})
export const newItemSchema = z.object({
  barcode: z.string().trim().max(80).default(''), nameAr: z.string().trim().min(1).max(120), nameEn: z.string().trim().max(120).default(''),
  form: z.enum(FORMS), category: z.enum(CATEGORIES).default('OTHER'), campusId: z.string().min(1).max(40), qty: z.number().int().min(0).max(200).default(1),
  price: cost.nullable().default(null), minStock: z.number().int().min(0).max(100_000).default(0),
  supplierId: z.string().max(40).optional(), supplierName: z.string().trim().max(120).optional(), supplierPhone: z.string().trim().max(30).optional(),
})
export const supplierSchema = z.object({ id: z.string().max(40).optional(), name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30).default(''), note: z.string().trim().max(300).default(''), isActive: z.boolean().default(true) })
export const supplyOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('supplier'), supplier: supplierSchema }),
  z.object({ op: z.literal('price'), supplierId: z.string().min(1).max(40), itemId: z.string().min(1).max(40), price: cost }),
  z.object({ op: z.literal('order'), itemId: z.string().min(1).max(40), campusId: z.string().min(1).max(40), supplierId: z.string().max(40).nullable().default(null), qty: z.number().int().min(1).max(10_000), unitPrice: cost.nullable().default(null), note: z.string().trim().max(300).default('') }),
  z.object({ op: z.literal('arrive'), id: z.string().min(1).max(40), qty: z.number().int().min(1).max(10_000), paid: cost }),
  z.object({ op: z.literal('cancel'), id: z.string().min(1).max(40), note: z.string().trim().min(3).max(300) }),
])
/** How many to ask for: back up to twice the minimum, less what is already on its way. */
export const orderQty = (have: number, min: number, onWay: number) => Math.max(0, min * 2 - have - onWay)
/** The newest price of each supplier → the cheapest, and who we took it from last. */
export function supplierChoice(prices: { supplierId: string; price: number; at: Date | string }[], lastSupplierId: string | null) {
  const newest = new Map<string, { supplierId: string; price: number; at: Date | string }>()
  for (const p of [...prices].sort((a, b) => +new Date(a.at) - +new Date(b.at))) newest.set(p.supplierId, p)
  const all = [...newest.values()].sort((a, b) => a.price - b.price)
  return { cheapest: all[0] ?? null, last: all.find((p) => p.supplierId === lastSupplierId) ?? null, all }
}
export const orderText = (item: string, qty: number, place: string) => `السلام عليكم، محتاجين ${qty} × ${item} لـ TechNova (${place}). متوفرين؟ وبكام الواحد؟ شكرًا`

// ---------- 2-ج (S2768): the rented kit at home ----------
export const rentAskSchema = z.object({
  unitId: z.string().min(1).max(40), kind: z.enum(['EXTEND', 'MISSING']), months: z.number().int().min(1).max(6).default(1),
  parts: z.record(z.string().max(40), z.number().int().min(0).max(10_000)).default({}), note: z.string().trim().max(300).default(''),
})
export const rentAnswerSchema = z.object({ id: z.string().min(1).max(40), yes: z.boolean(), answer: z.string().trim().max(300).default('') })
/** A longer rent starts where the old one ends; a late kit starts from today. */
export const extendTo = (dueBackAt: Date | null, now: Date, months: number, rentDays: number) =>
  new Date(Math.max(dueBackAt?.getTime() ?? 0, now.getTime()) + months * rentDays * 86400_000)
