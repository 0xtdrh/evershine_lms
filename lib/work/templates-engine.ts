/**
 * S151 (owner 3/12 «عايز أقدر أعمل قوالب لمشاريع»): project templates made and changed on the screen.
 * The 16 built-in templates stay in the code (lib/work/rules.ts); a saved row with the same key changes one, `active` false hides
 * it; a saved row with a new key is a new template. Who: work_tasks:update (managers). Pure rules: ./more-rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { WorkError } from './engine'
import { cleanTemplate, mergeTemplates } from './more-rules'
import { TEMPLATES, type ProjectTemplate } from './rules'

type User = { id: string; role: string }

export async function allTemplates() {
  const saved = await prisma.workTemplate.findMany({ select: { key: true, data: true, active: true } })
  return mergeTemplates(saved)
}

/** A template to make a project from (active only). */
export async function templateFor(key: string | null | undefined): Promise<ProjectTemplate | null> {
  if (!key) return null
  return (await allTemplates()).find((t) => t.key === key && t.active) ?? null
}

const mayEdit = (u: User) => checkPermission(u.role as never, 'work_tasks', 'update')

export async function saveTemplate(user: User, raw: unknown) {
  if (!mayEdit(user)) throw new WorkError('FORBIDDEN', 'Managers change templates · المديرين بس اللي بيعدّلوا القوالب')
  const r = cleanTemplate(raw)
  if (r.ok === false) throw new WorkError('INVALID', `Check: ${r.problems.join(', ')} · راجع: الاسم، الأيام، والمهام`)
  const { key, ...data } = r.value
  const save = () => prisma.workTemplate.upsert({ where: { key }, create: { key, data: data as object, active: true, updatedById: user.id }, update: { data: data as object, active: true, updatedById: user.id } })
  // two presses at the same moment: the second one finds the row just made → it saves over it
  await save().catch((e: { code?: string }) => { if (e?.code === 'P2002') return save(); throw e })
  return { key }
}

export async function setTemplateActive(user: User, key: string, active: boolean) {
  if (!mayEdit(user)) throw new WorkError('FORBIDDEN', 'Managers change templates · المديرين بس اللي بيعدّلوا القوالب')
  const builtIn = TEMPLATES.find((t) => t.key === key)
  const row = await prisma.workTemplate.findUnique({ where: { key } })
  if (!row && !builtIn) throw new WorkError('NOT_FOUND', 'Template not found · القالب مش موجود')
  if (row) await prisma.workTemplate.update({ where: { key }, data: { active, updatedById: user.id } })
  else await prisma.workTemplate.create({ data: { key, data: {} as object, active, updatedById: user.id } })
  return { key, active }
}

/** A built-in template goes back to its first version; a new one is deleted. */
export async function resetTemplate(user: User, key: string) {
  if (!mayEdit(user)) throw new WorkError('FORBIDDEN', 'Managers change templates · المديرين بس اللي بيعدّلوا القوالب')
  await prisma.workTemplate.deleteMany({ where: { key } })
  return { key }
}
