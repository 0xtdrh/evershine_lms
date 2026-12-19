/**
 * Item 6 batch 6-2 (S122, owner 1/12): one place for every message template (e-mail, WhatsApp, the bell). Pure rules:
 * the variables a template may use ({child}, {course} …), filling them, safe e-mail HTML, the WhatsApp text, checks.
 * Tests: tests/messages-render.test.ts.
 */

export const CHANNELS = ['EMAIL', 'WHATSAPP', 'NOTIFY'] as const
export type Channel = (typeof CHANNELS)[number]

/** SERVICE = about something the family asked for or has (an invoice, a session, their form) · MARKETING = news and
 *  offers: only to people who agreed, always with «stop these messages» (S123). */
export const PURPOSES = ['SERVICE', 'MARKETING'] as const
export type Purpose = (typeof PURPOSES)[number]

/** The variables a template may use, with an example (the preview fills them with the example). */
export const VARIABLES: Record<string, { en: string; ar: string; example: string }> = {
  parent: { en: 'Parent / sender name', ar: 'اسم ولي الأمر / الراسل', example: 'منى' },
  // S1331: the event guest's passport
  event: { en: 'Event', ar: 'اسم الفعالية', example: 'يوم الروبوتات المفتوح' },
  codeEn: { en: 'Discount code line (English)', ar: 'سطر كود الخصم (إنجليزي)', example: 'Your code TN-ABC: 20% off until 2026-12-25.' },
  codeAr: { en: 'Discount code line (Arabic)', ar: 'سطر كود الخصم (عربي)', example: 'كود الخصم TN-ABC: 20% لحد 2026-12-25.' },
  child: { en: 'Child name(s)', ar: 'اسم الطفل (أو الأطفال)', example: 'ياسين' },
  form: { en: 'Form title', ar: 'اسم الفورم', example: 'عايز أسجّل ابني' },
  course: { en: 'Course / level', ar: 'الكورس / المستوى', example: 'روبوتكس ليفل 1' },
  group: { en: 'Group', ar: 'الجروب', example: 'Robotics A' },
  branch: { en: 'Branch', ar: 'الفرع', example: 'الكوثر' },
  date: { en: 'Date', ar: 'التاريخ', example: '2026-12-05' },
  time: { en: 'Time', ar: 'الساعة', example: '4:00 م' },
  amount: { en: 'Amount', ar: 'المبلغ', example: '1,200 جنيه' },
  link: { en: 'A link (form, invoice, page)', ar: 'لينك (فورم، فاتورة، صفحة)', example: 'https://technova.example/s/abc123' },
  code: { en: 'A code (discount, referral)', ar: 'كود (خصم، ترشيح)', example: 'TN-SUMMER' },
  staff: { en: 'Staff member name', ar: 'اسم الموظف', example: 'نورهان' },
  // S489: the system e-mails (admissions, website messages, job applications)
  name: { en: 'Name of the person', ar: 'اسم الشخص', example: 'سارة أحمد' },
  reg: { en: 'Registration number', ar: 'رقم القيد', example: 'TN/2026/0042' },
  reasonEn: { en: 'Reason line (English)', ar: 'سطر السبب (إنجليزي)', example: 'Reason: the group is full' },
  reasonAr: { en: 'Reason line (Arabic)', ar: 'سطر السبب (عربي)', example: 'السبب: الجروب كامل' },
  reply: { en: 'Our answer', ar: 'ردنا', example: 'أيوه، في جروب يوم السبت.' },
  position: { en: 'Job', ar: 'الوظيفة', example: 'مدرب / Instructor' },
  employeeId: { en: 'Employee number', ar: 'رقم الموظف', example: 'TN-STF-0007' },
  when: { en: 'Date and time', ar: 'الميعاد', example: 'السبت 12 ديسمبر 2026، 11:00 ص' },
  notesEn: { en: 'Notes line (English)', ar: 'سطر الملاحظات (إنجليزي)', example: 'Notes: bring your laptop' },
  notesAr: { en: 'Notes line (Arabic)', ar: 'سطر الملاحظات (عربي)', example: 'ملاحظات: هات اللابتوب' },
  phone: { en: 'Phone number', ar: 'رقم الموبايل', example: '01012345678' },
  message: { en: 'The message they wrote', ar: 'الرسالة اللي كتبوها', example: 'عايز أعرف المواعيد' },
  level: { en: 'Level', ar: 'المستوى', example: 'Level 1' },
  ref: { en: 'Request number', ar: 'رقم الطلب', example: 'cmx…' },
  // S1127: partner money messages
  number: { en: 'Statement number', ar: 'رقم الكشف', example: 'TN-PST-2026-00012' },
  days: { en: 'Days', ar: 'عدد الأيام', example: '7 أيام' },
}
export type Vars = Partial<Record<keyof typeof VARIABLES | string, string | number | null | undefined>>

const TOKEN = /\{([a-zA-Z_]{2,20})\}/g

/** The variables a text uses. */
export function variablesIn(text: string): string[] {
  return [...new Set([...text.matchAll(TOKEN)].map((m) => m[1]))]
}

/** Problems in a template (unknown variables, empty text, too long for WhatsApp). */
export function checkTemplate(t: { bodyEn: string; bodyAr: string; subjectEn?: string | null; subjectAr?: string | null; channels: Channel[] }): string[] {
  const out: string[] = []
  const all = `${t.bodyEn} ${t.bodyAr} ${t.subjectEn ?? ''} ${t.subjectAr ?? ''}`
  for (const v of variablesIn(all)) if (!VARIABLES[v]) out.push(`Unknown variable {${v}} · متغيّر مش معروف {${v}}`)
  if (!t.bodyEn.trim() && !t.bodyAr.trim()) out.push('Write the message · اكتب الرسالة')
  if (!t.channels.length) out.push('Choose at least one way to send · اختار طريقة إرسال واحدة على الأقل')
  if (t.channels.includes('EMAIL') && !(t.subjectEn?.trim() || t.subjectAr?.trim())) out.push('An e-mail needs a subject · الإيميل محتاج عنوان')
  if (t.channels.includes('WHATSAPP') && Math.max(t.bodyEn.length, t.bodyAr.length) > 1000) out.push('Too long for WhatsApp (1000 letters) · طويلة على الواتساب (1000 حرف)')
  return out
}

/** Fill the variables (missing ones become empty, never «{child}»). */
export function fill(text: string, vars: Vars): string {
  return text.replace(TOKEN, (_, k: string) => {
    const v = vars[k]
    return v === undefined || v === null ? '' : String(v)
  }).replace(/[ \t]{2,}/g, ' ').trim()
}

/** The text in a language, falling back to the other one. */
export function pick(en: string | null | undefined, ar: string | null | undefined, lang: 'en' | 'ar'): string {
  return (lang === 'ar' ? ar || en : en || ar) || ''
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/** A safe branded e-mail: the text is escaped (people type names), links become buttons, Arabic is right to left. */
export function emailHtml(o: { body: string; lang: 'en' | 'ar'; logoUrl?: string; unsubscribeUrl?: string | null }): string {
  const dir = o.lang === 'ar' ? 'rtl' : 'ltr'
  const paragraphs = esc(o.body).split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;line-height:1.7">${p.replace(/\n/g, '<br>').replace(/(https?:\/\/[^\s<]+)/g, (u) => `<a href="${u}" style="color:#1E7FA0">${u}</a>`)}</p>`).join('')
  const foot = o.unsubscribeUrl
    ? `<p style="margin:18px 0 0;font-size:12px;color:#94a3b8"><a href="${esc(o.unsubscribeUrl)}" style="color:#94a3b8">${o.lang === 'ar' ? 'مش عايز توصلك رسايل العروض؟ اضغط هنا' : 'Stop receiving news and offers'}</a></p>`
    : ''
  return `<!doctype html><html dir="${dir}" lang="${o.lang}"><body style="margin:0;background:#f1f5f9;font-family:Tahoma,Arial,sans-serif;color:#0f172a">`
    + `<div style="max-width:560px;margin:0 auto;padding:24px 16px"><div style="background:#fff;border-radius:16px;padding:24px;direction:${dir};text-align:${o.lang === 'ar' ? 'right' : 'left'}">`
    + (o.logoUrl ? `<img src="${esc(o.logoUrl)}" alt="TechNova" style="height:40px;margin-bottom:16px">` : '')
    + paragraphs + foot + `</div><p style="text-align:center;font-size:11px;color:#94a3b8;margin-top:12px">TechNova</p></div></body></html>`
}

/** A wa.me link with the text ready (staff send it with one click while there is no WhatsApp API). */
export function whatsappLink(phone: string, text: string): string | null {
  const d = phone.replace(/\D/g, '')
  const intl = d.startsWith('0') && d.length === 11 ? `20${d.slice(1)}` : d.startsWith('20') || d.length > 11 ? d : null
  return intl ? `https://wa.me/${intl}?text=${encodeURIComponent(text)}` : null
}

/** Marketing messages only to people who said yes and did not say stop (S123). Service messages always. */
export function maySend(purpose: Purpose, consent: 'YES' | 'NO' | null): boolean {
  return purpose === 'SERVICE' || consent === 'YES'
}
