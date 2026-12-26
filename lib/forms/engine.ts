/**
 * Item 6 batch 6-1 (owner 1/12): the forms engine — make / change / publish forms, open them for the public page, take an
 * answer (checks, the account the form's goal needs, the actions), list and handle answers, the numbers.
 * Pure rules: ./rules.ts · templates: ./templates.ts · short links: ./short-links.ts.
 */
import { createHash, randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyUsers } from '@/lib/notifications/events'
import { loadPlaces, type Places } from '@/lib/places/server'
import {
  checkAnswers, contactOf, formInputSchema, openState, publicForm, settingsSchema, slugify,
  type Answers, type ChildAnswer, type FormAction, type FormField, type FormInput, type FormSettings,
} from './rules'

type Who = { id: string; role: string }
export class FormError extends Error {
  constructor(public code: 'NOT_FOUND' | 'CLOSED' | 'INVALID' | 'SIGN_IN' | 'FORBIDDEN' | 'DUPLICATE' | 'STATE' | 'EVENT', message: string, public details?: unknown) { super(message) }
}
const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING']
const FAMILY_ROLES = ['PARENT', 'GUARDIAN']
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

const parse = (row: { fields: unknown; settings: unknown; actions: unknown }) => ({
  fields: (row.fields as FormField[]) ?? [],
  settings: settingsSchema.parse(row.settings ?? {}),
  actions: (row.actions as FormAction[]) ?? [],
})

/** The forms a person may see: company forms (no place) + the forms of their places. */
export async function formsWhere(user: Who) {
  const p: Places = await loadPlaces(user)
  return p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }] }
}

async function freeSlug(title: string) {
  const base = slugify(title)
  for (let i = 0; i < 6; i++) {
    const s = `${base}-${randomBytes(3).toString('hex')}`.slice(0, 60)
    if (!(await prisma.formDef.findUnique({ where: { slug: s }, select: { id: true } }))) return s
  }
  return `form-${randomBytes(6).toString('hex')}`
}

// ── make / change / publish ─────────────────────────────────────────────────

export async function listForms(user: Who, q: { status?: string } = {}) {
  const rows = await prisma.formDef.findMany({
    where: { AND: [await formsWhere(user), q.status ? { status: q.status } : { status: { not: 'ARCHIVED' } }] },
    orderBy: { updatedAt: 'desc' }, take: 300,
    select: { id: true, slug: true, template: true, titleEn: true, titleAr: true, status: true, version: true, campusId: true, settings: true, updatedAt: true, publishedAt: true },
  })
  const counts = await prisma.formResponse.groupBy({ by: ['formId', 'status'], where: { formId: { in: rows.map((r) => r.id) } }, _count: { _all: true } })
  return rows.map((r) => {
    const mine = counts.filter((c) => c.formId === r.id)
    return {
      ...r, settings: undefined, goal: settingsSchema.parse(r.settings ?? {}).goal,
      answers: mine.reduce((s, c) => s + c._count._all, 0),
      newAnswers: mine.filter((c) => c.status === 'NEW' || c.status === 'PENDING').reduce((s, c) => s + c._count._all, 0),
    }
  })
}

export async function getForm(user: Who, id: string) {
  const f = await prisma.formDef.findFirst({ where: { AND: [{ id }, await formsWhere(user)] } })
  if (!f) throw new FormError('NOT_FOUND', 'Form not found · الفورم مش موجود')
  return { ...f, ...parse(f) }
}

export async function createForm(user: Who, input: FormInput) {
  const v = formInputSchema.parse(input)
  const places = await loadPlaces(user)
  // a person limited to places makes forms for their own place
  const campusId = places.all ? (v.campusId ?? null) : (v.campusId && places.campusIds.includes(v.campusId) ? v.campusId : places.primary)
  return prisma.formDef.create({
    data: {
      slug: await freeSlug(v.titleEn || 'form'), template: v.template ?? 'CUSTOM', titleEn: v.titleEn, titleAr: v.titleAr,
      introEn: v.introEn ?? null, introAr: v.introAr ?? null, fields: v.fields as object[], settings: v.settings as object, actions: v.actions as object[],
      campusId, createdById: user.id, status: 'DRAFT',
    },
    select: { id: true, slug: true },
  })
}

export async function updateForm(user: Who, id: string, input: FormInput) {
  await getForm(user, id)
  const v = formInputSchema.parse(input)
  const ids = v.fields.map((f) => f.id)
  if (new Set(ids).size !== ids.length) throw new FormError('INVALID', 'Two questions have the same id · سؤالين ليهم نفس الرقم')
  const places = await loadPlaces(user)
  return prisma.formDef.update({
    where: { id },
    data: {
      titleEn: v.titleEn, titleAr: v.titleAr, introEn: v.introEn ?? null, introAr: v.introAr ?? null,
      fields: v.fields as object[], settings: v.settings as object, actions: v.actions as object[],
      ...(v.campusId !== undefined && (places.all || (v.campusId && places.campusIds.includes(v.campusId))) ? { campusId: v.campusId } : {}),
    },
    select: { id: true, status: true, version: true },
  })
}

/** Publish (or publish again after changes): a new version; answers keep the version they were given. */
export async function publishForm(user: Who, id: string) {
  const f = await getForm(user, id)
  if (!f.fields.some((x) => x.type !== 'TEXT_BLOCK')) throw new FormError('INVALID', 'Add at least one question · ضيف سؤال واحد على الأقل')
  const version = f.version + 1
  await prisma.$transaction([
    prisma.formVersion.create({ data: { formId: id, version, fields: f.fields as object[], settings: f.settings as object } }),
    prisma.formDef.update({ where: { id }, data: { version, status: 'PUBLISHED', publishedAt: new Date() } }),
  ])
  return { version }
}

export async function setFormStatus(user: Who, id: string, status: 'CLOSED' | 'PUBLISHED' | 'ARCHIVED') {
  const f = await getForm(user, id)
  if (status === 'PUBLISHED' && f.version === 0) throw new FormError('STATE', 'Publish it first · انشره الأول')
  return prisma.formDef.update({ where: { id }, data: { status }, select: { id: true, status: true } })
}

export async function duplicateForm(user: Who, id: string) {
  const f = await getForm(user, id)
  return createForm(user, { titleEn: `${f.titleEn} (copy)`, titleAr: `${f.titleAr} (نسخة)`, introEn: f.introEn, introAr: f.introAr, fields: f.fields, settings: f.settings, actions: f.actions, campusId: f.campusId, template: f.template })
}

// ── the public page ─────────────────────────────────────────────────────────

async function liveForm(slug: string) {
  const f = await prisma.formDef.findUnique({ where: { slug } })
  if (!f || f.version === 0) throw new FormError('NOT_FOUND', 'Form not found · الفورم مش موجود')
  // the public always gets the last PUBLISHED version (later draft changes stay unseen until published again)
  const v = await prisma.formVersion.findUnique({ where: { formId_version: { formId: f.id, version: f.version } } })
  const fields = (v?.fields as FormField[]) ?? (f.fields as FormField[])
  const settings = settingsSchema.parse(v?.settings ?? f.settings ?? {})
  return { row: f, fields, settings, actions: (f.actions as FormAction[]) ?? [] }
}

type Viewer = { userId: string; role: string } | null

function audienceOk(settings: FormSettings, viewer: Viewer): boolean {
  const a = settings.audience
  if (a.includes('PUBLIC')) return true
  if (!viewer) return false
  if (FAMILY_ROLES.includes(viewer.role) && a.includes('PARENT')) return true
  if (viewer.role === 'STUDENT' && a.includes('STUDENT')) return true
  if (viewer.role === 'TEACHER' && a.includes('TEACHER')) return true
  return STAFF_ROLES.includes(viewer.role) // staff may always open a form (to check it)
}

/** S127: a signed-in family never types its data again — the contact and the children come filled. */
async function prefillFor(viewer: Viewer) {
  if (!viewer || !FAMILY_ROLES.includes(viewer.role)) return null
  const g = await prisma.guardian.findUnique({
    where: { userId: viewer.userId },
    select: { id: true, firstName: true, lastName: true, phoneNumber: true, email: true, relationship: true,
      students: { where: { isActive: true }, select: { id: true, firstName: true, lastName: true, dateOfBirth: true, gender: true } },
      members: { where: { studentId: null }, select: { id: true, firstName: true, lastName: true, dateOfBirth: true, gender: true } } },
  })
  if (!g) return null
  return {
    contact: { firstName: g.firstName, lastName: g.lastName, phone: g.phoneNumber, email: g.email ?? undefined, relationship: g.relationship },
    children: [
      ...g.students.map((s) => ({ studentId: s.id, firstName: s.firstName, lastName: s.lastName, dob: s.dateOfBirth.toISOString().slice(0, 10), gender: s.gender })),
      ...g.members.map((m) => ({ memberId: m.id, firstName: m.firstName, lastName: m.lastName, dob: m.dateOfBirth.toISOString().slice(0, 10), gender: m.gender })),
    ],
  }
}

export async function openForm(slug: string, viewer: Viewer) {
  const { row, fields, settings } = await liveForm(slug)
  const count = settings.maxResponses != null ? await prisma.formResponse.count({ where: { formId: row.id, status: { not: 'REJECTED' } } }) : 0
  const state = openState(row.status, settings, cairoToday(), count)
  const needsSignIn = (settings.account === 'SIGNED_IN' || settings.account === 'STAFF' || !settings.audience.includes('PUBLIC')) && !viewer
  return {
    form: publicForm({ slug: row.slug, titleEn: row.titleEn, titleAr: row.titleAr, introEn: row.introEn, introAr: row.introAr, fields, settings, version: row.version }),
    // S133: a form of a partner's place carries its logo beside ours
    brand: await (await import('@/lib/partners/forms-brand')).formBrand(row.campusId),
    state, needsSignIn, allowed: audienceOk(settings, viewer),
    placesLeft: settings.maxResponses != null ? Math.max(0, settings.maxResponses - count) : null,
    prefill: await prefillFor(viewer),
  }
}

/** S126: a step of the form was reached (VIEW = opened). Light, never fails the page. */
export async function formEvent(slug: string, session: string, kind: 'VIEW' | 'STEP' | 'SUBMIT', step: number, source: string | null) {
  try {
    const f = await prisma.formDef.findUnique({ where: { slug }, select: { id: true } })
    if (!f || !/^[A-Za-z0-9_-]{8,40}$/.test(session)) return
    await prisma.formEvent.create({ data: { formId: f.id, session, kind, step: Math.max(0, Math.min(30, step | 0)), source } })
  } catch { /* the numbers never break the form */ }
}

// ── an answer ───────────────────────────────────────────────────────────────

type SubmitCtx = { viewer: Viewer; ip: string | null; userAgent: string | null; source: string | null; campaign: string | null; ref: string | null; visitId: string | null; origin?: string; lang?: 'en' | 'ar' }

/** The family account the form's goal needs: the signed-in family, or found / made by the mobile (+ the new children). */
async function familyFor(settings: FormSettings, viewer: Viewer, contact: ReturnType<typeof contactOf>, formOwner: string | null, campusId: string | null) {
  if (settings.account === 'NONE' || settings.account === 'STAFF') return { guardianId: null, setupPath: null as string | null, people: [] as { memberId?: string; studentId?: string; name: string }[] }
  let guardianId: string | null = null
  let setupPath: string | null = null
  // hunt 18/12: a visitor NOT signed in who types a mobile that already has an account may be anyone — the answer is
  // filed under that family (staff see it) but never ADDS children to it; only children already there are matched
  let strangerOnOld = false
  if (viewer && FAMILY_ROLES.includes(viewer.role)) {
    guardianId = (await prisma.guardian.findUnique({ where: { userId: viewer.userId }, select: { id: true } }))?.id ?? null
  }
  if (!guardianId && settings.account === 'SIGNED_IN') throw new FormError('SIGN_IN', 'Sign in to send this form · ادخل بحسابك علشان تبعت الفورم ده')
  if (!guardianId && contact.phone) {
    const { accountByPhone, staffCreateAccount } = await import('@/lib/accounts/engine')
    const old = await accountByPhone(contact.phone)
    if (old) { guardianId = old.id; strangerOnOld = true }
    else {
      const owner = formOwner ?? (await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } }))?.id
      if (owner) {
        const made = await staffCreateAccount(owner, {
          who: 'PARENT', firstName: contact.contact?.firstName || contact.name?.split(' ')[0] || 'Parent', lastName: contact.contact?.lastName || '-',
          phone: contact.phone, email: contact.email ?? undefined, relationship: contact.contact?.relationship ?? null, members: [],
        } as never)
        guardianId = made.guardianId
        setupPath = made.path
      }
    }
  }
  if (!guardianId) return { guardianId: null, setupPath, people: [], stranger: false }
  // the children: the chosen ones of the family, and the new ones become family members (never twice)
  const people: { memberId?: string; studentId?: string; name: string }[] = []
  const existing = await prisma.familyMember.findMany({ where: { guardianId }, select: { id: true, firstName: true, dateOfBirth: true, studentId: true } })
  const own = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } } }, select: { id: true, firstName: true } })
  const { sameChild, askBirthDate } = await import('@/lib/accounts/same-child')
  const { familyOf } = await import('@/lib/accounts/engine')
  let family = await familyOf(guardianId)
  for (const ch of contact.children as ChildAnswer[]) {
    if (ch.studentId && own.some((s) => s.id === ch.studentId)) { people.push({ studentId: ch.studentId, name: own.find((s) => s.id === ch.studentId)!.firstName }); continue }
    if (ch.memberId && existing.some((m) => m.id === ch.memberId)) { people.push({ memberId: ch.memberId, name: existing.find((m) => m.id === ch.memberId)!.firstName }); continue }
    if (!ch.dob || !ch.gender || !ch.firstName) continue
    // S1391: the same first name in this family = the same child (students too); another birth date is checked by the office
    const same = sameChild(family, { firstName: ch.firstName, dob: ch.dob })
    if (same) {
      people.push({ memberId: same.person.memberId ?? undefined, studentId: same.person.studentId ?? undefined, name: same.person.firstName })
      if (same.doubt) await askBirthDate(guardianId, same.person, ch.dob, campusId)
      continue
    }
    if (strangerOnOld) continue
    const m = await prisma.familyMember.create({ data: { guardianId, firstName: ch.firstName, lastName: ch.lastName || contact.contact?.lastName || '-', dateOfBirth: new Date(`${ch.dob}T00:00:00Z`), gender: ch.gender, school: ch.school ?? null }, select: { id: true } })
    people.push({ memberId: m.id, name: ch.firstName })
    family = await familyOf(guardianId) // the same child written twice in one form
  }
  return { guardianId, setupPath, people, stranger: strangerOnOld }
}

/** The staff of the form's place (or all) with these roles. */
async function staffOf(campusId: string | null, roles: string[]) {
  const rows = await prisma.user.findMany({ where: { isActive: true, role: { in: roles as never[] } }, select: { id: true, role: true, admin: { select: { campusId: true } } } as never })
  return (rows as unknown as { id: string; role: string; admin?: { campusId: string | null } | null }[])
    .filter((u) => !campusId || u.role === 'SUPER_ADMIN' || u.role === 'ADMIN' || !u.admin?.campusId || u.admin.campusId === campusId)
    .map((u) => u.id)
}

async function runActions(form: { id: string; titleEn: string; titleAr: string; campusId: string | null }, actions: FormAction[], r: { id: string; name: string | null; phone: string | null; email?: string | null; guardianUserId: string | null; children?: string[]; origin?: string; lang?: 'en' | 'ar' }) {
  let assignedToId: string | null = null
  let status = 'NEW'
  const tags: string[] = []
  for (const a of actions) {
    try {
      if (a.kind === 'APPROVAL') status = 'PENDING'
      if (a.kind === 'TAG') tags.push(...(a.tags ?? []))
      if (a.kind === 'ASSIGN') {
        const picked = a.userIds?.length ? await (await import('@/lib/users/active')).activeUserIds(a.userIds) : [] // S1325
        const pool = picked.length ? picked : await staffOf(form.campusId, a.roles?.length ? a.roles : ['SECRETARY', 'BRANCH_MANAGER'])
        if (pool.length) {
          // round robin: the person with the fewest open answers of this form
          const load = await prisma.formResponse.groupBy({ by: ['assignedToId'], where: { formId: form.id, assignedToId: { in: pool }, status: { in: ['NEW', 'PENDING', 'REVIEWED'] } }, _count: { _all: true } })
          assignedToId = [...pool].sort((x, y) => (load.find((l) => l.assignedToId === x)?._count._all ?? 0) - (load.find((l) => l.assignedToId === y)?._count._all ?? 0))[0]
        }
      }
    } catch (e) { console.warn('[FORM_ACTION]', a.kind, e) }
  }
  await prisma.formResponse.update({ where: { id: r.id }, data: { status, assignedToId, tags: tags.length ? tags : undefined } })
  for (const a of actions) {
    try {
      if (a.kind === 'NOTIFY') {
        const ids = [...(a.userIds ?? []), ...(await staffOf(form.campusId, a.roles?.length ? a.roles : ['ADMIN', 'BRANCH_MANAGER'])), ...(assignedToId ? [assignedToId] : [])]
        const who = [r.name, r.phone].filter(Boolean).join(' · ')
        await notifyUsers(ids, 'FORM_RESPONSE', {
          title: `New answer: ${form.titleEn}`, message: who || 'A new answer', titleAr: `رد جديد: ${form.titleAr}`, messageAr: who || 'رد جديد', relatedId: form.id,
        })
      }
      if (a.kind === 'SEND' && a.templateId) {
        const { sendTemplate } = await import('@/lib/messages/engine')
        const lang = r.lang ?? 'ar'
        await sendTemplate(a.templateId, { userId: r.guardianUserId, phone: r.phone, email: r.email ?? null, lang },
          { parent: r.name?.split(' ')[0] ?? '', child: (r.children ?? []).join(lang === 'ar' ? ' و' : ' & '), form: lang === 'ar' ? form.titleAr : form.titleEn },
          { relatedType: 'FORM_RESPONSE', relatedId: r.id, origin: r.origin })
      }
      if (a.kind === 'MESSAGE' && r.guardianUserId) {
        await notifyUsers([r.guardianUserId], 'FORM_MESSAGE', {
          title: a.titleEn || form.titleEn, message: a.textEn || 'We got your answer. Thank you!', titleAr: a.titleAr || form.titleAr, messageAr: a.textAr || 'وصلنا ردك. شكرًا!', relatedId: form.id,
        })
      }
    } catch (e) { console.warn('[FORM_ACTION]', a.kind, e) }
  }
  return { status, assignedToId, tags }
}

export async function submitForm(slug: string, body: { answers: Answers; version?: number }, ctx: SubmitCtx) {
  // S1328: the limits (most answers, once per mobile / account) are counted then written — one answer at a time per form
  const { withNamedLock } = await import('@/lib/db/named-lock')
  return withNamedLock(`form:${slug}`, () => submitFormNow(slug, body, ctx), () => { throw new FormError('STATE', 'Busy, send again in a moment · فيه ضغط، ابعت تاني كمان شوية') })
}

async function submitFormNow(slug: string, body: { answers: Answers; version?: number }, ctx: SubmitCtx) {
  const { row, fields, settings, actions } = await liveForm(slug)
  const count = settings.maxResponses != null ? await prisma.formResponse.count({ where: { formId: row.id, status: { not: 'REJECTED' } } }) : 0
  const state = openState(row.status, settings, cairoToday(), count)
  if (state.open === false) throw new FormError('CLOSED', `${state.en} · ${state.ar}`)
  if (!audienceOk(settings, ctx.viewer)) throw new FormError(ctx.viewer ? 'FORBIDDEN' : 'SIGN_IN', ctx.viewer ? 'This form is not for your account · الفورم ده مش لحسابك' : 'Sign in to send this form · ادخل بحسابك علشان تبعت الفورم ده')
  if (settings.account === 'STAFF' && !(ctx.viewer && (STAFF_ROLES.includes(ctx.viewer.role) || ctx.viewer.role === 'SUPER_ADMIN' || ctx.viewer.role === 'TEACHER'))) throw new FormError('FORBIDDEN', 'For TechNova staff only · للموظفين بس')
  const checked = checkAnswers(fields, body.answers ?? {})
  if (!checked.ok) throw new FormError('INVALID', 'Some answers need fixing · فيه إجابات محتاجة تتظبط', checked.errors)
  const contact = contactOf(fields, checked.clean)
  if (settings.onePer === 'PHONE' && contact.phone && (await prisma.formResponse.findFirst({ where: { formId: row.id, phone: contact.phone, status: { not: 'REJECTED' } }, select: { id: true } }))) {
    throw new FormError('DUPLICATE', 'This mobile already sent this form · الموبايل ده بعت الفورم ده قبل كده')
  }
  if (settings.onePer === 'USER' && ctx.viewer && (await prisma.formResponse.findFirst({ where: { formId: row.id, userId: ctx.viewer.userId, status: { not: 'REJECTED' } }, select: { id: true } }))) {
    throw new FormError('DUPLICATE', 'You already sent this form · انت بعت الفورم ده قبل كده')
  }
  const fam = await familyFor(settings, ctx.viewer, contact, row.createdById, row.campusId)
  const editToken = settings.editUntil ? randomBytes(18).toString('base64url') : null
  const saved = await prisma.formResponse.create({
    data: {
      formId: row.id, version: row.version, answers: checked.clean as object, name: contact.name, phone: contact.phone, email: contact.email,
      userId: ctx.viewer?.userId ?? null, guardianId: fam.guardianId, people: fam.people.length ? fam.people : undefined,
      source: ctx.source, campaign: ctx.campaign, ref: ctx.ref, visitId: ctx.visitId, ip: ctx.ip, userAgent: ctx.userAgent?.slice(0, 300) ?? null,
      editTokenHash: editToken ? sha(editToken) : null,
    },
    select: { id: true },
  })
  const guardianUserId = fam.guardianId ? (await prisma.guardian.findUnique({ where: { id: fam.guardianId }, select: { userId: true } }))?.userId ?? null : null
  // S123: a ticked «news and offers» box (a consent question whose id starts with «marketing») is a yes for this mobile / e-mail
  try {
    const yes = fields.some((f) => f.type === 'CONSENT' && f.id.startsWith('marketing') && checked.clean[f.id] === true)
    if (yes) {
      const { setConsent } = await import('@/lib/messages/engine')
      if (contact.phone) await setConsent(contact.phone, 'YES', `FORM:${row.slug}`)
      if (contact.email) await setConsent(contact.email, 'YES', `FORM:${row.slug}`)
    }
  } catch (e) { console.warn('[FORM_CONSENT]', e) }
  // events (owner 18/12): the event's booking form books the children it names; a refusal (full, age …) rejects the answer
  let eventBooking: { ticket: string; status: string; total: number; slug: string } | null = null
  if (actions.some((a) => a.kind === 'BOOK_EVENT') && settings.link?.kind === 'EVENT') {
    try {
      // a known mobile, not signed in, a child the account does not have: say the real reason
      if (fam.stranger && !fam.people.length && contact.children.length) throw new FormError('SIGN_IN', 'This mobile has an account. Sign in and add the new child, then book · الموبايل ده ليه حساب عندنا. ادخل بحسابك وضيف الطفل الجديد، وبعدها احجز')
      if (!fam.guardianId || !fam.people.length) throw new FormError('EVENT', 'Add the children who are coming · ضيف الأطفال اللي جايين')
      const { book } = await import('@/lib/events/engine')
      const adultsField = fields.find((f) => f.type === 'NUMBER' && f.id === 'adults')
      const photos = fields.find((f) => f.type === 'CONSENT' && f.id === 'photos')
      const terms = fields.find((f) => f.type === 'CONSENT' && f.id === 'terms')
      // batch 5: a camp's days (for every child of this answer), a trip's permission, the address of the tools box
      const said = (id: string) => (fields.some((f) => f.id === id) ? checked.clean[id] : undefined)
      const days = Array.isArray(said('days')) ? (said('days') as string[]) : null
      const text = (id: string) => (typeof said(id) === 'string' ? (said(id) as string) : null)
      const b = await book({
        eventId: settings.link.id, guardianId: fam.guardianId, people: fam.people.map((p) => ({ memberId: p.memberId ?? null, studentId: p.studentId ?? null, name: p.name, days })),
        permission: said('permission') === true ? { name: contact.name ?? null, emergency: text('emergency') ?? '' } : null, shipping: text('address') ? { address: text('address')!, phone: null } : null,
        adults: adultsField ? Number(checked.clean[adultsField.id] ?? 0) || 0 : 0, source: ctx.viewer ? 'FAMILY' : 'FORM', channel: ctx.source ?? null,
        photoConsent: photos ? checked.clean[photos.id] === true : null, termsAccepted: terms ? checked.clean[terms.id] === true : true, partnerOk: fields.some((f) => f.id === 'sponsor') ? said('sponsor') === true : null, byUserId: ctx.viewer?.userId ?? null,
        // hunt 18/12: someone not signed in who typed a mobile that already has an account never spends that family's wallet
        noWallet: 'stranger' in fam && fam.stranger === true,
      })
      eventBooking = { ticket: b.ticket, status: b.status, total: b.total, slug: b.slug }
    } catch (e) {
      await prisma.formResponse.update({ where: { id: saved.id }, data: { status: 'REJECTED', tags: ['EVENT_REFUSED'] } })
      if (e instanceof FormError) throw e
      throw new FormError('EVENT', e instanceof Error ? e.message : 'The booking failed · الحجز ما اتمش')
    }
  }
  await (await import('@/lib/partners/forms-brand')).tellPartnerOfAnswer({ id: row.id, titleEn: row.titleEn, titleAr: row.titleAr, campusId: row.campusId }) // S133
  const done = await runActions({ id: row.id, titleEn: row.titleEn, titleAr: row.titleAr, campusId: row.campusId }, actions, {
    id: saved.id, name: contact.name, phone: contact.phone, email: contact.email, guardianUserId,
    children: (contact.children as ChildAnswer[]).map((c) => c.firstName ?? '').filter(Boolean), origin: ctx.origin, lang: ctx.lang,
  })
  // 6-4: every form a family / school / anyone outside sends opens (or updates) their CRM file — never staff-only forms
  if (settings.account !== 'STAFF' && contact.phone) {
    try {
      const { touchContact } = await import('@/lib/crm/engine')
      await touchContact({ kind: 'FAMILY', name: contact.name, phone: contact.phone, email: contact.email, guardianId: fam.guardianId, campusId: row.campusId, source: ctx.source ?? `FORM:${row.slug}`, campaign: ctx.campaign ?? null, children: (contact.children as ChildAnswer[]).map((c) => ({ firstName: c.firstName ?? undefined })), event: { kind: 'FORM', refType: 'FORM_RESPONSE', refId: saved.id, note: row.titleAr || row.titleEn } })
    } catch (e) { console.warn('[FORM_CRM]', e) }
  }
  // security (owner question 1/12): the password link is NEVER shown on the page — whoever typed the mobile may not own it.
  // The family gets it from staff (WhatsApp / the family accounts page) or, later, by a code sent to that mobile (6-2).
  return { id: saved.id, status: done.status, thanksEn: settings.thanksEn, thanksAr: settings.thanksAr, newAccount: !!fam.setupPath, editToken, eventBooking }
}

// ── answers for staff ───────────────────────────────────────────────────────

/** The names behind «from the system» answers (the answer keeps the id; staff and Excel see the name). */
export async function refNames(fields: FormField[], answers: Answers[]): Promise<Record<string, string>> {
  const by: Record<string, Set<string>> = {}
  for (const f of fields.filter((x) => x.type === 'REF' && x.refKind)) for (const a of answers) if (typeof a[f.id] === 'string') (by[f.refKind!] ??= new Set()).add(a[f.id] as string)
  const out: Record<string, string> = {}
  const ids = (k: string) => [...(by[k] ?? [])]
  if (ids('TRACK').length) for (const x of await prisma.track.findMany({ where: { id: { in: ids('TRACK') } }, select: { id: true, name: true } })) out[x.id] = x.name
  if (ids('COURSE').length) for (const x of await prisma.academicSubject.findMany({ where: { id: { in: ids('COURSE') } }, select: { id: true, name: true } })) out[x.id] = x.name
  if (ids('LEVEL').length) for (const x of await prisma.level.findMany({ where: { id: { in: ids('LEVEL') } }, select: { id: true, name: true, subject: { select: { name: true } } } })) out[x.id] = `${x.subject.name} · ${x.name}`
  if (ids('CAMPUS').length) for (const x of await prisma.campus.findMany({ where: { id: { in: ids('CAMPUS') } }, select: { id: true, name: true } })) out[x.id] = x.name
  if (ids('GROUP').length) for (const x of await prisma.classSection.findMany({ where: { id: { in: ids('GROUP') } }, select: { id: true, className: true, sectionName: true } })) out[x.id] = `${x.className} ${x.sectionName}`.trim()
  return out
}


export async function listResponses(user: Who, formId: string, q: { status?: string; q?: string; mine?: boolean; take?: number; skip?: number }) {
  const f = await getForm(user, formId)
  const where = {
    formId,
    ...(q.status ? { status: q.status } : {}),
    ...(q.mine ? { assignedToId: user.id } : {}),
    ...(q.q ? { OR: [{ name: { contains: q.q } }, { phone: { contains: q.q } }, { email: { contains: q.q } }] } : {}),
  }
  const [rows, total] = await Promise.all([
    prisma.formResponse.findMany({ where, orderBy: { createdAt: 'desc' }, take: Math.min(200, q.take ?? 50), skip: q.skip ?? 0 }),
    prisma.formResponse.count({ where }),
  ])
  // sensitive answers only for managers
  const seesSensitive = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'].includes(user.role)
  const hidden = seesSensitive ? [] : f.fields.filter((x) => x.sensitive).map((x) => x.id)
  const people = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.assignedToId).filter((x): x is string => !!x))] } }, select: { id: true, displayName: true, email: true } })
  return {
    form: { id: f.id, titleEn: f.titleEn, titleAr: f.titleAr, fields: f.fields, status: f.status, version: f.version, slug: f.slug },
    total,
    refNames: await refNames(f.fields, rows.map((r) => (r.answers as Answers) ?? {})),
    rows: rows.map((r) => ({
      ...r, editTokenHash: undefined, ip: undefined, userAgent: undefined,
      answers: Object.fromEntries(Object.entries((r.answers as Answers) ?? {}).map(([k, v]) => [k, hidden.includes(k) ? '•••' : v])),
      assignedTo: people.find((p) => p.id === r.assignedToId)?.displayName ?? null,
    })),
  }
}

export async function updateResponse(user: Who, formId: string, id: string, patch: { status?: string; note?: string | null; assignedToId?: string | null; tags?: string[] }) {
  await getForm(user, formId)
  const r = await prisma.formResponse.findFirst({ where: { id, formId }, select: { id: true, status: true } })
  if (!r) throw new FormError('NOT_FOUND', 'Answer not found · الرد مش موجود')
  const deciding = patch.status === 'ACCEPTED' || patch.status === 'REJECTED'
  return prisma.formResponse.update({
    where: { id },
    data: {
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.note !== undefined ? { note: patch.note } : {}),
      ...(patch.assignedToId !== undefined ? { assignedToId: patch.assignedToId } : {}),
      ...(patch.tags ? { tags: patch.tags } : {}),
      ...(deciding ? { decidedById: user.id, decidedAt: new Date() } : {}),
    },
    select: { id: true, status: true },
  })
}

/** The numbers of one form: opened, started, sent, where people stop, where they came from. */
export async function formStats(user: Who, formId: string) {
  const f = await getForm(user, formId)
  const [views, sessions, perStep, bySource, byStatus] = await Promise.all([
    prisma.formEvent.count({ where: { formId, kind: 'VIEW' } }),
    prisma.formEvent.groupBy({ by: ['session'], where: { formId }, _max: { step: true } }),
    prisma.formEvent.groupBy({ by: ['step'], where: { formId, kind: 'STEP' }, _count: { _all: true } }),
    prisma.formResponse.groupBy({ by: ['source'], where: { formId }, _count: { _all: true } }),
    prisma.formResponse.groupBy({ by: ['status'], where: { formId }, _count: { _all: true } }),
  ])
  const sent = byStatus.reduce((s, x) => s + x._count._all, 0)
  return {
    views, visitors: sessions.length, sent,
    rate: sessions.length ? Math.round((sent / sessions.length) * 100) : null,
    steps: perStep.map((s) => ({ step: s.step, reached: s._count._all })).sort((a, b) => a.step - b.step),
    sources: bySource.map((s) => ({ source: s.source ?? 'direct', count: s._count._all })).sort((a, b) => b.count - a.count),
    statuses: Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])),
    fields: f.fields.filter((x) => ['SINGLE', 'MULTI', 'IMAGE_CHOICE', 'YES_NO', 'RATING'].includes(x.type)).map((x) => ({ id: x.id, labelEn: x.labelEn, labelAr: x.labelAr, type: x.type, options: x.options ?? [] })),
  }
}

/** Counts per choice for the choice questions (the form's report). */
export async function choiceCounts(user: Who, formId: string) {
  const f = await getForm(user, formId)
  const rows = await prisma.formResponse.findMany({ where: { formId, status: { not: 'REJECTED' } }, select: { answers: true }, take: 5000 })
  const out: Record<string, Record<string, number>> = {}
  for (const fl of f.fields.filter((x) => ['SINGLE', 'MULTI', 'IMAGE_CHOICE', 'YES_NO', 'RATING'].includes(x.type))) {
    const c: Record<string, number> = {}
    for (const r of rows) {
      const v = (r.answers as Answers)[fl.id]
      for (const k of Array.isArray(v) ? v : v === undefined ? [] : [v]) c[String(k)] = (c[String(k)] ?? 0) + 1
    }
    out[fl.id] = c
  }
  return out
}

/** «Your work today»: answers waiting (new or for approval) in the forms a person sees. */
export async function openAnswersCount(user: Who) {
  const forms = await prisma.formDef.findMany({ where: await formsWhere(user), select: { id: true } })
  return prisma.formResponse.count({ where: { formId: { in: forms.map((f) => f.id) }, status: { in: ['NEW', 'PENDING'] } } })
}

// ── choices from the system (REF questions) ─────────────────────────────────

/** The choices of a REF question on the public page: names only, active ones (or only the chosen ids). */
export async function refOptions(slug: string, fieldId: string) {
  const { fields } = await liveForm(slug)
  const f = fields.find((x) => x.id === fieldId && x.type === 'REF')
  if (!f?.refKind) throw new FormError('NOT_FOUND', 'Question not found · السؤال مش موجود')
  const only = f.refIds?.length ? { id: { in: f.refIds } } : {}
  switch (f.refKind) {
    case 'TRACK': return (await prisma.track.findMany({ where: { isActive: true, ...only }, select: { id: true, name: true }, orderBy: { name: 'asc' } })).map((x) => ({ id: x.id, name: x.name }))
    case 'COURSE': return (await prisma.academicSubject.findMany({ where: { isActive: true, ...only }, select: { id: true, name: true }, orderBy: { name: 'asc' } })).map((x) => ({ id: x.id, name: x.name }))
    case 'LEVEL': return (await prisma.level.findMany({ where: { isActive: true, ...only }, select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] })).map((x) => ({ id: x.id, name: `${x.subject.name} · ${x.name}` }))
    case 'CAMPUS': return (await prisma.campus.findMany({ where: { isActive: true, ...only }, select: { id: true, name: true }, orderBy: { name: 'asc' } })).map((x) => ({ id: x.id, name: x.name }))
    case 'GROUP': return (await prisma.classSection.findMany({ where: { status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' }, ...only } as never, /* security review 2 (9/12): a recorded-course group is named after its one student — never on a public form */ select: { id: true, className: true, sectionName: true }, orderBy: { className: 'asc' }, take: 200 })).map((x) => ({ id: x.id, name: `${x.className} ${x.sectionName}`.trim() }))
  }
}
