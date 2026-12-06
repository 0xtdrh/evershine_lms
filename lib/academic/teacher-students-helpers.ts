/** Helpers of the teacher «My Students» page (moved out of the page: a Next page may only export the page). */

export interface Student {
  id: string
  registrationNumber: string
  rollNumber: string | null
  firstName: string
  lastName: string
  fatherName: string
  gender: string
  dateOfBirth: string
  enrollmentStatus: string
  profilePicture: string | null
  phoneNumber: string
  email: string | null
  section: string | null
  academicYear: string
  campus: { id: string; name: string; code: string; city: string }
  batch:  { id: string; name: string; code: string; academicYear: string }
  class:  { id: string; name: string; section: string; grade: number } | null
  house:  { id: string; name: string; color: string } | null
  enrollments?: Array<{
    id: string
    rollNumber: string
    status: string
    classSection: {
      id: string
      className: string
      sectionName: string
      shift: { name: string; code: string } | null
    }
  }>
}

export interface ClassRecord {
  id: string
  name: string
  section: string
  classSectionId: string | null
  legacyClassId: string | null
  batchId: string
  campusId: string
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const ENROLLMENT_STYLES: Record<string, string> = {
  ACTIVE:     'bg-emerald-100 text-emerald-800 border-emerald-200',
  SUSPENDED:  'bg-red-100 text-red-800 border-red-200',
  GRADUATED:  'bg-indigo-100 text-indigo-800 border-indigo-200',
  WITHDRAWN:  'bg-gray-100 text-gray-700 border-gray-200',
  ON_LEAVE:   'bg-amber-100 text-amber-800 border-amber-200',
}

export const GENDER_ICON: Record<string, string> = { MALE: '♂', FEMALE: '♀' }

export function appendTeacherStudentClassScope(
  params: URLSearchParams,
  classFilter: string,
  classes: ClassRecord[]
) {
  if (!classFilter) return

  const selectedClass = classes.find((entry) => entry.id === classFilter)
  if (selectedClass?.classSectionId) {
    params.set('classSectionId', selectedClass.classSectionId)
    return
  }

  params.set('classId', selectedClass?.legacyClassId ?? classFilter)
}

export function getStudentClassLabel(student: Student): string {
  if (student.class?.name) return student.class.name

  const section = student.enrollments?.[0]?.classSection
  // S46: session shifts are switched off — the group name is enough; no group = a dash (not the English «Unassigned»)
  if (!section) return '—'
  return `${section.className} (${section.sectionName})`
}

export function getStudentRollNumber(student: Student): string | null {
  return student.enrollments?.[0]?.rollNumber ?? student.rollNumber
}

export function getClassOptionLabel(classRecord: ClassRecord): string {
  const sectionSuffix = `(${classRecord.section})`
  return classRecord.name.trim().endsWith(sectionSuffix)
    ? classRecord.name
    : `${classRecord.name} ${sectionSuffix}`
}
