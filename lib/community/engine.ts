/**
 * S144 «Safe community» (owner 2/12) — server side. Pure safety rules: ./rules.ts.
 *  - students: post projects / questions / challenge entries (all wait for an instructor), reply under questions,
 *    react with ready-made encouragement, report
 *  - parents: see their children's communities (read only) and everything their child wrote; close the community for a child
 *  - instructors: review what their own students wrote, answer questions (goes out at once), pick challenge winners
 *  - managers (RBAC `community`): review everything in their places, reports, challenges, settings
 * Reviewers (owner 2/12): the instructor for his students, or the secretary for her branch (later a dedicated person — give him
 * community:update on the Permissions page).
 * Rewards: a passport stamp and, if chosen, a discount (DiscountAssignment) for challenge winners (owner 2/12).
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday, cairoMidnight } from '@/lib/dates/cairo'
import { loadPlaces } from '@/lib/places/server'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { LESSON_ENROLLMENT_STATUSES } from '@/lib/lms/engine'
import { forChild, notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { ensurePassport } from '@/lib/passport/engine'
import { staffNames as staffNamesOf } from '@/lib/contacts/contact-log'
import {
  PROBLEM_TEXT, REACTIONS, challengeOpen, displayName, linkAllowed, mayPostTo, mergeCommunitySettings, needsReview, parseScope,
  repliesAllowed, scopeKey, scopesOf, textProblems, type CommunitySettings, type PostKind, type Scope,
} from './rules'

export class CommunityError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID' | 'FORBIDDEN' | 'LIMIT' | 'CLOSED', message: string) { super(message) }
}
const bad = (code: CommunityError['code'], en: string, ar: string) => new CommunityError(code, `${en} · ${ar}`)

type User = { id: string; role: string }
const KEY = 'community.settings'
export const communitySettings = async (): Promise<CommunitySettings> => mergeCommunitySettings(await getSetting(KEY, {}))
export const saveCommunitySettings = (v: unknown, userId: string) => setSetting(KEY, mergeCommunitySettings(v), userId)

const PORTAL = ['STUDENT', 'PARENT', 'GUARDIAN']
export const isModerator = (role: string) => role === 'TEACHER' || (!PORTAL.includes(role) && checkPermission(role as never, 'community', 'update'))

// ── who is looking ──────────────────────────────────────────────────────────

async function trackIdsOf(studentIds: string[]) {
  if (!studentIds.length) return new Map<string, string[]>()
  const e = await prisma.studentEnrollment.findMany({
    where: { studentId: { in: studentIds }, status: { in: [...LESSON_ENROLLMENT_STATUSES] } },
    select: { studentId: true, classSection: { select: { level: { select: { subject: { select: { trackId: true } } } } } } },
  })
  const m = new Map<string, string[]>()
  for (const x of e) { const t = x.classSection.level?.subject.trackId; if (t) m.set(x.studentId, [...new Set([...(m.get(x.studentId) ?? []), t])]) }
  return m
}

async function childOf(userId: string) {
  const s = await prisma.student.findFirst({ where: { userId, isActive: true }, select: { id: true, firstName: true, lastName: true, campusId: true, noMarketing: true } })
  if (!s) return null
  const [tracks, block] = await Promise.all([trackIdsOf([s.id]), prisma.communityBlock.findUnique({ where: { studentId: s.id } })])
  return { ...s, scopes: scopesOf({ campusId: s.campusId, trackIds: tracks.get(s.id) ?? [] }), blocked: !!block }
}

/** The communities this person may read. Staff: every one (a branch manager: the company, tracks, and his places). */
export async function viewer(user: User) {
  if (user.role === 'STUDENT') {
    const c = await childOf(user.id)
    return { kind: 'STUDENT' as const, child: c, scopes: c?.scopes ?? [], blocked: !!c?.blocked }
  }
  if (user.role === 'PARENT' || user.role === 'GUARDIAN') {
    const kids = await getChildrenForGuardianUser(user.id, 'LEARNING')
    const full = await prisma.student.findMany({ where: { id: { in: kids.map((k) => k.id) } }, select: { id: true, firstName: true, lastName: true, campusId: true } })
    const tracks = await trackIdsOf(full.map((k) => k.id))
    const scopes = new Map<string, Scope>()
    for (const k of full) for (const s of scopesOf({ campusId: k.campusId, trackIds: tracks.get(k.id) ?? [] })) scopes.set(scopeKey(s), s)
    return { kind: 'PARENT' as const, children: full, scopes: [...scopes.values()], blocked: false }
  }
  if (!isModerator(user.role) && !checkPermission(user.role as never, 'community', 'read')) return { kind: 'NONE' as const, scopes: [] as Scope[], blocked: false }
  const p = await loadPlaces(user)
  const [tracks, campuses] = await Promise.all([
    prisma.track.findMany({ select: { id: true } }),
    prisma.campus.findMany({ where: { isActive: true, ...(p.all || user.role === 'TEACHER' ? {} : { id: { in: p.campusIds } }) }, select: { id: true } }),
  ])
  return { kind: 'STAFF' as const, scopes: [{ type: 'COMPANY', id: null }, ...tracks.map((t) => ({ type: 'TRACK', id: t.id })), ...campuses.map((c) => ({ type: 'PLACE', id: c.id }))] as Scope[], blocked: false }
}

/** Names of the communities (for the chips). */
export async function scopeNames(scopes: Scope[]) {
  const [tracks, campuses] = await Promise.all([
    prisma.track.findMany({ where: { id: { in: scopes.filter((s) => s.type === 'TRACK').map((s) => s.id!) } }, select: { id: true, name: true } }),
    prisma.campus.findMany({ where: { id: { in: scopes.filter((s) => s.type === 'PLACE').map((s) => s.id!) } }, select: { id: true, name: true } }),
  ])
  const t = new Map(tracks.map((x) => [x.id, x.name])), c = new Map(campuses.map((x) => [x.id, x.name]))
  return scopes.map((s) => ({ key: scopeKey(s), type: s.type, name: s.type === 'COMPANY' ? 'TechNova' : (s.type === 'TRACK' ? t.get(s.id!) : c.get(s.id!)) ?? '—' }))
}

// ── the feed ────────────────────────────────────────────────────────────────

async function authorNames(studentIds: string[]) {
  const s = await prisma.student.findMany({ where: { id: { in: [...new Set(studentIds)] } }, select: { id: true, firstName: true, lastName: true } })
  return new Map(s.map((x) => [x.id, displayName(x.firstName, x.lastName)]))
}

export async function feed(user: User, q: { scope?: string | null; kind?: string | null; challengeId?: string | null }) {
  const v = await viewer(user)
  if (v.kind === 'NONE') throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  const s = (await communitySettings())
  if (!s.enabled && v.kind !== 'STAFF') throw bad('CLOSED', 'The community is closed now', 'المجتمع مقفول دلوقتي')
  if (v.kind === 'STUDENT' && v.blocked) return { posts: [], blocked: true }
  const scope = parseScope(q.scope) ?? v.scopes[0]
  if (!scope || !v.scopes.some((x) => scopeKey(x) === scopeKey(scope))) throw bad('FORBIDDEN', 'Not your community', 'ده مش مجتمعك')
  const me = v.kind === 'STUDENT' ? v.child?.id : null
  const posts = await prisma.communityPost.findMany({
    where: {
      scopeType: scope.type, scopeId: scope.id,
      ...(q.kind && { kind: q.kind }), ...(q.challengeId && { challengeId: q.challengeId }),
      OR: [{ status: 'APPROVED' }, ...(me ? [{ authorStudentId: me, status: { in: ['PENDING', 'REJECTED'] } }] : [])],
    },
    orderBy: { createdAt: 'desc' }, take: 40,
  })
  const ids = posts.map((p) => p.id)
  const [reactions, mine, replies, challenges] = await Promise.all([
    prisma.communityReaction.groupBy({ by: ['postId', 'emoji'], where: { postId: { in: ids } }, _count: { _all: true } }),
    prisma.communityReaction.findMany({ where: { postId: { in: ids }, userId: user.id }, select: { postId: true, emoji: true } }),
    prisma.communityReply.findMany({ where: { postId: { in: ids }, OR: [{ status: 'APPROVED' }, { authorUserId: user.id, status: { in: ['PENDING', 'REJECTED'] } }] }, orderBy: { createdAt: 'asc' } }),
    prisma.communityChallenge.findMany({ where: { id: { in: posts.map((p) => p.challengeId).filter((x): x is string => !!x) } }, select: { id: true, titleEn: true, titleAr: true } }),
  ])
  const names = await authorNames([...posts.map((p) => p.authorStudentId), ...replies.map((r) => r.authorStudentId).filter((x): x is string => !!x)])
  const staffIds = replies.filter((r) => r.authorKind === 'STAFF').map((r) => r.authorUserId)
  const teachers = new Set((await prisma.teacher.findMany({ where: { userId: { in: staffIds } }, select: { userId: true } })).map((t) => t.userId))
  const staffNames = await staffNamesOf(staffIds)
  const winners = new Map((await prisma.communityWinner.findMany({ where: { postId: { in: ids } }, select: { postId: true, place: true } })).map((w) => [w.postId, w.place]))
  return {
    blocked: false,
    posts: posts.map((p) => ({
      id: p.id, kind: p.kind, title: p.title, body: p.body, link: p.link, status: p.status, reviewNote: p.status === 'REJECTED' ? p.reviewNote : null,
      mine: p.authorStudentId === me, author: p.anonymous && p.authorStudentId !== me && v.kind !== 'STAFF' ? null : names.get(p.authorStudentId) ?? '—', anonymous: p.anonymous,
      challenge: challenges.find((c) => c.id === p.challengeId) ?? null, winnerPlace: winners.get(p.id) ?? null, createdAt: p.createdAt,
      reactions: REACTIONS.map((e) => ({ emoji: e, count: reactions.find((r) => r.postId === p.id && r.emoji === e)?._count._all ?? 0, mine: mine.some((m) => m.postId === p.id && m.emoji === e) })),
      replies: replies.filter((r) => r.postId === p.id).map((r) => ({
        id: r.id, body: r.body, status: r.status, mine: r.authorUserId === user.id, staff: r.authorKind === 'STAFF',
        author: r.authorKind === 'STAFF' ? `${(staffNames.get(r.authorUserId) ?? '').split(' ')[0]} · ${teachers.has(r.authorUserId) ? 'مدرب' : 'TechNova'}`.trim() : names.get(r.authorStudentId ?? '') ?? '—', createdAt: r.createdAt,
      })),
      canReply: repliesAllowed(p.kind) && p.status === 'APPROVED' && (v.kind === 'STAFF' ? isModerator(user.role) : v.kind === 'STUDENT'),
    })),
  }
}

// ── writing ─────────────────────────────────────────────────────────────────

const startOfToday = () => cairoMidnight(cairoToday())

function checkChildText(...texts: (string | null | undefined)[]) {
  const problems = [...new Set(texts.flatMap((t) => textProblems(t ?? '')))]
  if (problems.length) throw new CommunityError('INVALID', problems.map((p) => `${PROBLEM_TEXT[p][0]} · ${PROBLEM_TEXT[p][1]}`).join(' — '))
}

/** Moderators of a child: the instructors of the child's groups + the community managers of the child's place. */
async function moderatorsOf(studentId: string) {
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true, enrollments: { where: { status: { in: [...LESSON_ENROLLMENT_STATUSES] } }, select: { classSectionId: true } } } })
  const offerings = await prisma.subjectOffering.findMany({ where: { classSectionId: { in: s?.enrollments.map((e) => e.classSectionId) ?? [] }, teacherId: { not: null } }, select: { teacher: { select: { userId: true } } } })
  return [...new Set([...offerings.map((o) => o.teacher?.userId).filter((x): x is string => !!x), ...(await usersWithPermission('community', 'update', s?.campusId ?? null))])]
}

export async function createPost(user: User, v: { kind: PostKind; scope: string; title: string; body?: string | null; link?: string | null; submissionId?: string | null; challengeId?: string | null; anonymous?: boolean }) {
  const s = await communitySettings()
  if (!s.enabled) throw bad('CLOSED', 'The community is closed now', 'المجتمع مقفول دلوقتي')
  if (user.role !== 'STUDENT') throw bad('FORBIDDEN', 'Only students post projects and questions', 'الطلاب بس اللي بينشروا مشاريع وأسئلة')
  const c = await childOf(user.id)
  if (!c) throw bad('FORBIDDEN', 'No student account', 'مفيش حساب طالب')
  if (c.blocked) throw bad('CLOSED', 'Your parent closed the community for you', 'ولي أمرك قفل المجتمع ليك')
  let scope = parseScope(v.scope)
  let challengeId: string | null = null
  if (v.kind === 'ENTRY') {
    const ch = v.challengeId ? await prisma.communityChallenge.findUnique({ where: { id: v.challengeId } }) : null
    if (!ch || !challengeOpen(ch, new Date())) throw bad('CLOSED', 'This challenge is not taking entries', 'التحدي ده مش بياخد مشاركات دلوقتي')
    scope = { type: ch.scopeType as Scope['type'], id: ch.scopeId }
    challengeId = ch.id
    if (await prisma.communityPost.count({ where: { challengeId, authorStudentId: c.id, status: { in: ['PENDING', 'APPROVED'] } } })) throw bad('LIMIT', 'You already entered this challenge', 'إنت شاركت في التحدي ده قبل كده')
  }
  if (!scope || !mayPostTo(c, scope)) throw bad('FORBIDDEN', 'You cannot post in this community', 'مينفعش تنشر في المجتمع ده')
  const title = v.title.trim(), body = v.body?.trim() || null
  checkChildText(title, body)
  const link = v.kind === 'QUESTION' ? null : v.link?.trim() || null
  if (link && !linkAllowed(link)) throw new CommunityError('INVALID', `${PROBLEM_TEXT.LINK[0]} · ${PROBLEM_TEXT.LINK[1]}`)
  if (v.submissionId) {
    const sub = await prisma.assignmentSubmission.findUnique({ where: { id: v.submissionId }, select: { studentId: true, galleryStatus: true } })
    if (!sub || sub.studentId !== c.id || sub.galleryStatus !== 'APPROVED') throw bad('INVALID', 'Pick one of your approved projects', 'اختار مشروع من مشاريعك اللي اتوافق عليها')
  }
  if ((await prisma.communityPost.count({ where: { authorStudentId: c.id, createdAt: { gte: startOfToday() } } })) >= s.postsPerDay) throw bad('LIMIT', `${s.postsPerDay} posts a day at most`, `أقصى حاجة ${s.postsPerDay} في اليوم`)
  const p = await prisma.communityPost.create({
    data: { kind: v.kind, scopeType: scope.type, scopeId: scope.id, authorStudentId: c.id, title: title.slice(0, 120), body, link, submissionId: v.submissionId ?? null, challengeId, anonymous: v.kind === 'QUESTION' && !!v.anonymous, status: 'PENDING' },
  })
  await notifyUsers(await moderatorsOf(c.id), 'COMMUNITY_REVIEW', {
    title: 'A student wrote in the community — review it', titleAr: 'طالب كتب في المجتمع — راجعه',
    message: `${displayName(c.firstName, c.lastName)}: ${title.slice(0, 100)}`, messageAr: `${displayName(c.firstName, c.lastName)}: ${title.slice(0, 100)}`, relatedId: p.id,
  })
  return { id: p.id, status: p.status }
}

export async function reply(user: User, postId: string, body: string) {
  const s = await communitySettings()
  const p = await prisma.communityPost.findUnique({ where: { id: postId } })
  if (!p || p.status !== 'APPROVED') throw bad('NOT_FOUND', 'Not found', 'مش موجود')
  if (!repliesAllowed(p.kind)) throw bad('INVALID', 'Replies are only under questions — use the encouragement buttons', 'الردود تحت الأسئلة بس — استخدم أزرار التشجيع')
  const text = body.trim()
  if (text.length < 2) throw bad('INVALID', 'Write a reply', 'اكتب رد')
  const scope = { type: p.scopeType as Scope['type'], id: p.scopeId }
  let authorStudentId: string | null = null
  const staff = isModerator(user.role)
  if (user.role === 'STUDENT') {
    if (!s.enabled) throw bad('CLOSED', 'The community is closed now', 'المجتمع مقفول دلوقتي')
    const c = await childOf(user.id)
    if (!c || c.blocked || !c.scopes.some((x) => scopeKey(x) === scopeKey(scope))) throw bad('FORBIDDEN', 'You cannot reply here', 'مينفعش ترد هنا')
    checkChildText(text)
    if ((await prisma.communityReply.count({ where: { authorStudentId: c.id, createdAt: { gte: startOfToday() } } })) >= s.repliesPerDay) throw bad('LIMIT', `${s.repliesPerDay} replies a day at most`, `أقصى حاجة ${s.repliesPerDay} رد في اليوم`)
    authorStudentId = c.id
  } else if (!staff) throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  else if (!(await viewer(user)).scopes.some((x) => scopeKey(x) === scopeKey(scope))) throw bad('FORBIDDEN', 'Not your community', 'ده مش مجتمعك') // security review 2
  const status = needsReview('REPLY', staff, s) ? 'PENDING' : 'APPROVED'
  const r = await prisma.communityReply.create({ data: { postId, authorUserId: user.id, authorStudentId, authorKind: staff ? 'STAFF' : 'STUDENT', body: text.slice(0, 2000), status, ...(status === 'APPROVED' && staff && { reviewedById: user.id, reviewedAt: new Date() }) } })
  if (status === 'PENDING') {
    await notifyUsers(await moderatorsOf(authorStudentId!), 'COMMUNITY_REVIEW', { title: 'A student replied in the community — review it', titleAr: 'طالب رد في المجتمع — راجعه', message: text.slice(0, 120), relatedId: r.id })
  } else if (p.authorStudentId !== authorStudentId) {
    await notifyFamilies([p.authorStudentId], 'COMMUNITY_UPDATE', (st) => ({ title: 'Your question got an answer', titleAr: 'سؤالك اتجاوب', message: `${st.firstName}: «${p.title.slice(0, 80)}»`, messageAr: `${st.firstName}: «${p.title.slice(0, 80)}»`, relatedId: p.id }), { includeStudent: true })
  }
  return { id: r.id, status }
}

export async function react(user: User, postId: string, emoji: string) {
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw bad('INVALID', 'Not one of the reactions', 'ده مش من أزرار التشجيع')
  const v = await viewer(user)
  if (v.kind === 'PARENT' || v.kind === 'NONE' || v.blocked) throw bad('FORBIDDEN', 'Students and instructors encourage here', 'الطلاب والمدربين بس اللي بيشجعوا هنا')
  const p = await prisma.communityPost.findUnique({ where: { id: postId }, select: { status: true, scopeType: true, scopeId: true } })
  if (!p || p.status !== 'APPROVED' || !v.scopes.some((x) => scopeKey(x) === scopeKey({ type: p.scopeType as Scope['type'], id: p.scopeId }))) throw bad('NOT_FOUND', 'Not found', 'مش موجود')
  const had = await prisma.communityReaction.deleteMany({ where: { postId, userId: user.id, emoji } })
  if (!had.count) await prisma.communityReaction.create({ data: { postId, userId: user.id, emoji } })
  return { on: !had.count }
}

export async function report(user: User, targetType: 'POST' | 'REPLY', targetId: string, reason: string) {
  const v = await viewer(user)
  if (v.kind === 'NONE') throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  const t = targetType === 'POST' ? await prisma.communityPost.findUnique({ where: { id: targetId }, select: { authorStudentId: true } }) : await prisma.communityReply.findUnique({ where: { id: targetId }, select: { authorStudentId: true, authorUserId: true, postId: true } })
  // security review 2: only something inside the person's own communities can be reported
  const post = t ? await prisma.communityPost.findUnique({ where: { id: 'postId' in t ? String(t.postId) : targetId }, select: { scopeType: true, scopeId: true } }) : null
  if (!t || !post || !v.scopes.some((x) => scopeKey(x) === scopeKey({ type: post.scopeType as Scope['type'], id: post.scopeId }))) throw bad('NOT_FOUND', 'Not found', 'مش موجود')
  try { await prisma.communityReport.create({ data: { targetType, targetId, reporterId: user.id, reason: reason.trim().slice(0, 300) || '—' } }) } catch { return { already: true } }
  const author = t.authorStudentId
  await notifyUsers(author ? await moderatorsOf(author) : await usersWithPermission('community', 'update', null), 'COMMUNITY_REPORT', {
    title: 'Something was reported in the community', titleAr: 'حد بلّغ عن حاجة في المجتمع', message: reason.slice(0, 140), relatedId: targetId,
  })
  return { already: false }
}

// ── reviewing ───────────────────────────────────────────────────────────────

/** Which children's writing this person reviews: an instructor = his students; a branch manager = his places; admins = all. */
async function reviewWhere(user: User): Promise<{ studentIds?: string[] } | null> {
  if (user.role === 'TEACHER') {
    const t = await getTeacherByUserId(user.id)
    if (!t) return { studentIds: [] }
    const e = await prisma.studentEnrollment.findMany({ where: { classSectionId: { in: await getTeacherClassSectionIds(t.id) }, status: { in: [...LESSON_ENROLLMENT_STATUSES] } }, select: { studentId: true } })
    return { studentIds: [...new Set(e.map((x) => x.studentId))] }
  }
  if (!isModerator(user.role)) return null
  const p = await loadPlaces(user)
  if (p.all) return {}
  return { studentIds: (await prisma.student.findMany({ where: { campusId: { in: p.campusIds } }, select: { id: true } })).map((s) => s.id) }
}

export async function reviewQueue(user: User) {
  const w = await reviewWhere(user)
  if (!w) throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  const who = w.studentIds ? { in: w.studentIds } : undefined
  const [posts, replies, reports] = await Promise.all([
    prisma.communityPost.findMany({ where: { status: 'PENDING', ...(who && { authorStudentId: who }) }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.communityReply.findMany({ where: { status: 'PENDING', ...(who && { authorStudentId: who }) }, orderBy: { createdAt: 'asc' }, take: 100 }),
    prisma.communityReport.findMany({ where: { status: 'OPEN' }, orderBy: { createdAt: 'asc' }, take: 100 }),
  ])
  const parents = await prisma.communityPost.findMany({ where: { id: { in: replies.map((r) => r.postId) } }, select: { id: true, title: true } })
  // reports this person may handle: about writing of children they review (admins: all)
  const repPosts = await prisma.communityPost.findMany({ where: { id: { in: reports.filter((r) => r.targetType === 'POST').map((r) => r.targetId) } }, select: { id: true, title: true, body: true, authorStudentId: true, status: true } })
  const repReplies = await prisma.communityReply.findMany({ where: { id: { in: reports.filter((r) => r.targetType === 'REPLY').map((r) => r.targetId) } }, select: { id: true, body: true, authorStudentId: true, status: true } })
  const visible = (sid: string | null) => !who || (sid != null && w.studentIds!.includes(sid))
  const names = await authorNames([...posts, ...replies, ...repPosts, ...repReplies].map((x) => x.authorStudentId).filter((x): x is string => !!x))
  return {
    posts: posts.map((p) => ({ id: p.id, kind: p.kind, scope: scopeKey({ type: p.scopeType as Scope['type'], id: p.scopeId }), title: p.title, body: p.body, link: p.link, anonymous: p.anonymous, author: names.get(p.authorStudentId) ?? '—', createdAt: p.createdAt })),
    replies: replies.map((r) => ({ id: r.id, body: r.body, question: parents.find((x) => x.id === r.postId)?.title ?? '', author: names.get(r.authorStudentId ?? '') ?? '—', createdAt: r.createdAt })),
    reports: reports.flatMap((r) => {
      const t = r.targetType === 'POST' ? repPosts.find((x) => x.id === r.targetId) : repReplies.find((x) => x.id === r.targetId)
      if (!t || !visible(t.authorStudentId)) return []
      return [{ id: r.id, targetType: r.targetType, targetId: r.targetId, reason: r.reason, text: 'title' in t ? `${t.title}${t.body ? ` — ${t.body}` : ''}` : t.body, author: names.get(t.authorStudentId ?? '') ?? (t.authorStudentId ? '—' : 'مدرب'), hidden: t.status === 'HIDDEN', createdAt: r.createdAt }]
    }),
  }
}

async function mayReview(user: User, studentId: string | null) {
  const w = await reviewWhere(user)
  if (!w) return false
  return !w.studentIds || (studentId != null && w.studentIds.includes(studentId))
}

export async function decide(user: User, targetType: 'POST' | 'REPLY', id: string, approve: boolean, note?: string | null) {
  if (targetType === 'POST') {
    const p = await prisma.communityPost.findUnique({ where: { id } })
    if (!p || p.status !== 'PENDING') throw bad('NOT_FOUND', 'Nothing to review', 'مفيش حاجة تتراجع')
    if (!(await mayReview(user, p.authorStudentId))) throw bad('FORBIDDEN', 'Not your student', 'ده مش طالبك')
    const won = await prisma.communityPost.updateMany({ where: { id, status: 'PENDING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', reviewedById: user.id, reviewedAt: new Date(), reviewNote: note?.slice(0, 300) || null } })
    if (won.count !== 1) throw bad('NOT_FOUND', 'Nothing to review', 'مفيش حاجة تتراجع')
    await notifyFamilies([p.authorStudentId], 'COMMUNITY_UPDATE', (st) => approve
      ? { title: 'Shared in the community 🎉', titleAr: 'اتنشر في المجتمع 🎉', message: `${st.firstName}: «${p.title.slice(0, 80)}» is now in the community.`, messageAr: `${st.firstName}: «${p.title.slice(0, 80)}» اتنشر في المجتمع.`, relatedId: id }
      : { title: 'Not shared this time', titleAr: 'مااتنشرش المرة دي', message: `«${p.title.slice(0, 80)}»${note ? `: ${note}` : ''}`, messageAr: `«${p.title.slice(0, 80)}»${note ? `: ${note}` : ''}`, relatedId: id }, { includeStudent: true })
    return { ok: true }
  }
  const r = await prisma.communityReply.findUnique({ where: { id } })
  if (!r || r.status !== 'PENDING') throw bad('NOT_FOUND', 'Nothing to review', 'مفيش حاجة تتراجع')
  if (!(await mayReview(user, r.authorStudentId))) throw bad('FORBIDDEN', 'Not your student', 'ده مش طالبك')
  const won = await prisma.communityReply.updateMany({ where: { id, status: 'PENDING' }, data: { status: approve ? 'APPROVED' : 'REJECTED', reviewedById: user.id, reviewedAt: new Date() } })
  if (won.count !== 1) throw bad('NOT_FOUND', 'Nothing to review', 'مفيش حاجة تتراجع')
  if (approve) {
    const p = await prisma.communityPost.findUnique({ where: { id: r.postId }, select: { authorStudentId: true, title: true } })
    if (p && p.authorStudentId !== r.authorStudentId) await notifyFamilies([p.authorStudentId], 'COMMUNITY_UPDATE', (st) => ({ title: 'A classmate answered your question', titleAr: 'زميلك رد على سؤالك', message: `${st.firstName}: «${p.title.slice(0, 80)}»`, messageAr: `${st.firstName}، فيه رد جديد على سؤالك: «${p.title.slice(0, 80)}»`, relatedId: r.postId }), { includeStudent: true })
  }
  return { ok: true }
}

/** Reported writing: hide it (or keep it) and close the report. */
export async function handleReport(user: User, reportId: string, hide: boolean, note?: string | null) {
  const r = await prisma.communityReport.findUnique({ where: { id: reportId } })
  if (!r || r.status !== 'OPEN') throw bad('NOT_FOUND', 'Not found', 'مش موجود')
  const t = r.targetType === 'POST' ? await prisma.communityPost.findUnique({ where: { id: r.targetId }, select: { authorStudentId: true } }) : await prisma.communityReply.findUnique({ where: { id: r.targetId }, select: { authorStudentId: true } })
  if (!(await mayReview(user, t?.authorStudentId ?? null)) && !checkPermission(user.role as never, 'community', 'approve')) throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  if (hide) {
    if (r.targetType === 'POST') await prisma.communityPost.updateMany({ where: { id: r.targetId }, data: { status: 'HIDDEN', reviewedById: user.id, reviewedAt: new Date() } })
    else await prisma.communityReply.updateMany({ where: { id: r.targetId }, data: { status: 'HIDDEN', reviewedById: user.id, reviewedAt: new Date() } })
  }
  await prisma.communityReport.updateMany({ where: { targetType: r.targetType, targetId: r.targetId, status: 'OPEN' }, data: { status: 'DONE', handledById: user.id, handledAt: new Date(), note: note?.slice(0, 300) || (hide ? 'hidden' : 'kept') } })
  return { ok: true }
}

// ── challenges ──────────────────────────────────────────────────────────────

export async function challenges(user: User) {
  const v = await viewer(user)
  if (v.kind === 'NONE') throw bad('FORBIDDEN', 'No access', 'مالكش صلاحية')
  const rows = await prisma.communityChallenge.findMany({ orderBy: { startsAt: 'desc' }, take: 50 })
  const mine = v.kind === 'STUDENT' && v.child ? await prisma.communityPost.findMany({ where: { authorStudentId: v.child.id, challengeId: { not: null } }, select: { challengeId: true, status: true } }) : []
  const counts = await prisma.communityPost.groupBy({ by: ['challengeId'], where: { challengeId: { in: rows.map((r) => r.id) }, status: 'APPROVED' }, _count: { _all: true } })
  const winners = await prisma.communityWinner.findMany({ where: { challengeId: { in: rows.map((r) => r.id) } } })
  const names = await authorNames(winners.map((w) => w.studentId))
  const now = new Date()
  return rows
    .filter((c) => v.kind === 'STAFF' || v.scopes.some((x) => scopeKey(x) === scopeKey({ type: c.scopeType as Scope['type'], id: c.scopeId })))
    .map((c) => ({
      ...c, scope: scopeKey({ type: c.scopeType as Scope['type'], id: c.scopeId }), open: challengeOpen(c, now), entries: counts.find((x) => x.challengeId === c.id)?._count._all ?? 0,
      myEntry: mine.find((m) => m.challengeId === c.id)?.status ?? null,
      winners: winners.filter((w) => w.challengeId === c.id).sort((a, b) => a.place - b.place).map((w) => ({ place: w.place, name: names.get(w.studentId) ?? '—', postId: w.postId })),
    }))
}

export async function saveChallenge(user: User, id: string | null, v: { titleAr: string; titleEn?: string; bodyAr?: string | null; bodyEn?: string | null; scope: string; startsAt: string; endsAt: string; stampId?: string | null; discountTypeId?: string | null }) {
  const scope = parseScope(v.scope)
  if (!scope) throw bad('INVALID', 'Choose the community', 'اختار المجتمع')
  const startsAt = new Date(v.startsAt), endsAt = new Date(v.endsAt)
  if (!(endsAt > startsAt)) throw bad('INVALID', 'The end must be after the start', 'النهاية لازم تبقى بعد البداية')
  if (v.stampId && !(await prisma.passportStamp.findUnique({ where: { id: v.stampId }, select: { id: true } }))) throw bad('INVALID', 'Stamp not found', 'الختم مش موجود')
  if (v.discountTypeId && !(await prisma.discountType.findUnique({ where: { id: v.discountTypeId }, select: { id: true } }))) throw bad('INVALID', 'Discount not found', 'الخصم مش موجود')
  const data = { titleAr: v.titleAr.trim().slice(0, 120), titleEn: (v.titleEn?.trim() || v.titleAr.trim()).slice(0, 120), bodyAr: v.bodyAr ?? null, bodyEn: v.bodyEn ?? null, scopeType: scope.type, scopeId: scope.id, startsAt, endsAt, stampId: v.stampId || null, discountTypeId: v.discountTypeId || null }
  if (id) {
    const c = await prisma.communityChallenge.findUnique({ where: { id } })
    if (!c) throw bad('NOT_FOUND', 'Not found', 'مش موجود')
    if (c.status === 'DONE') throw bad('CLOSED', 'Winners were already picked', 'الفايزين اتختاروا خلاص')
    return prisma.communityChallenge.update({ where: { id }, data, select: { id: true } })
  }
  return prisma.communityChallenge.create({ data: { ...data, createdById: user.id }, select: { id: true } })
}

/** Pick the winners (approved entries): passport stamp + the chosen discount, families told. The challenge is done. */
export async function pickWinners(user: User, challengeId: string, picks: { postId: string; place: number }[]) {
  const c = await prisma.communityChallenge.findUnique({ where: { id: challengeId } })
  if (!c) throw bad('NOT_FOUND', 'Not found', 'مش موجود')
  if (c.status === 'DONE') throw bad('CLOSED', 'Winners were already picked', 'الفايزين اتختاروا خلاص')
  if (!picks.length || picks.length > 10) throw bad('INVALID', 'Pick 1 to 10 winners', 'اختار من 1 لـ 10 فايزين')
  const entries = await prisma.communityPost.findMany({ where: { id: { in: picks.map((p) => p.postId) }, challengeId, status: 'APPROVED' } })
  if (entries.length !== new Set(picks.map((p) => p.postId)).size) throw bad('INVALID', 'Pick from the approved entries of this challenge', 'اختار من المشاركات المنشورة في التحدي ده')
  if (user.role === 'TEACHER') for (const e of entries) if (!(await mayReview(user, e.authorStudentId))) throw bad('FORBIDDEN', 'An instructor picks among his own students', 'المدرب بيختار من طلابه بس')
  const claim = await prisma.communityChallenge.updateMany({ where: { id: challengeId, status: { not: 'DONE' } }, data: { status: 'DONE' } })
  if (claim.count !== 1) throw bad('CLOSED', 'Winners were already picked', 'الفايزين اتختاروا خلاص')
  const stamp = c.stampId ? await prisma.passportStamp.findUnique({ where: { id: c.stampId } }) : null
  const dtype = c.discountTypeId ? await prisma.discountType.findUnique({ where: { id: c.discountTypeId } }) : null
  let given = 0
  for (const pick of picks) {
    const e = entries.find((x) => x.id === pick.postId)!
    let stampGiven = false, discountAssignmentId: string | null = null
    if (stamp && (await ensurePassport(e.authorStudentId))) {
      try { await prisma.studentStamp.create({ data: { stampId: stamp.id, studentId: e.authorStudentId, refKey: `CH:${c.id}`.slice(0, 80), source: 'MANUAL', awardedById: user.id, note: c.titleAr.slice(0, 300) } }); stampGiven = true } catch { stampGiven = true /* had it */ }
    }
    let winnerId: string | null = null
    try {
      winnerId = (await prisma.communityWinner.create({ data: { challengeId, postId: e.id, studentId: e.authorStudentId, place: Math.max(1, Math.min(10, Math.round(pick.place))), stampGiven, discountAssignmentId, pickedById: user.id }, select: { id: true } })).id
      given++
    } catch { continue /* the same child twice: one prize, one message */ }
    if (dtype?.isActive && winnerId) {
      const a = await prisma.discountAssignment.create({ data: { discountTypeId: dtype.id, studentId: e.authorStudentId, value: dtype.value, status: 'ACTIVE', reason: `Community challenge: ${c.titleEn}`.slice(0, 500), requestedById: user.id, approvedById: user.id, approvedAt: new Date() } })
      discountAssignmentId = a.id
      await prisma.communityWinner.update({ where: { id: winnerId }, data: { discountAssignmentId } })
    }
    // S2055: a winner also gets Nova points + coins (source CONTEST; nothing while Nova is off; once per challenge)
    const nova = await import('@/lib/nova/engine').then((m) => m.give({ studentId: e.authorStudentId, source: 'CONTEST', refKey: `COMM:${c.id}:${e.authorStudentId}`, byId: user.id, reason: c.titleAr })).catch(() => null)
    await notifyFamilies([e.authorStudentId], 'COMMUNITY_WIN', (st) => ({
      title: `${st.firstName} won a TechNova challenge! 🏆`, titleAr: `${st.firstName} ${forChild(st, 'كسب', 'كسبت')} تحدي TechNova! 🏆`,
      message: `«${c.titleEn}»${stamp ? ' — a new stamp in the passport' : ''}${dtype ? ' — and a discount on the next invoice' : ''}${nova?.coins ? ` — +${nova.coins} Nova coins` : ''}.`,
      messageAr: `«${c.titleAr}»${stamp ? ' — ختم جديد في الجواز' : ''}${dtype ? ' — وخصم على الفاتورة الجاية' : ''}${nova?.coins ? ` — +${nova.coins} عملة نوفا` : ''}.`, relatedId: e.id,
    }), { includeStudent: true })
  }
  return { winners: given }
}

/** Daily: challenges past their end wait for winners. */
export async function communityDailyJob() {
  const r = await prisma.communityChallenge.updateMany({ where: { status: 'OPEN', endsAt: { lt: new Date() } }, data: { status: 'JUDGING' } })
  return { judging: r.count }
}

// ── parents ─────────────────────────────────────────────────────────────────

/** A parent: what each child wrote (every state) and whether the community is closed for the child. */
export async function familyActivity(user: User) {
  const v = await viewer(user)
  if (v.kind !== 'PARENT') throw bad('FORBIDDEN', 'Parents only', 'لأولياء الأمور بس')
  const ids = v.children.map((c) => c.id)
  const [posts, replies, blocks] = await Promise.all([
    prisma.communityPost.findMany({ where: { authorStudentId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 60 }),
    prisma.communityReply.findMany({ where: { authorStudentId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 60 }),
    prisma.communityBlock.findMany({ where: { studentId: { in: ids } } }),
  ])
  return v.children.map((c) => ({
    id: c.id, name: c.firstName, blocked: blocks.some((b) => b.studentId === c.id),
    posts: posts.filter((p) => p.authorStudentId === c.id).map((p) => ({ id: p.id, kind: p.kind, title: p.title, status: p.status, createdAt: p.createdAt })),
    replies: replies.filter((r) => r.authorStudentId === c.id).map((r) => ({ id: r.id, body: r.body, status: r.status, createdAt: r.createdAt })),
  }))
}

export async function setBlocked(user: User, studentId: string, blocked: boolean, reason?: string | null) {
  const v = await viewer(user)
  if (v.kind !== 'PARENT' || !v.children.some((c) => c.id === studentId)) throw bad('FORBIDDEN', 'Not your child', 'ده مش ابنك')
  if (blocked) await prisma.communityBlock.upsert({ where: { studentId }, create: { studentId, blockedById: user.id, reason: reason?.slice(0, 300) || null }, update: { blockedById: user.id, reason: reason?.slice(0, 300) || null } })
  else await prisma.communityBlock.deleteMany({ where: { studentId } })
  return { blocked }
}

/** «Your work today»: things waiting for this person to review. */
export async function toReviewCount(user: User) {
  const w = await reviewWhere(user)
  if (!w) return 0
  const who = w.studentIds ? { authorStudentId: { in: w.studentIds } } : {}
  const [p, r] = await Promise.all([prisma.communityPost.count({ where: { status: 'PENDING', ...who } }), prisma.communityReply.count({ where: { status: 'PENDING', ...who } })])
  return p + r
}
