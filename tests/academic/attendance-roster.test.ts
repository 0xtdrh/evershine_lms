import { describe, it, expect, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const { studentEnrollmentFindMany, timetableSlotFindFirst, subjectOfferingFindFirst, classSectionFindUnique, enrollmentAttendanceRecordFindMany } = vi.hoisted(() => ({
  studentEnrollmentFindMany: vi.fn(),
  timetableSlotFindFirst: vi.fn(),
  subjectOfferingFindFirst: vi.fn(),
  classSectionFindUnique: vi.fn(),
  enrollmentAttendanceRecordFindMany: vi.fn(),
}))

const { requireSessionMock, requirePermissionMock, getTeacherByUserIdMock, teacherCanAccessClassSectionMock } = vi.hoisted(() => ({
  requireSessionMock: vi.fn(async () => ({ session: { user: { id: 'teacher-1', role: 'TEACHER' } }, error: null })),
  requirePermissionMock: vi.fn(() => null),
  getTeacherByUserIdMock: vi.fn(async () => ({ id: 'teacher-1' })),
  teacherCanAccessClassSectionMock: vi.fn(async () => true),
}))

vi.mock('@/lib/prisma', () => ({
  prisma: {
    studentEnrollment: { findMany: studentEnrollmentFindMany, upsert: vi.fn() },
    timetableSlot: { findFirst: timetableSlotFindFirst },
    subjectOffering: { findFirst: subjectOfferingFindFirst },
    classSection: { findUnique: classSectionFindUnique, findFirst: vi.fn() },
    class: { findUnique: vi.fn() },
    student: { findMany: vi.fn(async () => []) },
    enrollmentAttendanceRecord: { findMany: enrollmentAttendanceRecordFindMany },
    academicYear: { findUnique: vi.fn() },
    // 2026-10-25: a substitute may open the group on the day he covers it (none here)
    substituteAssignment: { findFirst: vi.fn().mockResolvedValue(null), findMany: vi.fn().mockResolvedValue([]) },
    // F13 (final test 20/11): the group's own instructor whose absence that day was approved is refused (none here)
    teacherAbsence: { findFirst: vi.fn().mockResolvedValue(null) },
  },
}))

vi.mock('@/lib/excuses/engine', () => ({ excusesOn: vi.fn().mockResolvedValue(new Map()) }))
vi.mock('@/lib/family-packages/engine', () => ({ packageMarks: vi.fn().mockResolvedValue(new Map()) }))
vi.mock('@/lib/makeup/engine', () => ({ guestsOn: vi.fn().mockResolvedValue([]) }))
vi.mock('@/lib/online/engine', () => ({ onlineJoinsOn: vi.fn().mockResolvedValue(new Map()) }))
vi.mock('@/lib/delivery/session-modes', () => ({ sessionModeOn: vi.fn().mockResolvedValue('BRANCH'), studentModesOn: vi.fn().mockResolvedValue(new Map()) }))

vi.mock('@/lib/academic/engine', () => ({
  getActiveAcademicYear: vi.fn(async () => ({ id: 'year-1' })),
}))

vi.mock('@/lib/academic/api-helpers', () => ({
  requireSession: requireSessionMock,
  requirePermission: requirePermissionMock,
}))

vi.mock('@/lib/academic/teacher-scope', async () => {
  const actual = await vi.importActual<typeof import('@/lib/academic/teacher-scope')>('@/lib/academic/teacher-scope')
  return {
    ...actual,
    getTeacherByUserId: getTeacherByUserIdMock,
    teacherCanAccessClassSection: teacherCanAccessClassSectionMock,
  }
})

import { GET } from '@/app/api/enrollment-attendance/roster/route'

describe('attendance roster API', () => {
  it('allows teachers with valid access to fetch roster', async () => {
    teacherCanAccessClassSectionMock.mockResolvedValue(true)
    timetableSlotFindFirst.mockResolvedValue({ id: 'slot-1' })
    subjectOfferingFindFirst.mockResolvedValue(null)
    enrollmentAttendanceRecordFindMany.mockResolvedValue([])
    // 1st call: the active roster; 2nd call: withdrawn students who already have
    // a record on that date (none here).
    studentEnrollmentFindMany.mockResolvedValueOnce([
      {
        id: 'enroll-1',
        rollNumber: '123',
        student: { id: 'student-1', firstName: 'John', lastName: 'Doe' },
        classSection: { batch: { id: 'batch-1', name: 'Batch A' }, shift: { id: 'shift-1', name: 'Morning' } },
        attendanceRecords: [],
      },
    ]).mockResolvedValueOnce([])

    const request = new Request('http://localhost/api/enrollment-attendance/roster?classSectionId=section-1', {
      method: 'GET',
      headers: { Authorization: 'Bearer valid-token' },
    })

    const response = await GET(request as unknown as NextRequest)
    const json = await response.json()

    expect(json.success).toBe(true)
    expect(json.data.enrollments).toHaveLength(1)
    expect(json.data.enrollments[0].student.firstName).toBe('John')
  })

  it('denies access for teachers without valid access', async () => {
    teacherCanAccessClassSectionMock.mockResolvedValue(false)
    timetableSlotFindFirst.mockResolvedValue(null)
    subjectOfferingFindFirst.mockResolvedValue(null)

    const request = new Request('http://localhost/api/enrollment-attendance/roster?classSectionId=section-1', {
      method: 'GET',
      headers: { Authorization: 'Bearer valid-token' },
    })

    const response = await GET(request as unknown as NextRequest)
    const json = await response.json()

    expect(json.success).toBe(false)
    expect(json.error.message).toMatch(/^You are not assigned to this section/)
  })
})
