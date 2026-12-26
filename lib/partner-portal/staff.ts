/**
 * Partners B1: OUR side — add a body in 3 steps, its programmes, the check before the start, the accounts of its people
 * (password chosen from a one-time link, never typed by us), sponsored seats, «the portal is asleep» (S803).
 * Callers check the permission (partners:*); this file checks that things belong to the partner they are asked for.
 */
import { isRealDay } from '@/lib/validation/day'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { createHash, randomBytes } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { applyStep, asPlan, cleanPlan, levelAllowed, levelFor } from '@/lib/partners/programme-plan'
import { canonicalPhone } from '@/lib/accounts/engine'
import { phoneVariants } from '@/lib/portal-login'
import { notifyUsers } from '@/lib/notifications/events'
import { savePartner, addPlace } from '@/lib/partners/engine'
import {
  CATEGORY_LABELS, checkStates, cleanCoops, cleanSwitches, coopOfShape, isPartnerRole, isShape, isPayer, groupFlags, portalAsleep, shapeIsIntensive, sleepAlertDue, SLEEP_DAYS,
  type Category, type Coop, type PartnerRole, type Shape,
} from './rules'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const LINK_DAYS = 7
type Fail = { ok: false; code: 'NOT_FOUND' | 'INVALID' | 'CONFLICT'; message: string }
type Outcome<T = unknown> = { ok: true; value: T } | Fail
const bad = (message: string, code: Fail['code'] = 'INVALID'): Fail => ({ ok: false, code, message })
const why = (r: { ok: boolean }) => (r as Fail).message
const clip = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n)

// ── facts & check before the start ───────────────────────────────────────────
export async function setupState(partnerId: string) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { coops: true, setupRequired: true } })
  if (!p) return null
  const [contracts, deals, places, programmes, managers, ticks] = await Promise.all([
    prisma.partnerContract.count({ where: { partnerId } }),
    // a live package (packages batch) also counts as «the money deal is written»
    prisma.partnerDeal.count({ where: { partnerId } }).then(async (n) => n + (await prisma.partnerPackage.count({ where: { partnerId, status: 'ACCEPTED' } }))),
    prisma.campus.count({ where: { partnerId } }),
    prisma.partnerProgramme.count({ where: { partnerId, isActive: true } }),
    prisma.user.count({ where: { partnerId, role: 'PARTNER', partnerRole: 'MANAGER', isActive: true } }),
    prisma.partnerSetupCheck.findMany({ where: { partnerId, done: true, key: { not: { startsWith: 'W:' } } }, select: { key: true } }),
  ])
  const state = checkStates(cleanCoops(p.coops), { contracts, deals, places, programmes, managers }, new Set(ticks.map((t) => t.key)))
  return { ...state, required: p.setupRequired }
}

export async function tickSetup(userId: string, partnerId: string, key: string, done: boolean): Promise<Outcome> {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { coops: true } })
  if (!p) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const state = checkStates(cleanCoops(p.coops), { contracts: 0, deals: 0, places: 0, programmes: 0, managers: 0 }, new Set())
  const row = state.rows.find((r) => r.key === key)
  if (!row) return bad('Unknown check · الفحص ده مش موجود')
  if (row.auto) return bad('This check is filled by the system · الفحص ده السيستم بيملاه لوحده')
  await prisma.partnerSetupCheck.upsert({
    where: { partnerId_key: { partnerId, key } },
    create: { partnerId, key, done, doneById: done ? userId : null, doneAt: done ? new Date() : null },
    update: { done, doneById: done ? userId : null, doneAt: done ? new Date() : null },
  })
  return { ok: true, value: null }
}

/** A group cannot be opened at the place of a NEW partner until its check is finished (old partners are not held). */
export async function groupOpenProblem(campusId: string | null | undefined): Promise<{ en: string; ar: string } | null> {
  if (!campusId) return null
  const c = await prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true, partner: { select: { setupRequired: true, name: true } } } })
  if (!c?.partnerId || !c.partner?.setupRequired) return null
  const st = await setupState(c.partnerId)
  if (!st || st.ready) return null
  const left = st.rows.filter((r) => !r.done).map((r) => r.ar).join('، ')
  return { en: `Finish the check before the start for ${c.partner.name} first`, ar: `كمّل «الفحص قبل البداية» بتاع ${c.partner.name} الأول: ${left}` }
}

// ── programmes ───────────────────────────────────────────────────────────────
export interface ProgrammeInput { name?: unknown; shape?: unknown; trainerRule?: unknown; maxPerTrainer?: unknown; notes?: unknown; isActive?: unknown; payer?: unknown; familyMessages?: unknown; plan?: unknown }
export async function listProgrammes(partnerId: string) {
  const rows = await prisma.partnerProgramme.findMany({ where: { partnerId }, orderBy: { createdAt: 'asc' } })
  const places = (await prisma.campus.findMany({ where: { partnerId }, select: { id: true } })).map((c) => c.id)
  const groups = await prisma.classSection.findMany({ where: { campusId: { in: places }, status: 'ACTIVE', kind: { not: 'RECORDED' } }, orderBy: { className: 'asc' }, select: { id: true, className: true, sectionName: true, programmeId: true, intensive: true, programmeGrade: true, levelId: true, level: { select: { name: true, subject: { select: { name: true } } } } } })
  // S1131: the levels a plan may use (this partner's places), with the course name
  const levels = await prisma.level.findMany({ where: { isActive: true }, orderBy: [{ subject: { name: 'asc' } }, { order: 'asc' }], select: { id: true, name: true, subject: { select: { name: true } } } })
  return {
    programmes: rows.map((r) => ({ ...r, plan: asPlan(r.plan) })),
    groups: groups.map((g) => ({ id: g.id, name: `${g.className} ${g.sectionName ?? ''}`.trim(), programmeId: g.programmeId, intensive: g.intensive, grade: g.programmeGrade, levelId: g.levelId, level: g.level ? `${g.level.subject?.name ?? ''} — ${g.level.name}` : null })),
    levels: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })),
  }
}

export async function saveProgramme(userId: string, partnerId: string, id: string | null, input: ProgrammeInput): Promise<Outcome<{ id: string }>> {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { coops: true } })
  if (!p) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const name = clip(input.name, 120)
  if (name.length < 2) return bad('Write the programme name · اكتب اسم البرنامج')
  if (!isShape(input.shape)) return bad('Choose the shape of the programme · اختار شكل البرنامج')
  const shape: Shape = input.shape
  const max = Number(input.maxPerTrainer)
  // 16/12: an edit that does not send a field keeps it (changing «who pays» used to wipe the trainer rule / limit / notes)
  const data = {
    name, shape, coop: coopOfShape(shape, cleanCoops(p.coops)),
    ...((!id || input.trainerRule !== undefined) && { trainerRule: input.trainerRule === 'FEMALE' || input.trainerRule === 'MALE' ? input.trainerRule : 'ANY' }),
    ...((!id || input.maxPerTrainer !== undefined) && { maxPerTrainer: Number.isFinite(max) && max >= 1 && max <= 200 ? Math.round(max) : null }),
    ...((!id || input.notes !== undefined) && { notes: clip(input.notes, 2000) || null }),
    ...(typeof input.isActive === 'boolean' && { isActive: input.isActive }),
    // ش1 (16/12): who pays + the automatic family messages (null = by the shape)
    ...(isPayer(input.payer) && { payer: input.payer }),
    ...((typeof input.familyMessages === 'boolean' || input.familyMessages === null) && { familyMessages: input.familyMessages as boolean | null }),
  }
  // S1131: which level each school year takes (only when sent; [] = free choice again)
  if (input.plan !== undefined) {
    const c = cleanPlan(input.plan)
    if ('problem' in c) return bad(c.problem)
    const ids = [...new Set(c.rows.map((r) => r.levelId))]
    if (ids.length && (await prisma.level.count({ where: { id: { in: ids } } })) !== ids.length) return bad('A level of the plan was not found · مستوى في الخطة مش موجود', 'NOT_FOUND')
    Object.assign(data, { plan: c.rows.length ? (c.rows as unknown as Prisma.InputJsonValue) : Prisma.DbNull })
  }
  if (id) {
    const old = await prisma.partnerProgramme.findFirst({ where: { id, partnerId }, select: { id: true, shape: true } })
    if (!old) return bad('Programme not found · البرنامج مش موجود', 'NOT_FOUND')
    const saved = await prisma.partnerProgramme.update({ where: { id }, data })
    // the shape decides «intensive» for the groups already tied to it
    if (shapeIsIntensive(shape) !== shapeIsIntensive(old.shape)) await prisma.classSection.updateMany({ where: { programmeId: id }, data: { intensive: shapeIsIntensive(shape) } })
    await prisma.classSection.updateMany({ where: { programmeId: id }, data: groupFlags(saved) })
    return { ok: true, value: { id } }
  }
  const row = await prisma.partnerProgramme.create({ data: { ...data, partnerId, createdById: userId } })
  return { ok: true, value: { id: row.id } }
}

/** Has the class begun? (a first session, or an invoice already made) — its level then stays (S1131). */
async function groupStarted(groupId: string, startDate: Date | null): Promise<boolean> {
  return !!startDate || (await prisma.feeInvoice.count({ where: { classSectionId: groupId } })) > 0
}

/** «EN · AR» reason a class may not move to this level (the same rules as the groups screen), or null. */
async function levelChangeProblem(g: { campusId: string; scheduleSlots: unknown }, levelId: string): Promise<string | null> {
  const { isLevelOfferedIn, levelModes } = await import('@/lib/delivery/catalog')
  if (!(await isLevelOfferedIn(levelId, g.campusId))) return 'This level is not offered in this place · المستوى ده مش متاح في المكان ده'
  const { cleanSlots } = await import('@/lib/groups/schedule-calendar')
  const slots = cleanSlots(g.scheduleSlots as never)
  if (slots.length) {
    const { firstNotAllowed } = await import('@/lib/delivery/templates')
    if (firstNotAllowed(slots, (await levelModes(levelId)).modes)) return 'The class schedule uses a way this level does not allow · جدول الفصل فيه طريقة المستوى ده مابيسمحش بيها'
  }
  return null
}

/**
 * Tie a group to a programme of its own partner (or untie it). A camp programme makes the group intensive.
 * S1131: `grade` = the class's school year in the programme's plan; a class that has not begun takes the plan's level at once.
 */
export async function setGroupProgramme(partnerId: string, groupId: string, programmeId: string | null, grade?: string | null): Promise<Outcome<{ levelSet: boolean; note: string | null }>> {
  const g = await prisma.classSection.findFirst({ where: { id: groupId, campus: { partnerId } }, select: { id: true, levelId: true, startDate: true, campusId: true, scheduleSlots: true } })
  if (!g) return bad('This group is not at this partner · الجروب ده مش عند الجهة دي', 'NOT_FOUND')
  if (!programmeId) { await prisma.classSection.update({ where: { id: groupId }, data: { programmeId: null, programmeGrade: null, intensive: false, ...groupFlags(null) } }); return { ok: true, value: { levelSet: false, note: null } } }
  const prog = await prisma.partnerProgramme.findFirst({ where: { id: programmeId, partnerId }, select: { shape: true, payer: true, familyMessages: true, plan: true } })
  if (!prog) return bad('Programme not found · البرنامج مش موجود', 'NOT_FOUND')
  const plan = asPlan(prog.plan)
  const g2 = grade === undefined ? undefined : (typeof grade === 'string' && grade.trim() ? grade.trim().slice(0, 40) : null)
  const want = levelFor(plan, g2 === undefined ? null : g2)
  let levelId: string | undefined, note: string | null = null
  if (want && want !== g.levelId) {
    if (await groupStarted(g.id, g.startDate)) note = 'The class has begun — it keeps its level until the next cycle · الفصل بدأ — بيفضل على مستواه لحد الدورة الجاية'
    else {
      const p = await levelChangeProblem(g, want)
      if (p) return bad(p, 'CONFLICT')
      levelId = want
    }
  } else if (plan.length && g.levelId && !levelAllowed(plan, g.levelId) && !want) {
    note = 'The class level is not in this programme — choose its school year · مستوى الفصل مش في البرنامج ده — اختار الصف بتاعه'
  }
  await prisma.classSection.update({ where: { id: groupId }, data: { programmeId, intensive: shapeIsIntensive(prog.shape), ...groupFlags(prog), ...(g2 !== undefined && { programmeGrade: g2 }), ...(levelId && { levelId, curriculumVariantId: null }) } })
  return { ok: true, value: { levelSet: !!levelId, note } }
}

/** S1131 «apply to every class»: each class of the programme that has not begun takes its school year's level. */
export async function applyProgramme(partnerId: string, programmeId: string, onlyGroupIds?: string[] | null): Promise<Outcome<{ set: number; same: number; started: number; noRow: number; refused: number }>> {
  const prog = await prisma.partnerProgramme.findFirst({ where: { id: programmeId, partnerId }, select: { plan: true } })
  if (!prog) return bad('Programme not found · البرنامج مش موجود', 'NOT_FOUND')
  const plan = asPlan(prog.plan)
  if (!plan.length) return bad('Write the plan first (which level each school year takes) · اكتب الخطة الأول (كل صف ياخد أنهي مستوى)')
  const groups = await prisma.classSection.findMany({ where: { programmeId, status: 'ACTIVE', campus: { partnerId }, ...(onlyGroupIds?.length && { id: { in: onlyGroupIds.slice(0, 200) } }) }, select: { id: true, levelId: true, startDate: true, campusId: true, scheduleSlots: true, programmeGrade: true } })
  const out = { set: 0, same: 0, started: 0, noRow: 0, refused: 0 }
  for (const g of groups) {
    const st = applyStep(plan, { grade: g.programmeGrade, levelId: g.levelId, started: await groupStarted(g.id, g.startDate) })
    if (st.step === 'SAME') out.same++
    else if (st.step === 'NO_ROW') out.noRow++
    else if (st.step === 'STARTED') out.started++
    else if (await levelChangeProblem(g, st.levelId!)) out.refused++
    else { await prisma.classSection.update({ where: { id: g.id }, data: { levelId: st.levelId!, curriculumVariantId: null } }); out.set++ }
  }
  return { ok: true, value: out }
}

/** S1131: a class of a programme with a plan may only take the plan's levels — «EN · AR» or null (groups PATCH, class lists). */
export async function programmeLevelProblem(programmeId: string | null | undefined, levelId: string | null | undefined): Promise<string | null> {
  if (!programmeId || !levelId) return null
  const prog = await prisma.partnerProgramme.findUnique({ where: { id: programmeId }, select: { plan: true, name: true } })
  if (!prog || levelAllowed(asPlan(prog.plan), levelId)) return null
  return `This level is not in the programme «${prog.name}» · المستوى ده مش في برنامج «${prog.name}»`
}

// ── the partner's people ─────────────────────────────────────────────────────
export interface PersonInput { name?: unknown; phone?: unknown; email?: unknown; role?: unknown; groups?: unknown }

/** Schools part ج (owner 16/12): the classes a VIEWER (a class teacher) may see — only this partner's own classes; [] = no class (owner 17/12). */
async function setPersonGroups(byUserId: string, partnerId: string, userId: string, raw: unknown): Promise<string | null> {
  if (!Array.isArray(raw)) return 'Choose the classes · اختار الفصول'
  const want = [...new Set(raw.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 40))].slice(0, 60)
  const own = want.length ? await prisma.classSection.findMany({ where: { id: { in: want }, campus: { partnerId } }, select: { id: true } }) : []
  if (own.length !== want.length) return 'A class is not yours · فيه فصل مش تبعكم'
  await prisma.$transaction([
    prisma.userGroupAccess.deleteMany({ where: { userId } }),
    ...(own.length ? [prisma.userGroupAccess.createMany({ data: own.map((g) => ({ userId, classSectionId: g.id, createdById: byUserId })) })] : []),
  ])
  return null
}

async function freePartnerEmail(email: string, phone: string | null): Promise<string | null> {
  if (email) return (await prisma.user.findUnique({ where: { email }, select: { id: true } })) ? null : email
  if (!phone) return null
  const made = `p${phone.replace(/\D/g, '')}@partner.technova.local`
  return (await prisma.user.findUnique({ where: { email: made }, select: { id: true } })) ? null : made
}

async function newLink(userId: string, staffId: string | null) {
  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + LINK_DAYS * 86_400_000)
  await prisma.$transaction([
    prisma.partnerUserLink.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.partnerUserLink.create({ data: { userId, tokenHash: sha(token), expiresAt, createdById: staffId } }),
  ])
  return { path: `/partner/setup/${token}`, expiresAt }
}

/** A new account for a person of the partner. The password is an unusable random one until the person opens the link. */
export async function addPerson(byUserId: string, partnerId: string, input: PersonInput, opts: { allowManager: boolean }): Promise<Outcome<{ id: string; path: string; expiresAt: Date }>> {
  const partner = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true, isActive: true } })
  if (!partner) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const name = clip(input.name, 80)
  if (name.length < 2) return bad('Write the name · اكتب الاسم')
  if (!isPartnerRole(input.role)) return bad('Choose the role · اختار الدور')
  const role: PartnerRole = input.role
  if (role === 'MANAGER' && !opts.allowManager) return bad('Only TechNova adds a manager · المدير بتضيفه TechNova بس')
  const email = clip(input.email, 160).toLowerCase()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad('Check the e-mail · راجع الإيميل')
  const rawPhone = clip(input.phone, 30)
  const phone = rawPhone ? canonicalPhone(rawPhone) : null
  if (rawPhone && !phone) return bad('Enter a valid mobile number · اكتب رقم موبايل صحيح')
  if (!email && !phone) return bad('Write a mobile number or an e-mail · اكتب رقم موبايل أو إيميل')
  if (phone && (await prisma.user.findFirst({ where: { partnerPhone: phone, role: 'PARTNER' }, select: { id: true } }))) return bad('This mobile already has a partner account · الرقم ده عليه حساب شريك', 'CONFLICT')
  // a mobile that is already a PARENT's sign-in at TechNova keeps opening the family account: the partner account then needs an e-mail
  let loginPhone = phone
  if (phone && (await prisma.guardian.findFirst({ where: { phoneNumber: { in: phoneVariants(phone) } }, select: { id: true } }))) {
    if (!email) return bad('This mobile is a parent account at TechNova. Write an e-mail for the partner account · الرقم ده عليه حساب ولي أمر في TechNova. اكتب إيميل لحساب الشريك', 'CONFLICT')
    loginPhone = null
  }
  const loginEmail = await freePartnerEmail(email, loginPhone)
  if (!loginEmail) return bad('This e-mail or mobile already has an account · الإيميل أو الرقم ده عليه حساب', 'CONFLICT')
  if ((await prisma.user.count({ where: { partnerId, role: 'PARTNER' } })) >= 30) return bad('This partner has too many accounts (30) · عدد الحسابات وصل للحد (30)')
  const passwordHash = await hash(randomBytes(24).toString('hex'), ARGON2_OPTIONS)
  const user = await prisma.user.create({
    data: { email: loginEmail, passwordHash, role: 'PARTNER', isActive: true, displayName: name, partnerId, partnerRole: role, partnerPhone: loginPhone, profileSource: 'PARTNER' },
    select: { id: true },
  })
  if (role === 'VIEWER' && Array.isArray(input.groups) && input.groups.length) {
    const err = await setPersonGroups(byUserId, partnerId, user.id, input.groups)
    if (err) { await prisma.user.delete({ where: { id: user.id } }).catch(() => null); return bad(err) }
  }
  const link = await newLink(user.id, byUserId)
  return { ok: true, value: { id: user.id, ...link } }
}

export async function listPeople(partnerId: string) {
  const rows = await prisma.user.findMany({
    where: { partnerId, role: 'PARTNER' }, orderBy: { createdAt: 'asc' },
    select: { id: true, displayName: true, email: true, partnerPhone: true, partnerRole: true, isActive: true, lastLogin: true, createdAt: true },
  })
  const seen = await prisma.partnerPortalLog.groupBy({ by: ['userId'], where: { partnerId }, _max: { createdAt: true } })
  const open = await prisma.partnerUserLink.findMany({ where: { userId: { in: rows.map((r) => r.id) }, usedAt: null, expiresAt: { gt: new Date() } }, select: { userId: true } })
  // schools part ج: the classes given to each viewer
  const given = await prisma.userGroupAccess.findMany({ where: { userId: { in: rows.map((r) => r.id) } }, select: { userId: true, classSectionId: true } })
  // S2422: the branches of a branch person (none = every branch)
  const myPlaces = new Map((await prisma.campus.findMany({ where: { partnerId }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const placeRows = (await prisma.userPlaceAccess.findMany({ where: { userId: { in: rows.map((r) => r.id) }, campusId: { in: [...myPlaces.keys()] } }, select: { userId: true, campusId: true } })).map((p) => ({ ...p, campus: { name: myPlaces.get(p.campusId) ?? '' } }))
  const gName = new Map((await prisma.classSection.findMany({ where: { id: { in: [...new Set(given.map((g) => g.classSectionId))] } }, select: { id: true, className: true, sectionName: true } })).map((g) => [g.id, `${g.className} ${g.sectionName ?? ''}`.trim()]))
  return rows.map((r) => ({
    id: r.id, name: r.displayName ?? '', email: r.email.endsWith('@partner.technova.local') ? null : r.email, phone: r.partnerPhone, role: r.partnerRole, isActive: r.isActive,
    lastSeenAt: seen.find((s) => s.userId === r.id)?._max.createdAt ?? r.lastLogin ?? null, linkWaiting: open.some((o) => o.userId === r.id),
    groups: given.filter((g) => g.userId === r.id && gName.has(g.classSectionId)).map((g) => ({ id: g.classSectionId, name: gName.get(g.classSectionId)! })),
    places: placeRows.filter((p) => p.userId === r.id).map((p) => ({ id: p.campusId, name: p.campus.name })),
  }))
}

/** Change a person: switch on / off, role, a fresh password link. `byManager` = asked from the portal (never touches a manager). */
export async function changePerson(byUserId: string, partnerId: string, personId: string, patch: { isActive?: unknown; role?: unknown; newLink?: unknown; groups?: unknown; places?: unknown }, opts: { byManager: boolean }): Promise<Outcome<{ path?: string; expiresAt?: Date }>> {
  const u = await prisma.user.findFirst({ where: { id: personId, partnerId, role: 'PARTNER' }, select: { id: true, partnerRole: true, isActive: true } })
  if (!u) return bad('Account not found · الحساب مش موجود', 'NOT_FOUND')
  if (opts.byManager && (u.partnerRole === 'MANAGER' || u.id === byUserId)) return bad('Ask TechNova to change a manager account · حساب المدير بتغيّره TechNova')
  const data: Record<string, unknown> = {}
  if (typeof patch.isActive === 'boolean' && patch.isActive !== u.isActive) { data.isActive = patch.isActive; data.sessionsRevokedAt = new Date() }
  if (patch.role !== undefined) {
    if (!isPartnerRole(patch.role)) return bad('Choose the role · اختار الدور')
    if (opts.byManager && patch.role === 'MANAGER') return bad('Only TechNova makes a manager · المدير بتعمله TechNova بس')
    if (patch.role !== u.partnerRole) { data.partnerRole = patch.role; data.sessionsRevokedAt = new Date() }
  }
  if (Object.keys(data).length) await prisma.user.update({ where: { id: u.id }, data })
  // schools part ج: only a viewer keeps a class list (a manager / coordinator sees every class, so the list is dropped)
  const roleNow = (data.partnerRole as string | undefined) ?? u.partnerRole
  if (patch.groups !== undefined) {
    if (roleNow !== 'VIEWER') return bad('Classes are chosen for a viewer only · الفصول بتتحدد للمتابع بس')
    const err = await setPersonGroups(byUserId, partnerId, u.id, patch.groups)
    if (err) return bad(err)
  } else if (data.partnerRole && roleNow !== 'VIEWER') await prisma.userGroupAccess.deleteMany({ where: { userId: u.id } })
  // S2422 (owner 24/12): a person of one branch (or a few) — [] = every branch again
  if (patch.places !== undefined) {
    if (!Array.isArray(patch.places)) return bad('Choose the branches · اختار الفروع')
    const want = [...new Set(patch.places.filter((x): x is string => typeof x === 'string'))]
    const real = (await prisma.campus.findMany({ where: { partnerId, id: { in: want } }, select: { id: true } })).map((c) => c.id)
    if (real.length !== want.length) return bad('A branch is not one of this partner’s places · فيه فرع مش من أماكن الشريك')
    await prisma.$transaction([
      prisma.userPlaceAccess.deleteMany({ where: { userId: u.id, campusId: { notIn: real } } }),
      ...real.map((campusId) => prisma.userPlaceAccess.upsert({ where: { userId_campusId: { userId: u.id, campusId } }, create: { userId: u.id, campusId, createdById: byUserId }, update: {} })),
    ])
    await prisma.user.update({ where: { id: u.id }, data: { sessionsRevokedAt: new Date() } })
  }
  if (patch.newLink === true) return { ok: true, value: await newLink(u.id, byUserId) }
  return { ok: true, value: {} }
}

export async function linkInfo(token: string) {
  const row = await prisma.partnerUserLink.findUnique({ where: { tokenHash: sha(token) } })
  if (!row || row.usedAt || row.expiresAt < new Date()) return null
  const u = await prisma.user.findFirst({ where: { id: row.userId, role: 'PARTNER', isActive: true }, select: { displayName: true, email: true, partnerPhone: true, partnerId: true } })
  if (!u?.partnerId) return null
  const p = await prisma.partner.findUnique({ where: { id: u.partnerId }, select: { name: true, isActive: true } })
  if (!p?.isActive) return null
  return { name: u.displayName ?? '', partner: p.name, login: u.partnerPhone ?? u.email, phone: u.partnerPhone }
}

/** The person chooses the password: the link is claimed first (two taps cannot both win), old sessions end. */
export async function useLink(token: string, password: string): Promise<Outcome<{ login: string }>> {
  const row = await prisma.partnerUserLink.findUnique({ where: { tokenHash: sha(token) } })
  const gone = bad('This link has expired or was used. Ask for a new one · اللينك ده انتهى أو اتستخدم. اطلب لينك جديد', 'NOT_FOUND')
  if (!row || row.usedAt || row.expiresAt < new Date()) return gone
  const u = await prisma.user.findFirst({ where: { id: row.userId, role: 'PARTNER', isActive: true }, select: { id: true, email: true, partnerPhone: true } })
  if (!u) return gone
  const passwordHash = await hash(password, ARGON2_OPTIONS)
  const done = await prisma.$transaction(async (tx) => {
    const claimed = await tx.partnerUserLink.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: new Date() } })
    if (claimed.count !== 1) return false
    await tx.user.update({ where: { id: u.id }, data: { passwordHash, mustChangePassword: false, sessionsRevokedAt: new Date() } })
    return true
  })
  return done ? { ok: true, value: { login: u.partnerPhone ?? u.email } } : gone
}

// ── add a body in 3 steps ────────────────────────────────────────────────────
export interface WizardInput {
  name?: unknown; kind?: unknown; category?: unknown; coops?: unknown
  contactName?: unknown; contactPhone?: unknown; contactEmail?: unknown; address?: unknown
  place?: { name?: unknown; address?: unknown } | null
  programmes?: ProgrammeInput[]
  switches?: unknown
  people?: PersonInput[]
}
export async function wizardCreate(userId: string, input: WizardInput): Promise<Outcome<{ id: string; links: { name: string; role: string; path: string }[]; warnings: string[] }>> {
  const category = String(input.category ?? '') as Category
  if (!CATEGORY_LABELS[category]) return bad('Choose the kind of body · اختار نوع الجهة')
  const coops: Coop[] = cleanCoops(input.coops, [])
  if (!coops.length) return bad('Choose how we work together · اختار نوع التعاون')
  const programmes = (Array.isArray(input.programmes) ? input.programmes : []).slice(0, 12)
  for (const p of programmes) if (clip(p.name, 120).length < 2 || !isShape(p.shape)) return bad('Each programme needs a name and a shape · كل برنامج محتاج اسم وشكل')
  const people = (Array.isArray(input.people) ? input.people : []).slice(0, 10)
  const saved = await savePartner(userId, null, {
    name: clip(input.name, 120), kind: clip(input.kind, 12) || 'OTHER', contactName: clip(input.contactName, 80) || null, contactPhone: clip(input.contactPhone, 30) || null,
    contactEmail: clip(input.contactEmail, 160) || null, address: clip(input.address, 500) || null, notes: null,
  })
  if (!saved.ok) return bad(why(saved), (saved as Fail).code)
  const id = (saved as { value: { id: string } }).value.id
  await prisma.partner.update({ where: { id }, data: { category, coops, switches: cleanSwitches(input.switches) as object, setupRequired: true, accountManagerId: userId } })
  const warnings: string[] = []
  const placeName = clip(input.place?.name, 120)
  if (placeName) {
    const r = await addPlace(userId, id, { name: placeName, address: clip(input.place?.address, 300) || null })
    if (!r.ok) warnings.push(why(r))
  }
  for (const p of programmes) { const r = await saveProgramme(userId, id, null, p); if (!r.ok) warnings.push(why(r)) }
  const links: { name: string; role: string; path: string }[] = []
  for (const person of people) {
    const r = await addPerson(userId, id, person, { allowManager: true })
    if (r.ok) links.push({ name: clip(person.name, 80), role: String(person.role), path: (r as { value: { path: string } }).value.path })
    else warnings.push(`${clip(person.name, 80)}: ${why(r)}`)
  }
  return { ok: true, value: { id, links, warnings } }
}

export async function saveCoop(partnerId: string, patch: { category?: unknown; coops?: unknown; switches?: unknown; setupRequired?: unknown; accountManagerId?: unknown; leadCampusId?: unknown }): Promise<Outcome> {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { id: true } })
  if (!p) return bad('Partner not found · الجهة مش موجودة', 'NOT_FOUND')
  const data: Record<string, unknown> = {}
  if (patch.category !== undefined) { if (!CATEGORY_LABELS[patch.category as Category]) return bad('Choose the kind of body · اختار نوع الجهة'); data.category = patch.category }
  if (patch.coops !== undefined) { const c = cleanCoops(patch.coops, []); if (!c.length) return bad('Choose how we work together · اختار نوع التعاون'); data.coops = c }
  if (patch.switches !== undefined) data.switches = cleanSwitches(patch.switches) as object
  if (typeof patch.setupRequired === 'boolean') data.setupRequired = patch.setupRequired
  // S1006: the person in charge = an active staff account; the branch in charge = one of OUR branches (not a partner place)
  if (patch.accountManagerId !== undefined) {
    const uid = clip(patch.accountManagerId, 40) || null
    if (uid && !(await prisma.user.count({ where: { id: uid, isActive: true, role: { notIn: ['STUDENT', 'PARENT', 'GUARDIAN'] } } }))) return bad('Choose a staff member · اختار حد من الفريق')
    data.accountManagerId = uid
  }
  if (patch.leadCampusId !== undefined) {
    const cid = clip(patch.leadCampusId, 40) || null
    if (cid && !(await prisma.campus.count({ where: { id: cid, isActive: true, kind: 'MAIN' } }))) return bad('Choose one of our branches · اختار فرع من فروعنا')
    data.leadCampusId = cid
  }
  await prisma.partner.update({ where: { id: partnerId }, data })
  return { ok: true, value: null }
}

// ── sponsored seats ──────────────────────────────────────────────────────────
export async function listSeats(partnerId: string) {
  const seats = await prisma.partnerSeat.findMany({ where: { partnerId }, orderBy: { createdAt: 'asc' } })
  const students = await prisma.student.findMany({ where: { id: { in: seats.map((s) => s.studentId) } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } })
  return seats.map((s) => { const st = students.find((x) => x.id === s.studentId); return { id: s.id, studentId: s.studentId, name: st ? `${st.firstName} ${st.lastName}` : '—', reg: st?.registrationNumber ?? null, from: s.fromDate.toISOString().slice(0, 10), to: s.toDate?.toISOString().slice(0, 10) ?? null, isActive: s.isActive, note: s.note } })
}
export async function saveSeat(userId: string, partnerId: string, input: { studentId?: unknown; from?: unknown; to?: unknown; isActive?: unknown; note?: unknown }): Promise<Outcome> {
  const asked = clip(input.studentId, 40)
  // the registration number (TN/2026/0001) or the id
  const st = await prisma.student.findFirst({ where: { OR: [{ id: asked }, { registrationNumber: asked.toUpperCase() }] }, select: { id: true } })
  if (!st) return bad('Student not found · الطالب مش موجود', 'NOT_FOUND')
  const studentId = st.id
  const DATE = { test: isRealDay }
  const from = DATE.test(String(input.from ?? '')) ? new Date(`${input.from}T00:00:00.000Z`) : new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`)
  const to = DATE.test(String(input.to ?? '')) ? new Date(`${input.to}T00:00:00.000Z`) : null
  if (to && to < from) return bad('The end is before the start · النهاية قبل البداية')
  const data = { fromDate: from, toDate: to, isActive: input.isActive !== false, note: clip(input.note, 300) || null }
  await prisma.partnerSeat.upsert({ where: { partnerId_studentId: { partnerId, studentId } }, create: { partnerId, studentId, createdById: userId, ...data }, update: data })
  return { ok: true, value: null }
}

// ── S803: the portal is asleep ───────────────────────────────────────────────
export async function sleepStates(now = new Date()) {
  const partners = await prisma.partner.findMany({ where: { isActive: true }, select: { id: true, name: true, switches: true, accountManagerId: true, portalSleepAlertAt: true } })
  const users = await prisma.user.findMany({ where: { role: 'PARTNER', isActive: true, partnerId: { in: partners.map((p) => p.id) } }, select: { partnerId: true, createdAt: true } })
  const seen = await prisma.partnerPortalLog.groupBy({ by: ['partnerId'], _max: { createdAt: true } })
  return partners.map((p) => {
    const mine = users.filter((u) => u.partnerId === p.id)
    const first = mine.length ? new Date(Math.min(...mine.map((u) => u.createdAt.getTime()))) : null
    const days = cleanSwitches(p.switches).sleepDays ?? SLEEP_DAYS
    const s = portalAsleep({ accounts: mine.length, lastSeenAt: seen.find((x) => x.partnerId === p.id)?._max.createdAt ?? null, firstAccountAt: first, now, days })
    return { id: p.id, name: p.name, accounts: mine.length, asleep: s.asleep, days: s.days, limit: days, accountManagerId: p.accountManagerId, alertAt: p.portalSleepAlertAt }
  })
}

/** Daily: tell whoever looks after the partner (else the people who manage partners) once per period. */
export async function partnerSleepJob(now = new Date()) {
  let told = 0
  for (const s of await sleepStates(now)) {
    if (!sleepAlertDue(s.asleep, s.alertAt, now, s.limit)) continue
    let to = s.accountManagerId ? [s.accountManagerId] : []
    if (!to.length) to = (await prisma.user.findMany({ where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, isActive: true }, select: { id: true } })).map((u) => u.id)
    await notifyUsers(to, 'PARTNER_PORTAL_ASLEEP', {
      title: `${s.name}: nobody opened the portal for ${s.days} days`, message: 'Call them: a partner who stops looking is drifting away.',
      titleAr: `${s.name}: محدش فتح البوابة من ${arCount(s.days, AR_NOUN.day)}`, messageAr: 'كلّمهم: الشريك اللي بيبطّل يبص بيبعد.', relatedId: s.id,
    })
    await prisma.partner.update({ where: { id: s.id }, data: { portalSleepAlertAt: now } })
    told++
  }
  return told
}

/** S1006: who may be put in charge of a partner — our branches + the active staff (names only, never an e-mail). */
export async function leadOptions() {
  const [branches, staff] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true, kind: 'MAIN' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({ where: { isActive: true, role: { in: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'TEACHER', 'ACCOUNTANT', 'MARKETING'] as never } }, select: { id: true, displayName: true, role: true }, orderBy: { displayName: 'asc' }, take: 300 }),
  ])
  const names = await (await import('@/lib/contacts/contact-log')).staffNames(staff.map((u) => u.id))
  const rows = staff.map((u) => ({ id: u.id, name: names.get(u.id) || u.displayName || '—', role: u.role as string }))
  return { branches, staff: rows.sort((a, b) => a.name.localeCompare(b.name, 'ar')) }
}
