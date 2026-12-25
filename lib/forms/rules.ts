/**
 * Item 6 batch 6-1 (owner 1/12): the forms system — pure rules shared by the builder, the public page and the server.
 * A form = fields (in steps, with «show if») + settings (goal, who fills it, account, dates, limits, link) + actions.
 * Tests: tests/forms-rules.test.ts.
 */

import { z } from 'zod'
import { normalizePhone } from '@/lib/site/request-rules'
import { realDay, isRealDay } from '@/lib/validation/day'

// ── fields ───────────────────────────────────────────────────────────────────

export const FIELD_TYPES = [
  'SHORT_TEXT', 'LONG_TEXT', 'PHONE', 'EMAIL', 'NUMBER', 'DATE',
  'SINGLE', 'MULTI', 'IMAGE_CHOICE', 'YES_NO', 'RATING', 'CONSENT',
  /** the person filling it: name + mobile (+ e-mail, relationship) — the key of the family / contact */
  'CONTACT',
  /** a list of children: first name, birth date, gender (+ school) */
  'CHILDREN',
  /** something from the system: course / track / level / branch / group */
  'REF',
  /** a title or a paragraph, no answer */
  'TEXT_BLOCK',
] as const
export type FieldType = (typeof FIELD_TYPES)[number]

export const REF_KINDS = ['TRACK', 'COURSE', 'LEVEL', 'CAMPUS', 'GROUP'] as const
export type RefKind = (typeof REF_KINDS)[number]

const t = (max: number) => z.string().trim().max(max)
/** security review 2 (9/12): a link shown on the PUBLIC form — https:// or a page of our own site («/policies/…»), never javascript: */
export const isSafeFormLink = (v: string | null | undefined) => !v || /^https:\/\/[^\s]+$/i.test(v) || /^\/(?![/\\])[^\s\\]*$/.test(v)
const optionSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/), labelEn: t(160).default(''), labelAr: t(160).default(''), image: t(500).optional().nullable() })

export const SHOW_OPS = ['eq', 'neq', 'in', 'gte', 'lte', 'filled', 'empty'] as const
export const showIfSchema = z.object({ field: z.string().max(40), op: z.enum(SHOW_OPS), value: z.union([z.string().max(200), z.number(), z.array(z.string().max(60)).max(30)]).optional() })

export const fieldSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  type: z.enum(FIELD_TYPES),
  labelEn: t(300).default(''),
  labelAr: t(300).default(''),
  helpEn: t(500).optional().nullable(),
  helpAr: t(500).optional().nullable(),
  required: z.boolean().default(false),
  /** the step (page) it shows on, 1… (one or two questions a screen on a phone) */
  step: z.number().int().min(1).max(30).default(1),
  options: z.array(optionSchema).max(40).optional(),
  min: z.number().optional().nullable(),
  max: z.number().optional().nullable(),
  refKind: z.enum(REF_KINDS).optional().nullable(),
  /** REF: only these ids may be picked (empty = all active) */
  refIds: z.array(z.string().max(40)).max(200).optional(),
  /** CHILDREN: how many children at most */
  maxItems: z.number().int().min(1).max(8).optional(),
  /** CONSENT: the link to read (rules / policy page) */
  link: t(300).refine(isSafeFormLink, 'The link must start with https:// or / · اللينك لازم يبدأ بـ https:// أو /').optional().nullable(),
  /** only staff with this role see the answer (medical notes …) */
  sensitive: z.boolean().optional(),
  showIf: showIfSchema.optional().nullable(),
})
export type FormField = z.infer<typeof fieldSchema>
export type FormOption = z.infer<typeof optionSchema>

// ── settings ─────────────────────────────────────────────────────────────────

export const FORM_GOALS = ['INTEREST', 'REGISTER', 'EVENT', 'COMPETITION', 'SURVEY', 'CONTACT', 'SCHOLARSHIP', 'CONSENT', 'UPDATE', 'RENEWAL', 'MEETING', 'ORG', 'PRODUCT', 'JOB', 'DEMAND', 'NEWSLETTER', 'COMPLAINT', 'INTERNAL', 'OTHER'] as const
export type FormGoal = (typeof FORM_GOALS)[number]

/** NONE = the answer is kept only · AUTO_FAMILY = a family account by the mobile (made if new) · SIGNED_IN = families
 *  signed in only · STAFF = staff only */
export const ACCOUNT_MODES = ['NONE', 'AUTO_FAMILY', 'SIGNED_IN', 'STAFF'] as const
export type AccountMode = (typeof ACCOUNT_MODES)[number]

export const LINK_KINDS = ['TRACK', 'COURSE', 'LEVEL', 'GROUP', 'CAMPUS', 'PARTNER', 'RECORDED', 'EVENT'] as const
export const AUDIENCE_ROLES = ['PUBLIC', 'PARENT', 'STUDENT', 'TEACHER', 'STAFF'] as const

export const settingsSchema = z.object({
  goal: z.enum(FORM_GOALS).default('INTEREST'),
  account: z.enum(ACCOUNT_MODES).default('NONE'),
  /** who may open it */
  audience: z.array(z.enum(AUDIENCE_ROLES)).max(5).default(['PUBLIC']),
  /** what it is about (a course, a group, an event …) */
  link: z.object({ kind: z.enum(LINK_KINDS), id: z.string().max(40) }).nullable().default(null),
  opensAt: realDay().nullable().default(null),
  closesAt: realDay().nullable().default(null),
  /** stop after N answers (places) */
  maxResponses: z.number().int().min(1).max(100000).nullable().default(null),
  /** one answer per … (the second is refused) */
  onePer: z.enum(['NONE', 'PHONE', 'USER']).default('NONE'),
  theme: z.enum(['PARENTS', 'KIDS']).default('PARENTS'),
  thanksEn: t(600).default(''),
  thanksAr: t(600).default(''),
  /** the sender may change the answer by a link until this day */
  editUntil: realDay().nullable().default(null),
})
export type FormSettings = z.infer<typeof settingsSchema>

// ── actions (what happens after sending) ─────────────────────────────────────

export const ACTION_KINDS = [
  /** tell staff (by role in the form's place, or chosen people) */
  'NOTIFY',
  /** give the answer to a person (round robin among chosen people, or one person) */
  'ASSIGN',
  /** the answer waits for a manager's approval (status PENDING) */
  'APPROVAL',
  /** labels on the answer */
  'TAG',
  /** a message to the sender's family account (bell + Arabic), when there is one */
  'MESSAGE',
  /** 6-2: a message from a template (e-mail / WhatsApp / the bell) to the sender, with their name and answers */
  'SEND',
  /** events (owner 18/12): the event's booking form books the chosen children (settings.link = { kind: 'EVENT', id }) */
  'BOOK_EVENT',
] as const
export type ActionKind = (typeof ACTION_KINDS)[number]

export const actionSchema = z.object({
  kind: z.enum(ACTION_KINDS),
  roles: z.array(z.string().max(30)).max(10).optional(),
  userIds: z.array(z.string().max(40)).max(30).optional(),
  tags: z.array(t(40)).max(10).optional(),
  titleEn: t(160).optional(),
  titleAr: t(160).optional(),
  textEn: t(1000).optional(),
  textAr: t(1000).optional(),
  templateId: z.string().max(40).optional(),
})
export type FormAction = z.infer<typeof actionSchema>

export const formInputSchema = z.object({
  titleEn: t(160).min(1),
  titleAr: t(160).min(1),
  introEn: t(4000).optional().nullable(),
  introAr: t(4000).optional().nullable(),
  fields: z.array(fieldSchema).max(80),
  settings: settingsSchema,
  actions: z.array(actionSchema).max(15).default([]),
  campusId: z.string().max(40).nullable().optional(),
  template: z.string().max(30).optional(),
})
export type FormInput = z.infer<typeof formInputSchema>

// ── answers ──────────────────────────────────────────────────────────────────

export type ContactAnswer = { firstName?: string; lastName?: string; phone?: string; email?: string; relationship?: string }
export type ChildAnswer = { firstName?: string; lastName?: string; dob?: string; gender?: string; school?: string; memberId?: string; studentId?: string }
export type Answers = Record<string, unknown>

const filled = (v: unknown) => v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === '') && !(Array.isArray(v) && v.length === 0)

/** «show if» — a field hidden by its condition is neither required nor kept. */
export function isShown(f: FormField, answers: Answers): boolean {
  const c = f.showIf
  if (!c) return true
  const v = answers[c.field]
  switch (c.op) {
    case 'filled': return filled(v)
    case 'empty': return !filled(v)
    case 'eq': return Array.isArray(v) ? v.includes(String(c.value)) : String(v ?? '') === String(c.value ?? '')
    case 'neq': return Array.isArray(v) ? !v.includes(String(c.value)) : String(v ?? '') !== String(c.value ?? '')
    case 'in': return Array.isArray(c.value) && (Array.isArray(v) ? v.some((x) => (c.value as string[]).includes(String(x))) : (c.value as string[]).includes(String(v ?? '')))
    case 'gte': return Number(v) >= Number(c.value)
    case 'lte': return Number(v) <= Number(c.value)
  }
}

/** The steps of a form in order (a step with no shown field is skipped). */
export function stepsOf(fields: FormField[], answers: Answers = {}): number[] {
  return [...new Set(fields.filter((f) => isShown(f, answers)).map((f) => f.step))].sort((a, b) => a - b)
}

const DAY = { test: isRealDay }
/** Egyptian numbers are kept as 01…; others as +… (the same as family accounts, so the same family is found) */
export function canonPhone(raw: string): string | null {
  const n = normalizePhone(raw)
  if (!n) return null
  const m = n.match(/^\+20(1[0125]\d{8})$/)
  return m ? `0${m[1]}` : n
}
const msg = (en: string, ar: string) => `${en} · ${ar}`

/** Check one field's answer; returns the cleaned value or an error. */
export function checkField(f: FormField, raw: unknown): { value?: unknown; error?: string } {
  if (f.type === 'TEXT_BLOCK') return {}
  const empty = !filled(raw) || (f.type === 'CONSENT' && raw !== true) || (f.type === 'CONTACT' && !filled((raw as ContactAnswer | undefined)?.phone))
  if (empty) return f.required ? { error: msg('Required', 'مطلوب') } : {}
  switch (f.type) {
    case 'SHORT_TEXT': case 'LONG_TEXT': {
      const s = String(raw).trim()
      const max = f.type === 'SHORT_TEXT' ? 300 : 5000
      if (s.length > max) return { error: msg('Too long', 'طويل قوي') }
      return { value: s }
    }
    case 'PHONE': {
      const p = canonPhone(String(raw))
      return p ? { value: p } : { error: msg('Write a valid mobile number', 'اكتب رقم موبايل صحيح') }
    }
    case 'EMAIL': {
      const s = String(raw).trim().toLowerCase()
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) && s.length <= 160 ? { value: s } : { error: msg('Write a valid e-mail', 'اكتب إيميل صحيح') }
    }
    case 'NUMBER': case 'RATING': {
      const n = Number(String(raw).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))))
      if (!Number.isFinite(n)) return { error: msg('Write a number', 'اكتب رقم') }
      const min = f.type === 'RATING' ? 1 : f.min, max = f.type === 'RATING' ? 5 : f.max
      if (min != null && n < min) return { error: msg(`At least ${min}`, `أقل حاجة ${min}`) }
      if (max != null && n > max) return { error: msg(`At most ${max}`, `أكتر حاجة ${max}`) }
      return { value: n }
    }
    case 'DATE': return DAY.test(String(raw)) ? { value: String(raw) } : { error: msg('Pick a date', 'اختار تاريخ') }
    case 'YES_NO': return typeof raw === 'boolean' ? { value: raw } : { error: msg('Choose yes or no', 'اختار أيوه أو لأ') }
    case 'CONSENT': return { value: true }
    case 'SINGLE': case 'IMAGE_CHOICE': {
      const ok = (f.options ?? []).some((o) => o.id === raw)
      return ok ? { value: String(raw) } : { error: msg('Choose one of the choices', 'اختار من الاختيارات') }
    }
    case 'MULTI': {
      const arr = Array.isArray(raw) ? raw.map(String) : []
      const ids = new Set((f.options ?? []).map((o) => o.id))
      if (!arr.every((x) => ids.has(x))) return { error: msg('Choose from the choices', 'اختار من الاختيارات') }
      if (f.min != null && arr.length < f.min) return { error: msg(`Choose at least ${f.min}`, `اختار ${f.min} على الأقل`) }
      if (f.max != null && arr.length > f.max) return { error: msg(`Choose at most ${f.max}`, `اختار ${f.max} بالكتير`) }
      return { value: [...new Set(arr)] }
    }
    case 'REF': {
      const s = String(raw)
      if (f.refIds?.length && !f.refIds.includes(s)) return { error: msg('Choose from the list', 'اختار من القايمة') }
      return /^[A-Za-z0-9_-]{1,40}$/.test(s) ? { value: s } : { error: msg('Choose from the list', 'اختار من القايمة') }
    }
    case 'CONTACT': {
      const c = raw as ContactAnswer
      const phone = canonPhone(String(c.phone ?? ''))
      if (!phone) return { error: msg('Write a valid mobile number', 'اكتب رقم موبايل صحيح') }
      const first = String(c.firstName ?? '').trim()
      if (first.length < 2) return { error: msg('Write the name', 'اكتب الاسم') }
      const email = String(c.email ?? '').trim().toLowerCase()
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: msg('Write a valid e-mail', 'اكتب إيميل صحيح') }
      return { value: { firstName: first.slice(0, 60), lastName: String(c.lastName ?? '').trim().slice(0, 60), phone, email: email || undefined, relationship: String(c.relationship ?? '').trim().slice(0, 20) || undefined } }
    }
    case 'CHILDREN': {
      const list = (Array.isArray(raw) ? raw : []) as ChildAnswer[]
      if (list.length > (f.maxItems ?? 6)) return { error: msg('Too many children', 'عدد كبير قوي') }
      const out: ChildAnswer[] = []
      for (const ch of list) {
        if (ch.memberId || ch.studentId) { out.push({ memberId: ch.memberId, studentId: ch.studentId, firstName: String(ch.firstName ?? '').slice(0, 60) }); continue }
        const first = String(ch.firstName ?? '').trim()
        if (first.length < 2) return { error: msg('Write each child’s name', 'اكتب اسم كل طفل') }
        if (!DAY.test(String(ch.dob ?? ''))) return { error: msg('Write each child’s birth date', 'اكتب تاريخ ميلاد كل طفل') }
        if (ch.gender !== 'MALE' && ch.gender !== 'FEMALE') return { error: msg('Choose boy or girl', 'اختار ولد أو بنت') }
        out.push({ firstName: first.slice(0, 60), lastName: String(ch.lastName ?? '').trim().slice(0, 60), dob: ch.dob, gender: ch.gender, school: String(ch.school ?? '').trim().slice(0, 120) || undefined })
      }
      if (f.required && !out.length) return { error: msg('Add at least one child', 'ضيف طفل واحد على الأقل') }
      return { value: out }
    }
  }
  return {}
}

/** Check every shown field (hidden ones are dropped). `upToStep` checks only the steps so far (the «next» button). */
export function checkAnswers(fields: FormField[], answers: Answers, upToStep?: number): { ok: boolean; errors: Record<string, string>; clean: Answers } {
  const errors: Record<string, string> = {}
  const clean: Answers = {}
  for (const f of fields) {
    if (upToStep != null && f.step > upToStep) continue
    if (!isShown(f, answers)) continue
    const r = checkField(f, answers[f.id])
    if (r.error) errors[f.id] = r.error
    else if (r.value !== undefined) clean[f.id] = r.value
  }
  return { ok: !Object.keys(errors).length, errors, clean }
}

/** The person and the children in an answer (the first CONTACT / CHILDREN / PHONE / EMAIL fields). */
export function contactOf(fields: FormField[], clean: Answers): { name: string | null; phone: string | null; email: string | null; contact: ContactAnswer | null; children: ChildAnswer[] } {
  const c = fields.find((f) => f.type === 'CONTACT' && clean[f.id]) ? (clean[fields.find((f) => f.type === 'CONTACT' && clean[f.id])!.id] as ContactAnswer) : null
  const phoneField = fields.find((f) => f.type === 'PHONE' && clean[f.id])
  const emailField = fields.find((f) => f.type === 'EMAIL' && clean[f.id])
  const nameField = fields.find((f) => f.type === 'SHORT_TEXT' && /name|اسم/i.test(`${f.labelEn} ${f.labelAr}`) && clean[f.id])
  const kids = fields.find((f) => f.type === 'CHILDREN' && clean[f.id])
  const name = c ? `${c.firstName ?? ''} ${c.lastName ?? ''}`.trim() : nameField ? String(clean[nameField.id]) : null
  return {
    name: name || null,
    phone: c?.phone ?? (phoneField ? String(clean[phoneField.id]) : null),
    email: c?.email ?? (emailField ? String(clean[emailField.id]) : null),
    contact: c,
    children: kids ? (clean[kids.id] as ChildAnswer[]) : [],
  }
}

// ── open / closed ────────────────────────────────────────────────────────────

export type OpenState = { open: true } | { open: false; reason: 'DRAFT' | 'CLOSED' | 'NOT_YET' | 'ENDED' | 'FULL'; en: string; ar: string }

export function openState(status: string, s: FormSettings, today: string, answers: number): OpenState {
  if (status === 'DRAFT' || status === 'ARCHIVED') return { open: false, reason: 'DRAFT', en: 'This form is not published', ar: 'الفورم ده مش منشور' }
  if (status === 'CLOSED') return { open: false, reason: 'CLOSED', en: 'This form is closed', ar: 'الفورم ده اتقفل' }
  if (s.opensAt && today < s.opensAt) return { open: false, reason: 'NOT_YET', en: `Opens on ${s.opensAt}`, ar: `بيفتح يوم ${s.opensAt}` }
  if (s.closesAt && today > s.closesAt) return { open: false, reason: 'ENDED', en: 'The time to send it has ended', ar: 'معاد الإرسال خلص' }
  if (s.maxResponses != null && answers >= s.maxResponses) return { open: false, reason: 'FULL', en: 'All the places are taken', ar: 'الأماكن خلصت' }
  return { open: true }
}

/** Which account the form needs, by its goal (the builder's default — the manager may change it). */
export function defaultAccountFor(goal: FormGoal): AccountMode {
  if (['REGISTER', 'EVENT', 'COMPETITION', 'INTEREST', 'SCHOLARSHIP'].includes(goal)) return 'AUTO_FAMILY'
  if (['CONSENT', 'UPDATE', 'RENEWAL', 'MEETING'].includes(goal)) return 'SIGNED_IN'
  if (goal === 'INTERNAL') return 'STAFF'
  return 'NONE'
}

/** A link-safe name: latin letters, digits and dashes, ≤ 50; Arabic titles fall back to «form». */
export function slugify(title: string): string {
  const s = title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return s || 'form'
}

/** Where an answer came from, read from the link (?src= &c= &ref=). */
export function sourceOf(q: Record<string, string | undefined>): { source: string | null; campaign: string | null; ref: string | null } {
  const clip = (v?: string) => (v ? v.replace(/[^\w\-.:@]/g, '').slice(0, 60) || null : null)
  return { source: clip(q.src ?? q.utm_source), campaign: clip(q.c ?? q.utm_campaign), ref: clip(q.ref) }
}

/** What the public page may see (no actions, no internal settings). */
export function publicForm(f: { slug: string; titleEn: string; titleAr: string; introEn: string | null; introAr: string | null; fields: FormField[]; settings: FormSettings; version: number }) {
  return {
    slug: f.slug, titleEn: f.titleEn, titleAr: f.titleAr, introEn: f.introEn, introAr: f.introAr, version: f.version,
    fields: f.fields.map((x) => ({ ...x, sensitive: undefined })),
    theme: f.settings.theme, account: f.settings.account, thanksEn: f.settings.thanksEn, thanksAr: f.settings.thanksAr, goal: f.settings.goal,
  }
}
