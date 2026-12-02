/**
 * S142 «Support» (owner 2/12) — the help page (questions and answers), answers shown while someone writes a request,
 * and quick replies for staff from the message templates (6-2). The requests themselves are the complaints system
 * (lib/complaints/engine.ts: types, routing to the secretary + responsible person, deadlines, «solved?»).
 * Pure rules: ./rules.ts. Server-only.
 */
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { ensureBuiltIns } from '@/lib/messages/engine'
import { fill } from '@/lib/messages/render'
import { DEFAULT_ARTICLES } from './faq-defaults'
import { HELP_AUDIENCES, HELP_CATEGORIES, SUPPORT_KINDS, audienceFits, matchArticles } from './rules'

export class HelpError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID', message: string) { super(message) }
}

export const articleSchema = z.object({
  category: z.enum(HELP_CATEGORIES).default('OTHER'),
  audience: z.enum(HELP_AUDIENCES).default('ALL'),
  questionAr: z.string().trim().min(3).max(250),
  questionEn: z.string().trim().max(250).default(''),
  answerAr: z.string().trim().min(3).max(4000),
  answerEn: z.string().trim().max(4000).default(''),
  keywords: z.string().trim().max(1000).nullable().optional(),
  requestKind: z.enum(SUPPORT_KINDS).nullable().optional(),
  sort: z.coerce.number().int().min(0).max(9999).default(100),
  isActive: z.boolean().default(true),
})

const SEEDED = 'support.faqSeeded'
let seededAt = 0
/** The first version (written by Claude) is made once per key: an answer staff deleted never comes back. */
export async function ensureArticles() {
  if (Date.now() - seededAt < 60_000) return
  seededAt = Date.now()
  const done = new Set(await getSetting<string[]>(SEEDED, []))
  const todo = DEFAULT_ARTICLES.filter((a) => !done.has(a.key))
  if (!todo.length) return
  const have = new Set((await prisma.helpArticle.findMany({ where: { key: { in: todo.map((a) => a.key) } }, select: { key: true } })).map((a) => a.key))
  for (const a of todo.filter((x) => !have.has(x.key))) {
    try { await prisma.helpArticle.create({ data: { ...a } }) } catch { /* made at the same moment */ }
  }
  await setSetting(SEEDED, [...done, ...todo.map((a) => a.key)])
}

const CAT_ORDER = (c: string) => { const i = (HELP_CATEGORIES as readonly string[]).indexOf(c); return i < 0 ? 99 : i }

/** The help page: active answers for this person (staff who manage it see the hidden ones too). */
export async function listArticles(opts: { role: string; manage: boolean }) {
  await ensureArticles()
  const rows = await prisma.helpArticle.findMany({ where: opts.manage ? {} : { isActive: true }, orderBy: [{ sort: 'asc' }, { createdAt: 'asc' }] })
  return rows
    .filter((a) => opts.manage || audienceFits(a.audience, opts.role))
    .sort((a, b) => CAT_ORDER(a.category) - CAT_ORDER(b.category) || a.sort - b.sort)
}

/** Answers that match what someone is writing (shown before they send). */
export async function suggestFor(text: string, role: string) {
  await ensureArticles()
  const rows = await prisma.helpArticle.findMany({ where: { isActive: true } })
  return matchArticles(text, rows, { role, limit: 3 }).map((a) => ({ id: a.id, questionEn: a.questionEn, questionAr: a.questionAr, answerEn: a.answerEn, answerAr: a.answerAr, requestKind: a.requestKind }))
}

export async function saveArticle(userId: string, id: string | null, input: unknown) {
  const v = articleSchema.parse(input)
  const data = { ...v, questionEn: v.questionEn || v.questionAr, answerEn: v.answerEn || v.answerAr, keywords: v.keywords ?? null, requestKind: v.requestKind ?? null }
  if (!id) return prisma.helpArticle.create({ data: { ...data, createdById: userId } as never, select: { id: true } })
  if (!(await prisma.helpArticle.findUnique({ where: { id }, select: { id: true } }))) throw new HelpError('NOT_FOUND', 'Answer not found · الإجابة مش موجودة')
  return prisma.helpArticle.update({ where: { id }, data: data as never, select: { id: true } })
}

export async function deleteArticle(id: string) {
  const r = await prisma.helpArticle.deleteMany({ where: { id } })
  if (!r.count) throw new HelpError('NOT_FOUND', 'Answer not found · الإجابة مش موجودة')
}

/** «Did this help?» / opened / «it answered me, no need to send» — simple counters for the report. */
export async function countArticle(id: string, what: 'view' | 'yes' | 'no' | 'deflect') {
  const field = what === 'view' ? 'views' : what === 'yes' ? 'helpful' : what === 'no' ? 'notHelpful' : 'deflected'
  const r = await prisma.helpArticle.updateMany({ where: { id, isActive: true }, data: { [field]: { increment: 1 } } })
  if (!r.count) throw new HelpError('NOT_FOUND', 'Answer not found · الإجابة مش موجودة')
}

/** The help page numbers for the report: what people read most, what answered them, what did not help. */
export async function helpStats() {
  const rows = await prisma.helpArticle.findMany({ where: { isActive: true }, select: { id: true, questionEn: true, questionAr: true, views: true, helpful: true, notHelpful: true, deflected: true } })
  const top = (k: 'views' | 'helpful' | 'notHelpful' | 'deflected') => [...rows].filter((r) => r[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 5)
  return {
    views: rows.reduce((s, r) => s + r.views, 0),
    helpful: rows.reduce((s, r) => s + r.helpful, 0),
    notHelpful: rows.reduce((s, r) => s + r.notHelpful, 0),
    deflected: rows.reduce((s, r) => s + r.deflected, 0),
    mostRead: top('views'),
    notHelping: top('notHelpful'),
  }
}

/** Quick replies for a request: every active SERVICE template, the support ones first, filled with this request's
 *  names (sender, child, group, branch, the staff member, today). */
export async function quickReplies(complaintId: string, staff: { id: string; name: string | null }) {
  await ensureBuiltIns()
  const c = await prisma.complaint.findUnique({ where: { id: complaintId }, select: { complainantName: true, studentId: true, classSectionId: true, campusId: true } })
  if (!c) throw new HelpError('NOT_FOUND', 'Request not found · الطلب مش موجود')
  const [student, group, campus, templates] = await Promise.all([
    c.studentId ? prisma.student.findUnique({ where: { id: c.studentId }, select: { firstName: true } }) : null,
    c.classSectionId ? prisma.classSection.findUnique({ where: { id: c.classSectionId }, select: { className: true, sectionName: true } }) : null,
    c.campusId ? prisma.campus.findUnique({ where: { id: c.campusId }, select: { name: true } }) : null,
    prisma.messageTemplate.findMany({ where: { isActive: true, purpose: 'SERVICE' }, orderBy: { updatedAt: 'desc' }, select: { id: true, key: true, nameEn: true, nameAr: true, bodyEn: true, bodyAr: true } }),
  ])
  const vars = {
    parent: c.complainantName.split(' ')[0], child: student?.firstName ?? '', group: group ? `${group.className} ${group.sectionName}`.trim() : '',
    branch: campus?.name ?? '', staff: (staff.name ?? '').split(' ')[0], date: cairoToday(),
  }
  return templates
    .sort((a, b) => Number(!(a.key ?? '').startsWith('SUPPORT_')) - Number(!(b.key ?? '').startsWith('SUPPORT_')))
    .map((t) => ({ id: t.id, key: t.key, nameEn: t.nameEn, nameAr: t.nameAr, textEn: fill(t.bodyEn || t.bodyAr, vars), textAr: fill(t.bodyAr || t.bodyEn, vars) }))
}
