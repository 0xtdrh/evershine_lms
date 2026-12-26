/** 6-4 CRM: GET = the files (crm:read, filters) · POST = a new file by hand (crm:create; the same mobile = the same file). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { KINDS, listContacts, touchContact } from '@/lib/crm/engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  const p = new URL(req.url).searchParams
  const g = (k: string) => p.get(k) || undefined
  try {
    return successResponse(await listContacts(user!, { q: g('q'), kind: g('kind'), status: g('status'), heat: g('heat'), owner: g('owner'), source: g('source'), stage: g('stage'), late: p.get('late') === '1', take: Number(p.get('take') || 60), skip: Number(p.get('skip') || 0) }))
  } catch (e) { return fail(e) }
}

const newSchema = z.object({
  kind: z.enum(KINDS), name: z.string().trim().min(2).max(160), orgName: z.string().trim().max(160).nullish(),
  phone: z.string().trim().min(8).max(20), email: z.string().trim().email().max(160).nullish().or(z.literal('')),
  campusId: z.string().nullish(), source: z.string().max(40).nullish(), note: z.string().max(2000).nullish(), adLinkId: z.string().max(40).nullish(),
})

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try {
    const v = newSchema.parse(await req.json())
    // S1322: a new file goes into one of the person's own branches
    if (v.campusId) await (await import('@/lib/crm/engine')).mayPlaceAt(user!, v.campusId)
    const adLinkId = v.adLinkId && (await (await import('@/lib/prisma')).prisma.adLink.count({ where: { id: v.adLinkId } })) ? v.adLinkId : null
    const id = await touchContact({ adLinkId, kind: v.kind, name: v.name, orgName: v.orgName ?? null, phone: v.phone, email: v.email || null, campusId: v.campusId ?? null, source: v.source || 'STAFF', byUserId: user!.id, event: v.note ? { kind: 'NOTE', note: v.note } : undefined })
    if (!id) return fail(new (await import('@/lib/crm/engine')).CrmError('INVALID', 'Write a valid mobile · اكتب موبايل صحيح'))
    return createdResponse({ id })
  } catch (e) { return fail(e) }
}
