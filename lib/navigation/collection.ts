/**
 * S2532 (night tests 25/12): «التحصيل» has two screens — the finance workspace (Super Admin / Admin / Accountant only) and the invoices
 * page where the front desk takes a payment. The phone bar, the home card and «your work today» sent the secretary and the branch
 * manager to the first one: «مش مسموحلك» on the button they press all day. Every link to collection comes from here.
 */
export const FINANCE_WORKSPACE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'ACCOUNTANT']

export const collectionHref = (role: string | null | undefined): string =>
  FINANCE_WORKSPACE_ROLES.includes(String(role ?? '')) ? '/dashboard/accountant/fees' : '/dashboard/fees'
