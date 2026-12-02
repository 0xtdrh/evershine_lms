/**
 * S144: act on one post.
 * POST { action: 'reply', body } — a reply under a question (a student's waits for an instructor while the setting says so)
 * POST { action: 'react', emoji } — 👏 🚀 💡 ⭐ (on / off)
 * POST { action: 'report', reason } — report the post
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { react, reply, report } from '@/lib/community/engine'
import { fail, signedIn } from '@/lib/community/http'

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('reply'), body: z.string().trim().min(2).max(2000) }),
  z.object({ action: z.literal('react'), emoji: z.string().max(8) }),
  z.object({ action: z.literal('report'), reason: z.string().trim().max(300).default('') }),
])

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const id = (await params).id
    const v = schema.parse(await request.json()) as z.infer<typeof schema>
    if (v.action === 'reply') return successResponse(await reply(user!, id, v.body!))
    if (v.action === 'react') return successResponse(await react(user!, id, v.emoji!))
    return successResponse(await report(user!, 'POST', id, v.reason ?? ''), 'Thank you — we will look at it · شكرًا — هنراجعها')
  } catch (e) { return fail(e) }
}
