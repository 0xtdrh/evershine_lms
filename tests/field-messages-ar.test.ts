import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { localizeFieldMessage } from '@/lib/i18n/api-messages'
import { serverMessageAr } from '@/lib/i18n/server-messages-ar'
import { createStudentSchema } from '@/lib/validation/student'
import { createTeacherSchema } from '@/lib/validation/teacher'

// S1379: an empty form on an Arabic screen answered «Last name must be at least 2 characters» under the field
describe('field messages have Arabic', () => {
  for (const [name, schema] of Object.entries({ student: createStudentSchema, teacher: createTeacherSchema })) {
    it(name, () => {
      const empty = schema.safeParse({}), bad = schema.safeParse({ firstName: '', lastName: '', fullNameAr: '', fatherName: '', dateOfBirth: 'x', phoneNumber: '1', emergencyContact: '1', email: 'x', address: '', city: '', name: '', code: '', cnic: '1', qualification: '', designation: '', phone: '1', gender: 'x' })
      const msgs = [empty, bad].flatMap((r) => (r.success ? [] : r.error.issues.map((i) => i.message)))
      expect(msgs.length).toBeGreaterThan(0)
      expect([...new Set(msgs)].filter((m) => !/[\u0600-\u06FF]/.test(serverMessageAr(m) ?? localizeFieldMessage(m, 'ar')))).toEqual([])
    })
  }
  // the staff forms write their own checks inside the page: «City must be at least…» was still English (night test 25/12)
  it('the checks written inside the staff forms', () => {
    const msgs = ['app/dashboard/teachers/new/page.tsx', 'app/dashboard/teachers/[id]/edit/page.tsx', 'app/dashboard/students/admission/page.tsx'].flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/(?:min\(\d+|regex\(\/.*?\/|email\(|refine\(.*?)(?:, )?'([A-Z][^']+)'\)/g)].map((m) => m[1]))
    expect(msgs.length).toBeGreaterThan(5)
    expect([...new Set(msgs)].filter((m) => !/[\u0600-\u06FF]/.test(serverMessageAr(m) ?? localizeFieldMessage(m, 'ar')))).toEqual([])
  })
})
