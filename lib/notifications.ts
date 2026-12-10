/**
 * S489 (8/12): the old template e-mails now go through the message templates system (lib/messages/engine.ts) — Arabic,
 * editable text (built-ins in lib/messages/system-emails.ts), visitor text escaped by emailHtml, every send in the message
 * log. Same function names as before so the 7 callers did not change. Each returns true when the e-mail was sent.
 */
import { ensureBuiltIns, sendTemplate } from '@/lib/messages/engine'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://evershine-lms-technova.vercel.app'

async function send(key: string, email: string | null | undefined, vars: Record<string, string>, related?: { type: string; id: string }) {
  if (!email) return false
  try {
    await ensureBuiltIns()
    const r = await sendTemplate(key, { email, lang: 'ar' }, vars, { relatedType: related?.type, relatedId: related?.id, origin: APP_URL })
    return r.some((x) => x.status === 'SENT')
  } catch (e) {
    console.error('[SYSTEM_EMAIL]', key, e)
    return false
  }
}
const admin = () => process.env.ADMIN_NOTIFICATION_EMAIL
const reason = (r?: string | null) => (r?.trim() ? { reasonEn: `\n\nReason: ${r.trim()}`, reasonAr: `\n\nالسبب: ${r.trim()}` } : { reasonEn: '', reasonAr: '' })
const position = (t: string) => (t === 'TEACHER' ? 'مدرب / Instructor' : t === 'ACCOUNTANT' ? 'حسابات / Accounts' : 'إدارة / Office')

export const sendPendingNotification = (email: string, name: string) => send('ADMISSION_RECEIVED', email, { name })
export const sendApprovalNotification = (email: string, name: string, registrationNumber: string) =>
  send('ADMISSION_APPROVED', email, { name, reg: registrationNumber, link: `${APP_URL}/login` })
export const sendCancellationNotification = (email: string, name: string, why?: string) => send('ADMISSION_DECLINED', email, { name, ...reason(why) })

export const sendInquiryAckNotification = (email: string, name: string) => send('INQUIRY_RECEIVED', email, { name })
export const sendInquiryReplyNotification = (email: string, name: string, replyText: string) => send('INQUIRY_REPLY', email, { name, reply: replyText })
export const sendAdminInquiryAlert = (name: string, phone: string, message: string) =>
  send('ADMIN_NEW_INQUIRY', admin(), { name, phone, message: message.length > 200 ? `${message.slice(0, 200)}…` : message, link: `${APP_URL}/dashboard/leads` })
export const sendAdminAdmissionAlert = (studentName: string, level: string, applicationId: string) =>
  send('ADMIN_NEW_ADMISSION', admin(), { name: studentName, level, ref: applicationId, link: `${APP_URL}/dashboard/admissions` })

export const sendStaffPendingNotification = (email: string, name: string, applicantType: string) => send('STAFF_APP_RECEIVED', email, { name, position: position(applicantType) })
export const sendAdminStaffAlert = (name: string, applicantType: string, applicationId: string) =>
  send('ADMIN_NEW_STAFF_APP', admin(), { name, position: position(applicantType), ref: applicationId, link: `${APP_URL}/dashboard/leads` })
export const sendStaffApprovalNotification = (email: string, name: string, employeeId: string, role: string) =>
  send('STAFF_APP_APPROVED', email, { name, employeeId, position: position(role), link: `${APP_URL}/login` })
export const sendStaffDeclineNotification = (email: string, name: string, why: string) => send('STAFF_APP_DECLINED', email, { name, ...reason(why) })
export function sendStaffInterviewNotification(email: string, name: string, interviewDate: string, instructions?: string) {
  const d = new Date(interviewDate)
  const when = Number.isNaN(d.getTime()) ? interviewDate
    : d.toLocaleString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
  const notes = instructions?.trim() ? { notesEn: `\n\nNotes: ${instructions.trim()}`, notesAr: `\n\nملاحظات: ${instructions.trim()}` } : { notesEn: '', notesAr: '' }
  return send('STAFF_INTERVIEW', email, { name, when, ...notes })
}
