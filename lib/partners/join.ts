/**
 * Six phases 1-C (2026-11-13): a partner's join code + sign-up link /join/p/<code>. A family that signs up with it is tied to
 * the partner (Guardian.partnerId): its booking options include the partner's places, groups and prices, and the partner
 * share (phase 5) can count it. Codes are short and easy to type: the partner's name letters + 3 characters.
 */

import { randomInt } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { makeCode, normalizeCode } from '@/lib/site/codes'
import { getSetting } from '@/lib/settings/app-settings'
import { cityOf } from '@/lib/places/egypt'
import { DEFAULT_WAITING, mergeWaiting, type WaitingSettings } from '@/lib/waiting/queues-rules'

export function joinCodeFor(name: string, random: (max: number) => number = randomInt): string {
  const letters = name.toUpperCase().normalize('NFKD').replace(/[^A-Z]/g, '').slice(0, 6) || 'TN'
  return makeCode(letters, random, 3)
}

/** Makes (or makes a new) join code. `fresh` replaces the old one: the old link stops working. */
export async function ensureJoinCode(partnerId: string, fresh = false) {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { name: true, joinCode: true } })
  if (!p) return null
  if (p.joinCode && !fresh) return p.joinCode
  for (let i = 0; i < 20; i++) {
    const code = joinCodeFor(p.name)
    // the column is indexed, not unique (adding a unique rule would stop the host's schema push): checked here instead
    if (await prisma.partner.findFirst({ where: { joinCode: code }, select: { id: true } })) continue
    await prisma.partner.update({ where: { id: partnerId }, data: { joinCode: code, joinActive: true } })
    return code
  }
  return null
}

/** The active partner behind a join code (null when unknown or switched off). */
export async function partnerByJoinCode(raw: string | null | undefined) {
  const code = raw ? normalizeCode(raw) : ''
  if (!code) return null
  const p = await prisma.partner.findFirst({ where: { joinCode: code }, select: { id: true, name: true, isActive: true, joinActive: true } })
  if (!(p && p.isActive && p.joinActive)) return null
  // S1007 (owner 15/12): the sign-up page fills the governorate + city from the partner's place
  const place = await prisma.campus.findFirst({ where: { partnerId: p.id, isActive: true, governorate: { not: null } }, orderBy: { createdAt: 'asc' }, select: { governorate: true, city: true } }).catch(() => null)
  if (place?.governorate) return { id: p.id, name: p.name, governorate: place.governorate, city: place.city ?? null }
  // S1031 (owner 16/12): a partner place without a city → the company's city (the waiting-list setting, Hurghada by default)
  const home = cityOf(mergeWaiting(await getSetting<Partial<WaitingSettings>>('waiting.settings', DEFAULT_WAITING).catch(() => DEFAULT_WAITING)).city)
  return { id: p.id, name: p.name, governorate: home?.governorate.key ?? null, city: home?.key ?? null }
}

export async function joinStats(partnerId: string) {
  const families = (await prisma.guardian.findMany({ where: { partnerId }, select: { id: true } })).map((g) => g.id)
  const [bookings, confirmed] = await Promise.all([
    prisma.courseBooking.count({ where: { guardianId: { in: families } } }),
    prisma.courseBooking.count({ where: { guardianId: { in: families }, status: 'CONFIRMED' } }),
  ])
  return { accounts: families.length, bookings, confirmed }
}

/**
 * W20 (owner 15/12): a family that came through a partner's link books only in that partner's places (plus online and
 * recorded courses, which belong to no place) — unless the partner's switch «show TechNova branches too» is on.
 * Answers null when the family has no partner, or the partner shows our branches too.
 */
export async function partnerOnlyFor(partnerId: string | null | undefined): Promise<string | null> {
  if (!partnerId) return null
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { switches: true } })
  if (!p) return null
  const sw = p.switches && typeof p.switches === 'object' ? (p.switches as Record<string, unknown>) : {}
  return sw.showOurBranches === true ? null : partnerId
}

/** The campus filter of the groups a family may book (see partnerOnlyFor). */
export function bookableGroupPlaces(partnerId: string | null, only: string | null) {
  if (only) return [{ campus: { isActive: true, kind: 'ONLINE' } }, { campus: { isActive: true, kind: 'PARTNER', partnerId: only } }]
  return [
    { campus: { isActive: true, kind: { in: ['MAIN', 'ONLINE'] } } },
    { campus: { isActive: true, kind: 'PARTNER', openToPublic: true } },
    ...(partnerId ? [{ campus: { isActive: true, kind: 'PARTNER', partnerId } }] : []),
  ]
}
