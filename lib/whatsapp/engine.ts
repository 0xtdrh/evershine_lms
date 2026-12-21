/**
 * Fix batch part د (22/12) — the WhatsApp Cloud API outbox, queue, webhook and stop list. Server-only.
 * Nothing here runs while the keys are missing (`isAutoWhatsAppConfigured`): today's wa.me buttons stay as they are.
 * Pure rules: ./rules.ts. Design: docs/design-whatsapp-api-22-12.md.
 */
import { createHmac, timingSafeEqual } from 'crypto'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { afterFailure, cleanSettings, crossesAlert, decide, nextStatus, phoneKey, replyCommand, type WaKind, type WaSettings } from './rules'

const KEY = 'whatsapp.settings'
export const waSettings = async (): Promise<WaSettings> => cleanSettings(await getSetting<unknown>(KEY, {}))
export async function saveWaSettings(v: unknown, userId: string) {
  const { settingsSchema } = await import('./rules')
  const clean = settingsSchema.parse(v)
  await setSetting(KEY, clean, userId)
  return clean
}

export const apiBase = () => (process.env.WHATSAPP_API_BASE?.trim() || 'https://graph.facebook.com/v20.0').replace(/\/$/, '')

const cairoMonthStart = (now: Date) => {
  const ym = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' }).format(now)
  return new Date(`${ym}-01T00:00:00+02:00`)
}
/** messages that cost this month = everything that reached Meta */
export const usedThisMonth = (now = new Date()) =>
  prisma.whatsAppMessage.count({ where: { createdAt: { gte: cairoMonthStart(now) }, status: { in: ['SENT', 'DELIVERED', 'READ', 'FAILED'] } } })

/** one call to Meta; returns the message id or throws */
async function postToMeta(to: string, text: string): Promise<string> {
  const res = await fetch(`${apiBase()}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.WHATSAPP_CLOUD_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
    signal: AbortSignal.timeout(10_000),
  })
  const body = await res.json().catch(() => ({})) as { messages?: { id?: string }[]; error?: { message?: string } }
  if (!res.ok) throw new Error(body.error?.message?.slice(0, 280) || `HTTP ${res.status}`)
  return body.messages?.[0]?.id ?? ''
}

async function trySend(id: string, to: string, text: string, tries: number): Promise<boolean> {
  const now = new Date()
  try {
    const waId = await postToMeta(to, text)
    await prisma.whatsAppMessage.update({ where: { id }, data: { status: 'SENT', sentAt: now, waId: waId || null, tries: tries + 1, nextAt: null, error: null } })
    return true
  } catch (e) {
    const next = afterFailure(tries + 1, now)
    await prisma.whatsAppMessage.update({ where: { id }, data: { status: next.status, nextAt: next.nextAt, tries: tries + 1, error: String((e as Error).message ?? e).slice(0, 280) } })
    return false
  }
}

async function limitAlert(before: number, s: WaSettings) {
  if (!crossesAlert(before, s.monthLimit, s.alertPct)) return
  const { notifyUsers } = await import('@/lib/notifications/events')
  const admins = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } })
  await notifyUsers(admins.map((a) => a.id), 'WHATSAPP_LIMIT', {
    title: `WhatsApp: ${s.alertPct}% of this month's limit used`, titleAr: `واتساب: اتستخدم ${s.alertPct}% من حد الشهر`,
    message: `${before + 1} of ${s.monthLimit} messages. After the limit, messages go to the «send by hand» list.`,
    messageAr: `${before + 1} من ${s.monthLimit} رسالة. بعد الحد الرسايل بتروح لقايمة «ابعتها بإيدك».`,
  }).catch(() => undefined)
}

export type OutOpts = { now?: boolean; kind?: WaKind; studentId?: string | null; guardianId?: string | null; bulk?: boolean; sentById?: string | null }

/** the outbox door used by sendWhatsAppText (keys are present). true = sent / queued / held for the morning. */
export async function enqueue(phone: string, to: string, text: string, o: OutOpts): Promise<boolean> {
  const s = await waSettings()
  const [opt, used, quiet] = await Promise.all([
    prisma.whatsAppOptOut.findUnique({ where: { phone: phoneKey(phone) } }),
    usedThisMonth(),
    o.now ? Promise.resolve(false) : import('@/lib/quiet/engine').then((m) => m.isQuietNow()),
  ])
  const what = decide({ kind: o.kind ?? 'SERVICE', optedOut: !!opt, usedThisMonth: used, monthLimit: s.monthLimit, quiet, now: !!o.now, bulk: !!o.bulk })
  const row = await prisma.whatsAppMessage.create({ data: {
    phone: to, text, kind: o.kind ?? 'SERVICE', status: what === 'SEND' ? 'QUEUED' : what, bulk: !!o.bulk,
    studentId: o.studentId ?? null, guardianId: o.guardianId ?? null, sentById: o.sentById ?? null,
    nextAt: what === 'QUEUED' ? new Date() : null,
  } })
  if (what === 'SKIPPED' || what === 'MANUAL') return false
  if (what !== 'SEND') return true
  await limitAlert(used, s)
  return trySend(row.id, to, text, 0)
}

/** the queue: bulk + retries + the morning after the quiet hours; at most `perMinute` a run. */
let lastRun = 0
export async function waQueueSweep(force = false): Promise<{ sent: number; failed: number }> {
  const { isAutoWhatsAppConfigured } = await import('@/lib/messaging/whatsapp')
  if (!isAutoWhatsAppConfigured()) return { sent: 0, failed: 0 }
  const nowMs = Date.now()
  if (!force && nowMs - lastRun < 60_000) return { sent: 0, failed: 0 }
  lastRun = nowMs
  const s = await waSettings()
  const quiet = await import('@/lib/quiet/engine').then((m) => m.isQuietNow())
  if (!quiet) await prisma.whatsAppMessage.updateMany({ where: { status: 'HELD' }, data: { status: 'QUEUED', nextAt: new Date() } })
  const rows = await prisma.whatsAppMessage.findMany({ where: { status: 'QUEUED', nextAt: { lte: new Date() } }, orderBy: { createdAt: 'asc' }, take: s.perMinute })
  let sent = 0, failed = 0
  for (const r of rows) {
    const used = await usedThisMonth()
    if (s.monthLimit > 0 && used >= s.monthLimit) { await prisma.whatsAppMessage.update({ where: { id: r.id }, data: { status: 'MANUAL', nextAt: null } }); continue }
    // claim it, so two runs never send the same row
    if (!(await prisma.whatsAppMessage.updateMany({ where: { id: r.id, status: 'QUEUED' }, data: { nextAt: new Date(Date.now() + 10 * 60_000) } })).count) continue
    await limitAlert(used, s)
    if (await trySend(r.id, r.phone, r.text, r.tries)) sent++; else failed++
  }
  return { sent, failed }
}

// ── Meta's webhook ──────────────────────────────────────────────────────────
export function signatureOk(raw: string, header: string | null): boolean {
  const secret = process.env.WHATSAPP_APP_SECRET?.trim()
  if (!secret || !header?.startsWith('sha256=')) return false
  const want = Buffer.from(createHmac('sha256', secret).update(raw).digest('hex'))
  const got = Buffer.from(header.slice(7))
  return want.length === got.length && timingSafeEqual(want, got)
}

type Hook = { entry?: { changes?: { value?: {
  statuses?: { id?: string; status?: string; errors?: { title?: string }[] }[]
  messages?: { id?: string; from?: string; type?: string; text?: { body?: string } }[]
} }[] }[] }

export async function handleWebhook(body: Hook): Promise<{ statuses: number; replies: number }> {
  let statuses = 0, replies = 0
  for (const e of body.entry ?? []) for (const c of e.changes ?? []) {
    for (const st of c.value?.statuses ?? []) {
      if (!st.id || !st.status) continue
      const row = await prisma.whatsAppMessage.findUnique({ where: { waId: st.id } })
      if (!row) continue
      const to = nextStatus(row.status, st.status)
      if (!to) continue
      const at = new Date()
      await prisma.whatsAppMessage.update({ where: { id: row.id }, data: {
        status: to, ...(to === 'DELIVERED' ? { deliveredAt: at } : {}), ...(to === 'READ' ? { readAt: at, deliveredAt: row.deliveredAt ?? at } : {}),
        ...(to === 'FAILED' ? { error: (st.errors?.[0]?.title ?? 'failed').slice(0, 280) } : {}),
      } })
      statuses++
    }
    for (const m of c.value?.messages ?? []) {
      if (!m.id || !m.from) continue
      if (await prisma.whatsAppInbound.findUnique({ where: { waId: m.id } })) continue // Meta may send it twice
      const text = (m.type === 'text' ? m.text?.body : `[${m.type ?? 'message'}]`) ?? ''
      const key = phoneKey(m.from)
      const cmd = replyCommand(text)
      if (cmd === 'STOP') await prisma.whatsAppOptOut.upsert({ where: { phone: key }, create: { phone: key }, update: {} })
      if (cmd === 'START') await prisma.whatsAppOptOut.deleteMany({ where: { phone: key } })
      const g = await prisma.guardian.findFirst({ where: { phoneNumber: { endsWith: key } }, select: { id: true, firstName: true, lastName: true, students: { select: { id: true, campusId: true }, take: 1 } } })
      const campusId = g?.students[0]?.campusId ?? null
      await prisma.whatsAppInbound.create({ data: { waId: m.id, phone: m.from, text: text.slice(0, 4000), guardianId: g?.id ?? null, campusId, ...(cmd ? { handledAt: new Date() } : {}) } })
      replies++
      if (g?.students[0]) {
        const { logSystemContact } = await import('@/lib/contacts/contact-log')
        await logSystemContact({ studentId: g.students[0].id, guardianId: g.id, channel: 'WHATSAPP' as never, reason: 'OTHER' as never, direction: 'IN', summary: text.slice(0, 300) } as never)
      }
      if (!cmd) {
        const { notifyUsers, placeDeskUserIds } = await import('@/lib/notifications/events')
        const who = g ? `${g.firstName} ${g.lastName}`.trim() : m.from
        await notifyUsers(await placeDeskUserIds(campusId), 'WHATSAPP_REPLY', {
          title: `WhatsApp reply from ${who}`, titleAr: `رد واتساب من ${who}`, message: text.slice(0, 200), messageAr: text.slice(0, 200),
        }).catch(() => undefined)
      }
    }
  }
  return { statuses, replies }
}

// ── the screen ──────────────────────────────────────────────────────────────
type Who = import('@/lib/places/server').Who
/** a branch person sees the messages / replies of their own places (rows with no student / family = the company's, managers of all places only) */
async function placeFilter(user: Who) {
  const { requestPlaces } = await import('@/lib/places/server')
  const places = await requestPlaces(user)
  if (places.all) return { all: true as const, inbound: {}, keep: async <T extends { studentId?: string | null }>(rows: T[]) => rows }
  const ids = places.campusIds.length ? places.campusIds : ['__none__']
  return {
    all: false as const,
    inbound: { campusId: { in: ids } },
    keep: async <T extends { studentId?: string | null }>(rows: T[]) => {
      const sids = [...new Set(rows.map((r) => r.studentId).filter(Boolean))] as string[]
      const ok = new Set((await prisma.student.findMany({ where: { id: { in: sids.concat('-') }, campusId: { in: ids } }, select: { id: true } })).map((x) => x.id))
      return rows.filter((r) => r.studentId && ok.has(r.studentId))
    },
  }
}
export async function openReplies(user: Who) {
  const f = await placeFilter(user)
  return prisma.whatsAppInbound.count({ where: { handledAt: null, ...f.inbound } })
}
export async function waOverview(user: Who, now = new Date()) {
  const s = await waSettings()
  const since = cairoMonthStart(now)
  const f = await placeFilter(user)
  const [byStatus, used, manual, inbox, optOuts, recent] = await Promise.all([
    prisma.whatsAppMessage.groupBy({ by: ['status'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    usedThisMonth(now),
    prisma.whatsAppMessage.findMany({ where: { status: { in: ['MANUAL', 'FAILED'] }, handledAt: null }, orderBy: { createdAt: 'desc' }, take: 200 }).then(f.keep),
    prisma.whatsAppInbound.findMany({ where: f.inbound, orderBy: { createdAt: 'desc' }, take: 100 }),
    f.all ? prisma.whatsAppOptOut.findMany({ orderBy: { createdAt: 'desc' }, take: 300 }) : Promise.resolve([]),
    prisma.whatsAppMessage.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }).then(f.keep),
  ])
  const { isAutoWhatsAppConfigured } = await import('@/lib/messaging/whatsapp')
  return {
    on: isAutoWhatsAppConfigured(), webhook: !!process.env.WHATSAPP_APP_SECRET?.trim(), settings: s,
    month: { used, limit: s.monthLimit, cost: Math.round(used * s.costPerMessage * 100) / 100, byStatus: Object.fromEntries(byStatus.map((b) => [b.status, b._count._all])) },
    manual, inbox, optOuts, recent,
  }
}
/** the «send by hand» list and the inbox are marked done by a person */
export async function markHandled(kind: 'message' | 'reply', id: string, userId: string) {
  if (kind === 'message') return (await prisma.whatsAppMessage.updateMany({ where: { id, handledAt: null }, data: { handledAt: new Date() } })).count
  return (await prisma.whatsAppInbound.updateMany({ where: { id, handledAt: null }, data: { handledAt: new Date(), handledById: userId } })).count
}
export async function manualCount(user: Who) {
  const f = await placeFilter(user)
  if (f.all) return prisma.whatsAppMessage.count({ where: { status: { in: ['MANUAL', 'FAILED'] }, handledAt: null } })
  return (await f.keep(await prisma.whatsAppMessage.findMany({ where: { status: { in: ['MANUAL', 'FAILED'] }, handledAt: null }, select: { studentId: true }, take: 500 }))).length
}
