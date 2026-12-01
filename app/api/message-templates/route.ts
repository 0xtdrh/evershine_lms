/** 6-2 (S122): GET = the templates (+ the built-in ones, made the first time) · POST = a new template. RBAC message_templates. */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { listTemplates, saveTemplate } from '@/lib/messages/engine'
import { VARIABLES } from '@/lib/messages/render'
import { isAutoWhatsAppConfigured } from '@/lib/messaging/whatsapp'
import { fail, staff } from '@/lib/messages/http'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try {
    return successResponse({
      templates: await listTemplates(), variables: VARIABLES,
      services: { email: !!process.env.RESEND_API_KEY, whatsapp: isAutoWhatsAppConfigured() },
    })
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse(await saveTemplate(user!.id, null, await req.json())) } catch (e) { return fail(e) }
}
