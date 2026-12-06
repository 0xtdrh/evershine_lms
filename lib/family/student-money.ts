/**
 * What money does a STUDENT see in their own portal? (owner 7/12)
 * - The parent chooses two switches per child: invoices (`Student.invoicesVisibleToStudent`) and the wallet
 *   (`Student.walletVisibleToStudent`, phase B).
 * - A student with NO parent / guardian account always sees both — nobody else could look after them.
 * Every student money route asks `studentMoneyView` (one rule).
 */
import { prisma } from '@/lib/prisma'

/** Pure: a switch only counts when a family account exists to make that choice. */
export const studentSees = (switchOn: boolean, hasFamilyAccount: boolean) => !hasFamilyAccount || switchOn

export interface StudentMoneyView { studentId: string; invoices: boolean; wallet: boolean; hasFamilyAccount: boolean }

/** An ACTIVE parent / guardian account linked to the child (a closed account cannot look after them). */
const familyAccount = { OR: [{ parents: { some: { user: { isActive: true } } } }, { guardians: { some: { user: { isActive: true } } } }] }

async function viewOf(where: { userId: string } | { id: string }): Promise<StudentMoneyView | null> {
  const s = await prisma.student.findFirst({ where, select: { id: true, invoicesVisibleToStudent: true, walletVisibleToStudent: true } })
  if (!s) return null
  const hasFamilyAccount = !!(await prisma.student.findFirst({ where: { id: s.id, ...familyAccount }, select: { id: true } }))
  return {
    studentId: s.id,
    hasFamilyAccount,
    invoices: studentSees(s.invoicesVisibleToStudent, hasFamilyAccount),
    wallet: studentSees(s.walletVisibleToStudent, hasFamilyAccount),
  }
}

/** The signed-in student's view (null = no student row for this account). */
export const studentMoneyView = (userId: string) => viewOf({ userId })
/** The same rule for a known student id. */
export const studentMoneyViewById = (studentId: string) => viewOf({ id: studentId })
