/**
 * S1399 (owner 20/12): a school / company / hotel sends its children's list once (Excel, CSV or pasted lines) and each child
 * gets its own ticket and attendance in the private event — no family booking child by child. The bookings carry channel
 * HOST_LIST, no family and no photo consent (each family did not agree itself), and cost nothing (the host pays the whole price).
 */
import { randomInt } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import type { Who } from '@/lib/places/server'
import { toDate, westernDigits, type Cell } from '@/lib/data-exchange/parse'
import { EventsError, eventFor, takenSeats } from './engine'
import { code } from './rules'

export const HOST_LIST = 'HOST_LIST'
const MAX = 500
const safeRnd = () => randomInt(0, 2 ** 30) / 2 ** 30

/** Rows of cells → the children: name in the first column, birth date (optional) in the second; a header row is skipped;
 *  the same name twice is kept once. Pure. */
export function parseHostList(rows: Cell[][]): { children: { name: string; birthDate: string | null }[]; bad: number[] } {
  const children: { name: string; birthDate: string | null }[] = []
  const bad: number[] = []
  const seen = new Set<string>()
  rows.forEach((r, i) => {
    const raw = westernDigits(String(r?.[0] ?? '')).replace(/\s+/g, ' ').trim()
    if (!raw) return
    if (i === 0 && /^(name|the name|child|student|اسم|الاسم|اسم الطفل|اسم الطالب)/i.test(raw)) return
    if (raw.length < 2 || raw.length > 120 || /^\d+$/.test(raw)) { bad.push(i + 1); return }
    const key = raw.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    const birth = r?.[1] != null && String(r[1]).trim() ? toDate(r[1]) : null
    children.push({ name: raw, birthDate: birth })
  })
  return { children: children.slice(0, MAX), bad }
}

/** Pasted text: one child a line, «name, birth date» or «name<TAB>birth date». */
export const linesToRows = (text: string): Cell[][] => text.split(/\r?\n/).map((l) => l.split(/\t|,|،|;/).map((c) => c.trim()))

async function readXlsx(base64: string): Promise<Cell[][] | null> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  try { await wb.xlsx.load(Buffer.from(base64, 'base64') as never) } catch { return null }
  const sheet = wb.worksheets.find((s) => s.state === 'visible')
  if (!sheet) return null
  const rows: Cell[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const out: Cell[] = []
    for (let c = 1; c <= 2; c++) {
      const v = row.getCell(c).value as unknown
      const o = v as { text?: string; result?: unknown; richText?: { text: string }[] } | null
      out.push(v == null ? null : v instanceof Date || typeof v !== 'object' ? (v as Cell) : o?.richText ? o.richText.map((x) => x.text).join('') : o?.text !== undefined ? String(o.text) : (o?.result as Cell) ?? null)
    }
    rows.push(out)
  })
  return rows.slice(0, MAX + 1)
}

/** The list of a host's event, for the team. */
export async function hostList(user: Who, eventId: string) {
  await eventFor(user, eventId)
  const rows = await prisma.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', booking: { channel: HOST_LIST, status: 'CONFIRMED' } }, orderBy: { name: 'asc' }, select: { id: true, name: true, birthDate: true, pickedUpAt: true, booking: { select: { id: true, ticket: true } }, checkins: { select: { id: true }, take: 1 } } })
  return rows.map((r) => ({ id: r.id, bookingId: r.booking.id, name: r.name, birthDate: r.birthDate, ticket: r.booking.ticket, came: r.checkins.length > 0, handed: !!r.pickedUpAt }))
}

/**
 * Owner 21/12: «the school takes them all» — at the end the list's children are handed to the school's person at once (not
 * child by child to a parent): today's hand-over of every child who came, with the receiver's name kept on each booking.
 */
export async function handOverHostList(user: Who, eventId: string, by: unknown) {
  const e = await eventFor(user, eventId)
  const name = typeof by === 'string' ? by.trim().slice(0, 120) : ''
  if (name.length < 2) throw new EventsError('NAME', 'Write who received the children · اكتب مين استلم الأطفال')
  const { cairoToday } = await import('@/lib/dates/cairo')
  const today = cairoToday()
  const day = e.days.find((d) => d.date === today)
  if (!day) throw new EventsError('NOT_TODAY', 'Children are handed over on the event day · التسليم بيبقى يوم الفعالية', 409)
  const now = new Date()
  const where = { eventId, kind: 'CHILD', booking: { channel: HOST_LIST, status: 'CONFIRMED' }, checkins: { some: { dayId: day.id } } }
  const rows = await prisma.eventAttendee.findMany({ where, select: { id: true, bookingId: true } })
  if (!rows.length) throw new EventsError('NONE', 'No child of the list came today · مفيش طفل من القايمة حضر النهارده', 409)
  await prisma.$transaction([
    prisma.eventCheckin.updateMany({ where: { dayId: day.id, outAt: null, attendeeId: { in: rows.map((r) => r.id) } }, data: { outAt: now, outById: user.id } }),
    prisma.eventAttendee.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { pickedUpAt: now, pickedUpBy: user.id } }),
    prisma.eventBooking.updateMany({ where: { id: { in: rows.map((r) => r.bookingId) } }, data: { note: `Received by · استلمهم: ${name}`.slice(0, 300) } }),
  ])
  return { handed: rows.length, by: name, list: await hostList(user, eventId) }
}

/** Adds the children of the list (names already in the event are skipped). The whole list goes in, or nothing when the seats are short. */
export async function addHostList(user: Who, eventId: string, input: { text?: string | null; xlsx?: string | null }) {
  const e = await eventFor(user, eventId)
  const host = await prisma.eventHost.findUnique({ where: { eventId }, select: { kind: true, name: true, contactName: true, phone: true } })
  if (!host || host.kind === 'FAMILY') throw new EventsError('NOT_HOST', 'Only a private event of a school / company / place takes a list · القايمة للفعالية الخاصة بمدرسة أو شركة أو مكان بس', 409)
  if (e.status === 'DONE' || e.status === 'CANCELLED') throw new EventsError('STATE', 'The event is over · الفعالية خلصت', 409)
  const xlsx = input.xlsx ? String(input.xlsx).replace(/^data:[^,]*,/, '') : null
  if (xlsx && xlsx.length > 4_000_000) throw new EventsError('TOO_BIG', 'The file is too big (3 MB at most) · الملف كبير (3 ميجا بالكتير)', 413)
  const rows = xlsx ? await readXlsx(xlsx) : linesToRows(String(input.text ?? '').slice(0, 60_000))
  if (!rows) throw new EventsError('FILE', 'The file could not be read: save it as .xlsx · الملف ماتقريش: احفظه .xlsx', 400)
  const { children, bad } = parseHostList(rows)
  if (!children.length) throw new EventsError('EMPTY', 'No names in the list · مفيش أسماء في القايمة', 400)
  const have = new Set((await prisma.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', booking: { status: { not: 'CANCELLED' } } }, select: { name: true } })).map((a) => a.name.trim().toLowerCase()))
  const todo = children.filter((c) => !have.has(c.name.toLowerCase()))
  if (e.maxSeats) {
    const left = e.maxSeats - (await takenSeats(prisma, eventId))
    if (todo.length > left) throw new EventsError('FULL', `Only ${Math.max(0, left)} seats are left for ${todo.length} names: raise the seats first · فاضل ${Math.max(0, left)} مكان بس لـ${todo.length} اسم: زوّد الأماكن الأول`, 409)
  }
  const phone = (host.phone ?? '').slice(0, 20) || '-'
  const contact = (host.contactName || host.name).slice(0, 120)
  let added = 0
  for (const c of todo) {
    for (let n = 0; ; n++) {
      try {
        await prisma.eventBooking.create({ data: {
          eventId, ticket: code(8, safeRnd), pickupCode: code(4, safeRnd), status: 'CONFIRMED', source: 'DESK', channel: HOST_LIST,
          contactName: contact, contactPhone: phone, total: 0, confirmedAt: new Date(), createdById: user.id, note: host.name.slice(0, 300),
          attendees: { create: { eventId, kind: 'CHILD', name: c.name, birthDate: c.birthDate, amount: 0 } },
        } })
        added++
        break
      } catch (err) {
        // the 8-letter ticket clashed: one more try with another
        if ((err as { code?: string }).code !== 'P2002' || n >= 4) throw err
      }
    }
  }
  return { added, skipped: children.length - todo.length, bad, list: await hostList(user, eventId) }
}

/** Takes one child of the list out (its ticket stops working). */
export async function removeFromHostList(user: Who, eventId: string, bookingId: string) {
  await eventFor(user, eventId)
  const n = await prisma.eventBooking.updateMany({ where: { id: bookingId, eventId, channel: HOST_LIST, status: 'CONFIRMED' }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelledById: user.id } })
  if (!n.count) throw new EventsError('NOT_FOUND', 'Not in the list · مش في القايمة', 404)
  return { list: await hostList(user, eventId) }
}
