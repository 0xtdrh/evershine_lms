/**
 * 9-ب batch 3 (10/12): one design. PUT { name, isDefault, design } · PATCH { isDefault } · DELETE = retire (kept for the
 * certificates already printed with it; never deleted). certificates:approve.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { saveDesign } from '@/lib/certificates/templates'
import { CertificateError } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

async function gate() {
  const { session, error } = await requireSession()
  if (error) return { error }
  if (!checkPermission(session!.user.role as never, 'certificates', 'approve')) return { error: errors.forbidden() }
  return { userId: session!.user.id as string }
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(); if (g.error) return g.error
  const { id } = await params
  if (!(await prisma.certificateTemplate.findUnique({ where: { id }, select: { id: true } }))) return errors.notFound('Design')
  let body: { name?: string; isDefault?: boolean; design?: Record<string, unknown> }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  try {
    return successResponse(await saveDesign(g.userId!, { id, name: body.name ?? '', isDefault: body.isDefault, design: body.design ?? {} }))
  } catch (err) {
    if (err instanceof CertificateError) return errors.badRequest(`${err.en} | ${err.ar}`)
    console.error('[CERT_DESIGN]', err)
    return errors.internal()
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(); if (g.error) return g.error
  const { id } = await params
  let body: { isDefault?: boolean }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  if (!body.isDefault) return errors.badRequest('Only «make default» is allowed here')
  const t = await prisma.certificateTemplate.findUnique({ where: { id }, select: { isActive: true } })
  if (!t?.isActive) return errors.notFound('Design')
  await prisma.$transaction([
    prisma.certificateTemplate.updateMany({ where: { isDefault: true }, data: { isDefault: false } }),
    prisma.certificateTemplate.update({ where: { id }, data: { isDefault: true } }),
  ])
  return successResponse({ ok: true })
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate(); if (g.error) return g.error
  const { id } = await params
  const t = await prisma.certificateTemplate.findUnique({ where: { id }, select: { isDefault: true } })
  if (!t) return errors.notFound('Design')
  if (t.isDefault) return errors.badRequest('Make another design the default first · خلّي تصميم تاني هو الأساسي الأول')
  await prisma.certificateTemplate.update({ where: { id }, data: { isActive: false } })
  return successResponse({ ok: true })
}
