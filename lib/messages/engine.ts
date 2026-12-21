/**
 * Item 6 batch 6-2 (S122 / S123, owner 1/12): the message templates centre — list / save templates, send one to a
 * person by every way the template allows, and the yes / no to news and offers.
 *   - NOTIFY: the bell of the person's account (Arabic + English).
 *   - EMAIL: through Resend (lib/email.ts) when RESEND_API_KEY is set; else logged as SKIPPED.
 *   - WHATSAPP: automatic with the WhatsApp API (lib/messaging/whatsapp.ts); until then a wa.me link for staff (MANUAL).
 * Never put a password link in a template sent to a typed e-mail (owner 1/12: a typed address proves nothing).
 * Pure rules: ./render.ts.
 */
import { createHash, randomBytes } from 'crypto'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { sendEmail } from '@/lib/email'
import { isAutoWhatsAppConfigured, sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { notifyUsers } from '@/lib/notifications/events'
import { SYSTEM_EMAILS } from './system-emails'
import { GUEST_TEMPLATES } from '@/lib/events/guest-messages'
import { GO_TEMPLATES } from '@/lib/events/go-messages'
import { WAITING_TEMPLATES } from '@/lib/waiting/message-texts'
import { PARTNER_TEMPLATES } from '@/lib/partner-portal/message-texts'
import { CHANNELS, PURPOSES, checkTemplate, emailHtml, fill, maySend, pick, whatsappLink, type Channel, type Purpose, type Vars } from './render'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')

export const templateInputSchema = z.object({
  nameEn: z.string().trim().max(120).default(''),
  nameAr: z.string().trim().min(1).max(120),
  purpose: z.enum(PURPOSES).default('SERVICE'),
  channels: z.array(z.enum(CHANNELS)).min(1).max(3),
  subjectEn: z.string().trim().max(200).nullable().optional(),
  subjectAr: z.string().trim().max(200).nullable().optional(),
  bodyEn: z.string().trim().max(4000).default(''),
  bodyAr: z.string().trim().max(4000).default(''),
  isActive: z.boolean().default(true),
})
export type TemplateInput = z.infer<typeof templateInputSchema>

export class MessageError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID' | 'BUILT_IN', message: string) { super(message) }
}

/** Built-in templates the system uses (made the first time the list is opened; staff may change their text). */
export const BUILT_IN: (TemplateInput & { key: string })[] = [
  { key: 'FORM_THANKS', nameEn: 'Thanks for your form', nameAr: 'شكرًا على الفورم', purpose: 'SERVICE', channels: ['EMAIL', 'NOTIFY'], isActive: true,
    subjectEn: 'We got your answer — {form}', subjectAr: 'وصلنا ردك — {form}',
    bodyEn: 'Hello {parent},\n\nWe got your answer to «{form}». Our team will contact you soon.\n\nTechNova',
    bodyAr: 'أهلاً {parent}،\n\nوصلنا ردك على «{form}». فريقنا هيتواصل معاك قريب.\n\nTechNova' },
  { key: 'FORM_FOLLOW_UP', nameEn: 'We tried to reach you', nameAr: 'حاولنا نكلّمك', purpose: 'SERVICE', channels: ['WHATSAPP'], isActive: true,
    subjectEn: null, subjectAr: null,
    bodyEn: 'Hello {parent} 👋 this is {staff} from TechNova about «{form}». When is a good time to call you?',
    bodyAr: 'أهلاً {parent} 👋 معاك {staff} من TechNova بخصوص «{form}». إمتى وقت مناسب نكلّمك؟' },
  { key: 'NEWS', nameEn: 'News and offers', nameAr: 'أخبار وعروض', purpose: 'MARKETING', channels: ['EMAIL', 'WHATSAPP'], isActive: true,
    subjectEn: 'New at TechNova', subjectAr: 'جديد في TechNova',
    bodyEn: 'Hello {parent},\n\nNew at TechNova: …\n\n{link}', bodyAr: 'أهلاً {parent}،\n\nجديد في TechNova: …\n\n{link}' },
  // S142 (owner 2/12): quick replies for support requests (the reply box offers every active SERVICE template, these first)
  { key: 'SUPPORT_RECEIVED', nameEn: 'Support: we got it', nameAr: 'الدعم: وصلنا طلبك', purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn: null, subjectAr: null,
    bodyEn: 'Hello {parent}, we got your request and we are working on it. We will reply here as soon as possible. — {staff}',
    bodyAr: 'أهلاً {parent}، وصلنا طلبك وبنشتغل عليه، وهنرد عليك هنا في أقرب وقت. — {staff}' },
  { key: 'SUPPORT_DETAILS', nameEn: 'Support: more details please', nameAr: 'الدعم: محتاجين تفاصيل', purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn: null, subjectAr: null,
    bodyEn: 'Hello {parent}, to help you we need a few more details: which page, what you pressed, and a screenshot if you can.',
    bodyAr: 'أهلاً {parent}، علشان نقدر نساعدك محتاجين تفاصيل أكتر: أنهي صفحة، ضغطت على إيه، وصورة للشاشة لو تقدر.' },
  { key: 'SUPPORT_CALL', nameEn: 'Support: we will call you', nameAr: 'الدعم: هنكلّمك', purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn: null, subjectAr: null,
    bodyEn: 'Hello {parent}, we will call you today to understand it better. — {staff}',
    bodyAr: 'أهلاً {parent}، هنكلّمك النهارده علشان نفهم الموضوع أكتر. — {staff}' },
  { key: 'SUPPORT_SOLVED', nameEn: 'Support: solved', nameAr: 'الدعم: اتحلّت', purpose: 'SERVICE', channels: ['NOTIFY'], isActive: true, subjectEn: null, subjectAr: null,
    bodyEn: 'Hello {parent}, it is solved ✅ If anything is still not right, tell us here.',
    bodyAr: 'أهلاً {parent}، المشكلة اتحلّت ✅ لو لسه في حاجة مش مظبوطة قولنا هنا.' },
  // S489: the old template e-mails (admissions, website messages, job applications)
  ...SYSTEM_EMAILS,
  ...WAITING_TEMPLATES,
  ...GUEST_TEMPLATES, // S1331
  ...GO_TEMPLATES, // continue in a group (21/12)
  ...PARTNER_TEMPLATES, // S1127
]

export async function ensureBuiltIns() {
  const have = await prisma.messageTemplate.findMany({ where: { key: { in: BUILT_IN.map((b) => b.key) } }, select: { key: true } })
  for (const b of BUILT_IN.filter((x) => !have.some((h) => h.key === x.key))) {
    try { await prisma.messageTemplate.create({ data: { ...b, channels: b.channels } as never }) } catch { /* made at the same moment */ }
  }
}

export async function listTemplates() {
  await ensureBuiltIns()
  return prisma.messageTemplate.findMany({ orderBy: [{ key: 'asc' }, { updatedAt: 'desc' }] })
}

export async function saveTemplate(userId: string, id: string | null, input: unknown) {
  const v = templateInputSchema.parse(input)
  const problems = checkTemplate({ bodyEn: v.bodyEn ?? '', bodyAr: v.bodyAr ?? '', subjectEn: v.subjectEn, subjectAr: v.subjectAr, channels: v.channels as Channel[] })
  if (problems.length) throw new MessageError('INVALID', problems.join(' — '))
  const data = { ...v, channels: v.channels, subjectEn: v.subjectEn ?? null, subjectAr: v.subjectAr ?? null } as never
  if (!id) return prisma.messageTemplate.create({ data: { ...(data as object), createdById: userId } as never, select: { id: true } })
  if (!(await prisma.messageTemplate.findUnique({ where: { id }, select: { id: true } }))) throw new MessageError('NOT_FOUND', 'Template not found · القالب مش موجود')
  return prisma.messageTemplate.update({ where: { id }, data, select: { id: true } })
}

export async function deleteTemplate(id: string) {
  const t = await prisma.messageTemplate.findUnique({ where: { id }, select: { key: true } })
  if (!t) throw new MessageError('NOT_FOUND', 'Template not found · القالب مش موجود')
  if (t.key) throw new MessageError('BUILT_IN', 'A built-in template can be changed or switched off, not deleted · القالب الأساسي يتعدّل أو يتقفل، مايتمسحش')
  await prisma.messageTemplate.delete({ where: { id } })
}

// ── yes / no to news and offers (S123) ──────────────────────────────────────

const contactKey = (c: string) => (c.includes('@') ? c.trim().toLowerCase() : c.replace(/[^\d+]/g, ''))

export async function consentOf(contact: string | null | undefined): Promise<'YES' | 'NO' | null> {
  if (!contact) return null
  const r = await prisma.marketingConsent.findUnique({ where: { contact: contactKey(contact) }, select: { status: true } })
  return (r?.status as 'YES' | 'NO' | undefined) ?? null
}

/** Record a yes (a ticked «news and offers» box) or a no. A «no» is never turned back into yes by a later form. */
export async function setConsent(contact: string, status: 'YES' | 'NO', source: string) {
  const key = contactKey(contact)
  const old = await prisma.marketingConsent.findUnique({ where: { contact: key }, select: { status: true } })
  if (old?.status === 'NO' && status === 'YES' && source !== 'PERSON') return
  if (old) await prisma.marketingConsent.update({ where: { contact: key }, data: { status, source } })
  else await prisma.marketingConsent.create({ data: { contact: key, status, source, tokenHash: sha(randomBytes(24).toString('hex')) } })
}

/** A fresh «stop these messages» link for a contact (the old link stops working). */
export async function stopLink(contact: string): Promise<string> {
  const key = contactKey(contact)
  const token = randomBytes(18).toString('base64url')
  const row = await prisma.marketingConsent.findUnique({ where: { contact: key }, select: { id: true } })
  if (row) await prisma.marketingConsent.update({ where: { contact: key }, data: { tokenHash: sha(token) } })
  else await prisma.marketingConsent.create({ data: { contact: key, status: 'YES', source: 'SEND', tokenHash: sha(token) } })
  return `/u/${token}`
}

/** The page behind a «stop» link: who it is (masked) and the choice. */
export async function stopByToken(token: string, status?: 'YES' | 'NO') {
  if (!/^[A-Za-z0-9_-]{10,60}$/.test(token)) return null
  const row = await prisma.marketingConsent.findUnique({ where: { tokenHash: sha(token) }, select: { id: true, contact: true, status: true } })
  if (!row) return null
  if (status) await prisma.marketingConsent.update({ where: { id: row.id }, data: { status, source: 'PERSON' } })
  const c = row.contact
  const masked = c.includes('@') ? c.replace(/^(.).*(@.*)$/, '$1•••$2') : `${c.slice(0, 3)}•••••${c.slice(-3)}`
  return { contact: masked, status: status ?? row.status }
}

// ── sending ─────────────────────────────────────────────────────────────────

export type Recipient = { userId?: string | null; phone?: string | null; email?: string | null; lang?: 'en' | 'ar' }
export type SendResult = { channel: Channel; status: 'SENT' | 'MANUAL' | 'SKIPPED' | 'FAILED'; reason?: string; link?: string | null }

/**
 * Send a template to one person by each way it allows. Returns what happened per way (a WhatsApp without the API comes
 * back as MANUAL with a wa.me link for staff). Never throws for a failed way — the others still go.
 */
export async function sendTemplate(templateIdOrKey: string, to: Recipient, vars: Vars, ctx: { relatedType?: string; relatedId?: string; byUserId?: string | null; origin?: string } = {}): Promise<SendResult[]> {
  const t = await prisma.messageTemplate.findFirst({ where: { OR: [{ id: templateIdOrKey }, { key: templateIdOrKey }] } })
  if (!t || !t.isActive) return []
  const lang = to.lang ?? 'ar'
  const purpose = t.purpose as Purpose
  const channels = (t.channels as Channel[]) ?? []
  const out: SendResult[] = []
  const log = (channel: Channel, status: SendResult['status'], extra: { reason?: string; subject?: string; body?: string } = {}) =>
    prisma.messageLog.create({ data: { templateId: t.id, channel, toUserId: to.userId ?? null, toPhone: to.phone ?? null, toEmail: to.email ?? null, status, reason: extra.reason ?? null, subject: extra.subject ?? null, body: extra.body?.slice(0, 5000) ?? null, relatedType: ctx.relatedType ?? null, relatedId: ctx.relatedId ?? null, createdById: ctx.byUserId ?? null } }).catch(() => null)
  const body = (l: 'en' | 'ar') => fill(pick(t.bodyEn, t.bodyAr, l), vars)
  const subject = (l: 'en' | 'ar') => fill(pick(t.subjectEn, t.subjectAr, l), vars)

  for (const ch of channels) {
    try {
      if (ch === 'NOTIFY') {
        if (!to.userId) { out.push({ channel: ch, status: 'SKIPPED', reason: 'NO_ACCOUNT' }); continue }
        await notifyUsers([to.userId], 'FORM_MESSAGE', { title: subject('en') || pick(t.nameEn, t.nameAr, 'en'), message: body('en'), titleAr: subject('ar') || t.nameAr, messageAr: body('ar'), relatedId: ctx.relatedId })
        out.push({ channel: ch, status: 'SENT' }); await log(ch, 'SENT', { body: body(lang) })
        continue
      }
      const contact = ch === 'EMAIL' ? to.email : to.phone
      if (!contact) { out.push({ channel: ch, status: 'SKIPPED', reason: ch === 'EMAIL' ? 'NO_EMAIL' : 'NO_PHONE' }); continue }
      if (!maySend(purpose, await consentOf(contact))) { out.push({ channel: ch, status: 'SKIPPED', reason: 'NO_CONSENT' }); await log(ch, 'SKIPPED', { reason: 'NO_CONSENT' }); continue }
      const stop = purpose === 'MARKETING' ? `${ctx.origin ?? ''}${await stopLink(contact)}` : null
      if (ch === 'EMAIL') {
        const html = emailHtml({ body: body(lang), lang, unsubscribeUrl: stop, logoUrl: ctx.origin ? `${ctx.origin}/brand/bglogo.png` : undefined })
        const ok = await sendEmail({ to: contact, subject: subject(lang) || t.nameAr, html })
        const st = ok ? 'SENT' : process.env.RESEND_API_KEY ? 'FAILED' : 'SKIPPED'
        out.push({ channel: ch, status: st, reason: ok ? undefined : process.env.RESEND_API_KEY ? 'SEND_FAILED' : 'NO_EMAIL_SERVICE' })
        await log(ch, st, { subject: subject(lang), body: body(lang), reason: ok ? undefined : process.env.RESEND_API_KEY ? 'SEND_FAILED' : 'NO_EMAIL_SERVICE' })
        continue
      }
      // WHATSAPP
      const text = stop ? `${body(lang)}\n\n${lang === 'ar' ? 'لإيقاف رسايل العروض' : 'Stop offers'}: ${stop}` : body(lang)
      if (isAutoWhatsAppConfigured() && (await sendWhatsAppText(contact, text, { now: !!ctx.byUserId }))) { out.push({ channel: ch, status: 'SENT' }); await log(ch, 'SENT', { body: text }); continue }
      const link = whatsappLink(contact, text)
      out.push({ channel: ch, status: link ? 'MANUAL' : 'SKIPPED', link, reason: link ? undefined : 'BAD_PHONE' })
      await log(ch, link ? 'MANUAL' : 'SKIPPED', { body: text, reason: link ? 'WAITS_FOR_A_CLICK' : 'BAD_PHONE' })
    } catch (e) {
      console.warn('[MESSAGE_SEND]', ch, e)
      out.push({ channel: ch, status: 'FAILED', reason: 'ERROR' }); await log(ch, 'FAILED', { reason: 'ERROR' })
    }
  }
  return out
}

/** The messages sent about one thing (e.g. a form answer) — newest first. */
export async function messagesAbout(relatedType: string, relatedId: string) {
  return prisma.messageLog.findMany({ where: { relatedType, relatedId }, orderBy: { createdAt: 'desc' }, take: 30, select: { id: true, channel: true, status: true, reason: true, subject: true, body: true, toEmail: true, toPhone: true, createdAt: true } })
}
