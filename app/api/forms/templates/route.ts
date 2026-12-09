/** 6-1 forms: the ready templates (forms:read). */
import { successResponse } from '@/lib/api-response'
import { TEMPLATES, TEMPLATE_GROUPS } from '@/lib/forms/templates'
import { staff } from '@/lib/forms/http'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  return successResponse({
    groups: TEMPLATE_GROUPS,
    // owner 9/12: photo consent lives inside the privacy policy (changes = call the branch) → no separate photo form
    templates: TEMPLATES.filter((t) => t.key !== 'PHOTO_CONSENT').map((t) => ({ key: t.key, group: t.group, icon: t.icon, titleEn: t.titleEn, titleAr: t.titleAr, goal: t.goal, questions: t.fields.length })),
  })
}
