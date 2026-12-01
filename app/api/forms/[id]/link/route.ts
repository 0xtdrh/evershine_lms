/** 6-1 forms (S125): the form's short link /s/<code> (made once) — forms:read. ?src= adds a source to it (a link per place it is shared). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { getForm } from '@/lib/forms/engine'
import { shortLinkFor } from '@/lib/forms/short-links'
import { fail, staff } from '@/lib/forms/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const f = await getForm(user!, (await params).id)
    const src = (req.nextUrl.searchParams.get('src') ?? '').replace(/[^\w-]/g, '').slice(0, 40)
    const path = `/f/${f.slug}${src ? `?src=${src}` : ''}`
    const link = await shortLinkFor(path, 'FORM', f.id, user!.id)
    return successResponse({ path, short: `/s/${link.code}`, clicks: link.clicks })
  } catch (e) { return fail(e) }
}
