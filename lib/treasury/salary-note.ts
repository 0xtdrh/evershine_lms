/**
 * Owner 8/12: a salary movement names the person paid. Only people who may read salaries see that name;
 * everyone else (e.g. a branch manager counting the cash box) sees «Salaries · مرتبات» with the amount, so the
 * balance and the daily count still add up. Permission = salaries:read (Permissions page, 4 levels).
 */
import { checkPermission } from '@/lib/rbac'

export const SALARY_NOTE = 'Salaries · مرتبات'

export const seesSalaryNames = (role: string) => checkPermission(role, 'salaries', 'read')

/** The note to show for one movement. */
export function movementNote(role: string, kind: string | null | undefined, note: string | null): string | null {
  return kind === 'SALARY' && !seesSalaryNames(role) ? SALARY_NOTE : note
}
