/**
 * e2e (fix batch part د, 22/12): drives the WhatsApp API outbox against a MOCK Meta server (port 5098), on the e2e copy only.
 * The e2e app itself runs WITHOUT keys (so every other section is unchanged); this script sets the keys for its own process.
 * Prints ONE line: the results the e2e compares.  Run: DATABASE_URL=… npx tsx scripts/e2e/whatsapp-check.ts
 */
import http from 'node:http'
import { createHmac } from 'node:crypto'

const got: { to: string; body: string }[] = []
let n = 0
const server = http.createServer((req, res) => {
  let raw = ''
  req.on('data', (c) => { raw += c })
  req.on('end', () => {
    const b = JSON.parse(raw || '{}') as { to?: string; text?: { body?: string } }
    got.push({ to: b.to ?? '', body: b.text?.body ?? '' })
    if ((b.to ?? '').endsWith('9999')) { res.writeHead(500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'mock down' } })); return }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ messages: [{ id: `wamid.e2e.${Date.now()}.${++n}` }] }))
  })
})

async function main() {
  await new Promise<void>((r) => server.listen(5098, '127.0.0.1', () => r()))
  Object.assign(process.env, { WHATSAPP_CLOUD_TOKEN: 'e2e-token', WHATSAPP_PHONE_NUMBER_ID: 'e2e-phone', WHATSAPP_API_BASE: 'http://127.0.0.1:5098', WHATSAPP_APP_SECRET: 'e2e-secret' })
  const { prisma } = await import('../../lib/prisma')
  const { sendWhatsAppText } = await import('../../lib/messaging/whatsapp')
  const eng = await import('../../lib/whatsapp/engine')
  const g = await prisma.guardian.findFirst({ where: { isActive: true, students: { some: {} } }, select: { phoneNumber: true, students: { select: { id: true }, take: 1 } } })
  if (!g) throw new Error('no guardian')
  const phone = g.phoneNumber, sid = g.students[0].id
  await eng.saveWaSettings({ monthLimit: 0, costPerMessage: 0.5, alertPct: 80, perMinute: 2, templates: [] }, 'e2e')
  const out: (string | number | boolean)[] = []

  // 1. a service message goes now, Meta's id kept
  const ok1 = await sendWhatsAppText(phone, 'e2e wa service 1', { now: true, studentId: sid })
  const r1 = await prisma.whatsAppMessage.findFirst({ where: { text: 'e2e wa service 1' }, orderBy: { createdAt: 'desc' } })
  out.push(ok1, r1?.status ?? '-', !!r1?.waId, got.length >= 1 && got[got.length - 1].body === 'e2e wa service 1')
  // 2. statuses from the webhook: delivered → read; a late «delivered» never moves it back
  const st = (status: string) => ({ entry: [{ changes: [{ value: { statuses: [{ id: r1!.waId!, status }] } }] }] })
  await eng.handleWebhook(st('delivered')); await eng.handleWebhook(st('read')); await eng.handleWebhook(st('delivered'))
  out.push((await prisma.whatsAppMessage.findUnique({ where: { id: r1!.id } }))?.status ?? '-')
  // 3. the family writes «إيقاف» → marketing stops, service still goes; a normal reply reaches the desk
  const from = phone.replace(/\D/g, '')
  await eng.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: `in.stop.${Date.now()}`, from, type: 'text', text: { body: 'إيقاف' } }] } }] }] })
  const okM = await sendWhatsAppText(phone, 'e2e wa offer', { now: true, kind: 'MARKETING', studentId: sid })
  const okS = await sendWhatsAppText(phone, 'e2e wa service 2', { now: true, studentId: sid })
  out.push(okM, (await prisma.whatsAppMessage.findFirst({ where: { text: 'e2e wa offer' } }))?.status ?? '-', okS)
  const before = await prisma.notification.count({ where: { type: 'WHATSAPP_REPLY' } })
  const inId = `in.reply.${Date.now()}`
  await eng.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: inId, from, type: 'text', text: { body: 'e2e: is the session tomorrow?' } }] } }] }] })
  await eng.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: inId, from, type: 'text', text: { body: 'e2e: is the session tomorrow?' } }] } }] }] }) // Meta sent it twice
  const inbound = await prisma.whatsAppInbound.findMany({ where: { waId: inId } })
  out.push(inbound.length, !!inbound[0]?.guardianId, (await prisma.notification.count({ where: { type: 'WHATSAPP_REPLY' } })) > before)
  await eng.handleWebhook({ entry: [{ changes: [{ value: { messages: [{ id: `in.start.${Date.now()}`, from, type: 'text', text: { body: 'تشغيل' } }] } }] }] })
  out.push(await prisma.whatsAppOptOut.count({ where: { phone: from.slice(-10) } }))
  // 4. Meta down → retry later (QUEUED, tries 1), not lost
  await sendWhatsAppText('01000009999', 'e2e wa down', { now: true })
  const down = await prisma.whatsAppMessage.findFirst({ where: { text: 'e2e wa down' } })
  out.push(down?.status ?? '-', down?.tries ?? -1, !!down?.nextAt)
  // 5. bulk → the queue, 2 a minute
  for (const i of [1, 2, 3]) await sendWhatsAppText(phone, `e2e wa bulk ${i}`, { now: true, bulk: true })
  const queued = await prisma.whatsAppMessage.count({ where: { text: { startsWith: 'e2e wa bulk' }, status: 'QUEUED' } })
  await eng.waQueueSweep(true)
  out.push(queued, await prisma.whatsAppMessage.count({ where: { text: { startsWith: 'e2e wa bulk' }, status: 'SENT' } }))
  // 6. month limit reached → «send by hand», nothing reaches Meta
  const used = await eng.usedThisMonth()
  await eng.saveWaSettings({ monthLimit: used, costPerMessage: 0.5, alertPct: 80, perMinute: 2, templates: [] }, 'e2e')
  const sentBefore = got.length
  const okL = await sendWhatsAppText(phone, 'e2e wa over limit', { now: true, studentId: sid })
  out.push(okL, (await prisma.whatsAppMessage.findFirst({ where: { text: 'e2e wa over limit' } }))?.status ?? '-', got.length === sentBefore)
  // 7. the webhook signature
  const raw = '{"entry":[]}'
  out.push(eng.signatureOk(raw, 'sha256=' + createHmac('sha256', 'e2e-secret').update(raw).digest('hex')), eng.signatureOk(raw, 'sha256=00'), eng.signatureOk(raw, null))
  await eng.saveWaSettings({ monthLimit: 0, costPerMessage: 0.5, alertPct: 80, perMinute: 30, templates: [] }, 'e2e')
  console.log(out.map((x) => (typeof x === 'boolean' ? (x ? 'T' : 'F') : x)).join('/'))
  server.close()
  await prisma.$disconnect()
  process.exit(0)
}
main().catch((e) => { console.error(e); console.log('ERROR'); process.exit(1) })
