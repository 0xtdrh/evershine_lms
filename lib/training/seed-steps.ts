/** The steps of «بيانات التمرين» in their order (S2792). Shared by the page and the server. */
export const STEPS = ['MODULES', 'LESSON', 'GROUP', 'PACKAGES', 'KITS', 'PAYROLL'] as const
export type SeedStep = (typeof STEPS)[number]
export const isSeedStep = (v: unknown): v is SeedStep => STEPS.includes(v as SeedStep)
export const STEP_TEXT: Record<SeedStep, [string, string, string]> = {
  MODULES: ['Open the closed parts', 'فتح الأقسام المقفولة', '/dashboard/admin/platform'],
  LESSON: ['A course with a lesson plan and an exam', 'كورس فيه حصة بخطة وامتحان', '/dashboard/curriculum'],
  GROUP: ['A group with children', 'جروب بأطفال ومدرب', '/dashboard/groups'],
  PACKAGES: ['Two family packages', 'باقتين للعائلات', '/dashboard/family-packages'],
  KITS: ['Five kits to scan', '5 كيتات للمسح', '/dashboard/inventory'],
  PAYROLL: ['Pay deals and an advance', 'اتفاقات مرتبات وسلفة', '/dashboard/payroll?tab=deals'],
}
