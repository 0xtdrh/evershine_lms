/** The shapes the family booking screens read (from /api/guardian-portal/family*). Types only: no server code reaches the browser. */
import type { CourseCard, FamilyCoursePage } from '@/lib/accounts/journey'

export type PathRes = { token: string; slug: string; titleEn: string; titleAr: string; textEn: string; textAr: string; emoji: string | null; courseSlug: string | null; levelId: string | null }
export type Person = {
  key: string; memberId: string | null; studentId: string | null; firstName: string; lastName: string; dob: string | null; age: number | null; gender: string | null; isSelf: boolean
  registrationNumber: string | null; username?: string | null; path?: { track: PathRes | null; level: PathRes | null } | null
  /** the «which track?» test that fits this age (null = none published) */
  test?: string | null
}
export type { CourseCard, FamilyCoursePage }
