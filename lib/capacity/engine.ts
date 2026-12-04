/**
 * Step 4 leftover — rooms & seats (server). Pure maths: ./rules.ts. Running groups (ACTIVE, not recorded) of the person's places.
 * Rooms per weekday: FIXED places = active rooms; DAILY places = rooms that weekday; NONE = unknown (no %).
 * Working days / hours = the CRM working-hours setting (crm.settings.workHours). Session length: group's own, else rooms.settings.
 */
import { prisma } from '@/lib/prisma'
import { cleanSlots } from '@/lib/groups/schedule-calendar'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { crmSettings } from '@/lib/crm/engine'
import { loadPlaces, type Who } from '@/lib/places/server'
import { placeUse, seatRow, seatTotals, type SlotUse } from './rules'

const num = (v: unknown) => (v == null ? null : Number(v))

export async function capacityReport(user: Who, campusId?: string | null) {
  const places = await loadPlaces(user)
  const allowed = (id: string) => (places.all || places.campusIds.includes(id)) && (!campusId || id === campusId)
  const [campuses, rs, crm] = await Promise.all([
    prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true, roomMode: true, kind: true }, orderBy: { name: 'asc' } }),
    getRoomsSettings(),
    crmSettings(),
  ])
  const mine = campuses.filter((c) => allowed(c.id))
  const ids = mine.map((c) => c.id)
  if (!ids.length) return { workHours: crm.workHours, places: [] }
  const [rooms, dayCounts, groups] = await Promise.all([
    prisma.room.findMany({ where: { campusId: { in: ids }, isActive: true }, select: { id: true, campusId: true, capacity: true } }),
    prisma.roomDayCount.findMany({ where: { campusId: { in: ids } }, select: { campusId: true, dayOfWeek: true, count: true } }),
    prisma.classSection.findMany({
      where: { campusId: { in: ids }, isActive: true, status: 'ACTIVE', kind: { not: 'RECORDED' } } as never,
      select: {
        id: true, className: true, sectionName: true, campusId: true, scheduleSlots: true, sessionMinutes: true, maxStudents: true, priceOverride: true,
        level: { select: { monthlyPrice: true } },
        _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
      },
    } as never) as unknown as Promise<{ id: string; className: string; sectionName: string | null; campusId: string; scheduleSlots: unknown; sessionMinutes: number | null; maxStudents: number | null; priceOverride: unknown; level: { monthlyPrice: number | null } | null; _count: { enrollments: number } }[]>,
  ])
  const out = mine.map((c) => {
    const cRooms = rooms.filter((r) => r.campusId === c.id)
    const roomsPerDay = c.roomMode === 'FIXED' ? Array(7).fill(cRooms.length) : c.roomMode === 'DAILY' ? Array.from({ length: 7 }, (_, d) => dayCounts.find((x) => x.campusId === c.id && x.dayOfWeek === d)?.count ?? 0) : null
    const gs = groups.filter((g) => g.campusId === c.id)
    const slots: SlotUse[] = []
    const seats = gs.map((g) => {
      const mySlots = cleanSlots(g.scheduleSlots).filter((s) => !s.mode || s.mode === 'BRANCH')
      for (const s of mySlots) slots.push({ dayOfWeek: s.dayOfWeek, time: s.time, minutes: g.sessionMinutes ?? rs.sessionMinutes })
      const caps = mySlots.map((s) => cRooms.find((r) => r.id === s.roomId)?.capacity).filter((x): x is number => typeof x === 'number')
      const row = seatRow({ groupId: g.id, maxStudents: g.maxStudents, smallestRoom: caps.length ? Math.min(...caps) : null, students: g._count.enrollments, price: num(g.priceOverride) ?? num(g.level?.monthlyPrice) })
      return { ...row, label: `${g.className} ${g.sectionName ?? ''}`.trim(), weekly: mySlots.length }
    }).sort((a, b) => (b.missed ?? -1) - (a.missed ?? -1))
    return {
      id: c.id, name: c.name, kind: c.kind, roomMode: c.roomMode,
      use: roomsPerDay ? placeUse(roomsPerDay, slots, crm.workHours) : null,
      seats: seatTotals(seats), groups: seats,
    }
  }).filter((p) => p.groups.length || p.use)
  return { workHours: crm.workHours, places: out }
}
