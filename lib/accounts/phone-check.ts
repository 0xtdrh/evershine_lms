/**
 * S1312 (owner 18/12): anybody can open an account on the website with a real parent's mobile. Before the branch links a
 * child to such an account (opened online, never confirmed = Guardian.phoneCheckNeeded), the desk calls the parent and
 * presses «I confirmed» (`phoneConfirmed: true`); the account is then marked as confirmed. A WhatsApp code will replace the
 * call later — a parent without WhatsApp keeps the call.
 */
import { prisma } from '@/lib/prisma'
import { phoneVariants } from '@/lib/portal-login'

export const PHONE_CHECK_CODE = 'PHONE_CHECK'

export const phoneCheckMessage = (name: string) =>
  `This mobile has an account opened online (${name}) that nobody confirmed yet. Call the parent on it, make sure it is really them, then confirm · الرقم ده عليه حساب اتفتح أونلاين (${name}) ومحدش أكّده لسه. كلّم الأب على الرقم، اتأكد إنه هو، وبعدين دوس «اتأكدت»`

/** The unconfirmed online account on this mobile, if any. */
export async function unconfirmedAccount(phone: string | null | undefined) {
  if (!phone) return null
  const g = await prisma.guardian.findFirst({
    where: { phoneNumber: { in: phoneVariants(phone) }, phoneCheckNeeded: true },
    select: { id: true, firstName: true, lastName: true },
  })
  return g ? { id: g.id, name: `${g.firstName ?? ''} ${g.lastName ?? ''}`.trim() } : null
}

/** After the desk confirmed it on the phone. */
export async function markPhoneConfirmed(guardianId: string) {
  await prisma.guardian.updateMany({ where: { id: guardianId, phoneCheckNeeded: true }, data: { phoneCheckNeeded: false } })
}
