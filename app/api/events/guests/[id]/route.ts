/** S1331: POST { action } on one guest's passport — whatsapp (the right message for now) / called / link (a new one, the old stops) / convert. */
import { publicOrigin } from '@/lib/http/origin'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { convertGuest, followed, newLink, whatsappFor } from '@/lib/events/guest-staff'

const schema = z.object({ action: z.enum(['whatsapp', 'called', 'link', 'convert']), note: z.string().max(300).nullish() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = schema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const { id } = await params
  try {
    switch (v.data.action) {
      case 'whatsapp': return successResponse(await whatsappFor(user!, id, publicOrigin(req.headers, req.nextUrl.origin, process.env)))
      case 'called': return successResponse(await followed(user!, id, v.data.note))
      case 'link': return successResponse(await newLink(user!, id, publicOrigin(req.headers, req.nextUrl.origin, process.env)))
      case 'convert': return successResponse(await convertGuest(user!, id))
    }
  } catch (e) { return fail(e) }
}
