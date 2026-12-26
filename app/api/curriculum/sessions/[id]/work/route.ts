/** S2771: GET what an exam would count here · PUT { kind: EXPLAIN | HOMEWORK | EXAM, minutes } — a setting (works on a published version too). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { curriculumViewer, readJson } from '@/lib/curriculum/api'
import { examCheck, saveWork } from '@/lib/exam/engine'
import { workSchema } from '@/lib/exam/rules'

type Ctx = { params: Promise<{ id: string }> }
async function guard(id: string) {
  const { v, err } = await curriculumViewer()
  if (err) return err
  if (!v!.canEdit && !v!.canApprove) return errors.forbidden('You cannot change curriculum settings · مش مسموحلك تغيّر إعدادات المنهج')
  return (await prisma.curriculumSession.count({ where: { id } })) ? null : errors.notFound('Session')
}
export async function GET(_: NextRequest, { params }: Ctx) {
  const { id } = await params
  return (await guard(id)) ?? successResponse(await examCheck(id))
}
export async function PUT(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const no = await guard(id)
  if (no) return no
  const { body, err } = await readJson(request)
  if (err) return err
  const p = workSchema.safeParse(body)
  return p.success ? successResponse(await saveWork(id, p.data), 'Saved') : errors.validation(p.error)
}
