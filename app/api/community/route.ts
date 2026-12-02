/**
 * S144 safe community.
 * GET  ?scope=COMPANY|TRACK:<id>|PLACE:<id>&kind=&challengeId= — the feed + the communities this person sees + who they are
 * POST — a student posts { kind: PROJECT | QUESTION | ENTRY, scope, title, body?, link?, submissionId?, challengeId?, anonymous? }
 *        (always waits for an instructor)
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, successResponse } from '@/lib/api-response'
import { communitySettings, createPost, feed, isModerator, scopeNames, viewer } from '@/lib/community/engine'
import { POST_KINDS } from '@/lib/community/rules'
import { fail, signedIn } from '@/lib/community/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    const v = await viewer(user!)
    const [data, scopes, settings] = await Promise.all([
      feed(user!, { scope: sp.get('scope'), kind: sp.get('kind'), challengeId: sp.get('challengeId') }),
      scopeNames(v.scopes),
      communitySettings(),
    ])
    return successResponse({
      ...data, scopes, who: v.kind, enabled: settings.enabled,
      noMarketing: v.kind === 'STUDENT' ? !!v.child?.noMarketing : false,
      moderator: isModerator(user!.role), manager: checkPermission(user!.role as never, 'community', 'approve'), canCreateChallenges: checkPermission(user!.role as never, 'community', 'create') && v.kind === 'STAFF',
    })
  } catch (e) { return fail(e) }
}

const postSchema = z.object({
  kind: z.enum(POST_KINDS),
  scope: z.string().max(60).default('COMPANY'),
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().max(3000).nullable().optional(),
  link: z.string().trim().max(500).nullable().optional(),
  submissionId: z.string().max(40).nullable().optional(),
  challengeId: z.string().max(40).nullable().optional(),
  anonymous: z.boolean().optional(),
})

export async function POST(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const v = postSchema.parse(await request.json())
    return createdResponse(await createPost(user!, v as never), 'Sent — an instructor will look at it first · اتبعت — المدرب هيشوفه الأول')
  } catch (e) { return fail(e) }
}
