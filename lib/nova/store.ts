/**
 * G3 (docs/design-G3.md): the Nova rewards store (coins, never money), the child's avatar + goal, seasons with a personal pass.
 * Spending is NOT a negative point: balance = coins earned (not voided) − redeems not cancelled. One child buys one thing at a
 * time (row lock on NovaProfile), stock goes down only if > 0.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { novaNotify, novaOn, settingsFor } from './engine'
import { balanceOf, canTake, itemSchema, overlaps, passOf, READY_ITEMS, seasonSchema, type ItemInput, type SeasonInput } from './store-rules'

export class StoreError extends Error { constructor(public code: string, msg: string, public status = 409) { super(msg) } }

export async function balance(studentId: string) {
  const [earned, spent] = await Promise.all([
    prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { coins: true } }),
    prisma.novaRedeem.aggregate({ where: { studentId, status: { not: 'CANCELLED' } }, _sum: { price: true } }),
  ])
  return balanceOf(earned._sum.coins ?? 0, spent._sum.price ?? 0)
}

async function campusesOf(studentId: string) {
  const [st, en] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE' }, select: { classSection: { select: { campusId: true } } } }),
  ])
  return [...new Set([st?.campusId, ...en.map((e) => e.classSection.campusId)].filter(Boolean) as string[])]
}

/** the child's store: items it may see (its places), its balance, avatar, goal, what it asked for */
export async function childStore(studentId: string) {
  if (!(await novaOn()) || (await settingsFor({ studentId })).off) return null
  const campusIds = await campusesOf(studentId)
  const [items, bal, prof, mine] = await Promise.all([
    prisma.novaStoreItem.findMany({ where: { active: true, OR: [{ campusId: null }, { campusId: { in: campusIds } }] }, orderBy: [{ kind: 'asc' }, { price: 'asc' }] }),
    balance(studentId),
    prisma.novaProfile.findUnique({ where: { studentId } }),
    prisma.novaRedeem.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 30 }),
  ])
  const owned = new Set(mine.filter((r) => r.status !== 'CANCELLED').map((r) => r.itemId))
  return {
    balance: bal, avatar: prof?.avatar ?? null, goal: prof?.goal ?? null,
    items: items.map((i) => ({ ...i, owned: owned.has(i.id), why: canTake(i, { balance: bal, campusIds, ownsAvatar: owned.has(i.id) }) })),
    mine: mine.map((r) => ({ ...r, item: items.find((i) => i.id === r.itemId) ?? null })),
  }
}

/** take an item (the child itself, or its parent for a young child). Avatars are delivered at once and worn. */
export async function take(studentId: string, itemId: string, byUserId: string) {
  if (!(await novaOn()) || (await settingsFor({ studentId })).off) throw new StoreError('OFF', 'Nova is off · نوفا مقفولة')
  const campusIds = await campusesOf(studentId)
  return prisma.$transaction(async (tx) => {
    await tx.novaProfile.upsert({ where: { studentId }, create: { studentId }, update: {} })
    await tx.$queryRaw`SELECT id FROM NovaProfile WHERE studentId = ${studentId} FOR UPDATE`
    const item = await tx.novaStoreItem.findUnique({ where: { id: itemId } })
    if (!item) throw new StoreError('NOT_FOUND', 'Not found · مش موجود', 404)
    const [earned, spent, owns] = await Promise.all([
      tx.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { coins: true } }),
      tx.novaRedeem.aggregate({ where: { studentId, status: { not: 'CANCELLED' } }, _sum: { price: true } }),
      item.kind === 'AVATAR' ? tx.novaRedeem.count({ where: { studentId, itemId, status: { not: 'CANCELLED' } } }) : Promise.resolve(0),
    ])
    const why = canTake(item, { balance: balanceOf(earned._sum.coins ?? 0, spent._sum.price ?? 0), campusIds, ownsAvatar: owns > 0 })
    if (why !== 'OK') throw new StoreError(why, ({ OFF: 'Not available · مش متاح', NOT_HERE: 'Not in your place · مش في مكانك', OWNED: 'You have it already · عندك بالفعل', NO_STOCK: 'Sold out · خلص', NOT_ENOUGH: 'Not enough coins · العملات مش كفاية' } as Record<string, string>)[why] ?? why)
    if (item.stock !== null) {
      const u = await tx.novaStoreItem.updateMany({ where: { id: itemId, stock: { gt: 0 } }, data: { stock: { decrement: 1 } } })
      if (!u.count) throw new StoreError('NO_STOCK', 'Sold out · خلص')
    }
    const avatar = item.kind === 'AVATAR'
    const r = await tx.novaRedeem.create({ data: { studentId, itemId, price: item.price, status: avatar ? 'DELIVERED' : 'REQUESTED', requestedBy: byUserId, decidedAt: avatar ? new Date() : null } })
    if (avatar) await tx.novaProfile.update({ where: { studentId }, data: { avatar: item.emoji } })
    return r
  })
}

/** S1672: wear an owned (or free) avatar + the child's own goal */
export async function saveProfile(studentId: string, p: { avatarId?: string | null; goal?: string | null }) {
  const data: { avatar?: string | null; goal?: string | null } = {}
  if (p.avatarId !== undefined) {
    if (p.avatarId) {
      // by the item's id (an emoji is not a safe key: the DB collation treats different emoji as equal)
      const item = await prisma.novaStoreItem.findUnique({ where: { id: p.avatarId } })
      if (!item || item.kind !== 'AVATAR') throw new StoreError('NOT_FOUND', 'Not found · مش موجود', 404)
      const ok = item.price === 0 || (await prisma.novaRedeem.count({ where: { studentId, itemId: item.id, status: { not: 'CANCELLED' } } })) > 0
      if (!ok) throw new StoreError('NOT_OWNED', 'Take it from the store first · خده من المتجر الأول')
      data.avatar = item.emoji
    } else data.avatar = null
  }
  if (p.goal !== undefined) data.goal = p.goal?.trim().slice(0, 120) || null
  return prisma.novaProfile.upsert({ where: { studentId }, create: { studentId, ...data }, update: data })
}

// ── staff ──
export async function saveItem(input: unknown, id?: string) {
  const d = itemSchema.parse(input) as Required<ItemInput>
  return id ? prisma.novaStoreItem.update({ where: { id }, data: d }) : prisma.novaStoreItem.create({ data: d })
}
export async function addReadyItems() {
  const have = new Set((await prisma.novaStoreItem.findMany({ select: { titleAr: true } })).map((i) => i.titleAr))
  const add = READY_ITEMS.filter((i) => !have.has(i.titleAr))
  if (add.length) await prisma.novaStoreItem.createMany({ data: add as Required<ItemInput>[] })
  return add.length
}
/** REQUESTED → DELIVERED, or CANCELLED (coins back, stock back) */
export async function decide(id: string, ok: boolean, byId: string) {
  const out = await decideTx(id, ok, byId)
  // S2051: the family + child hear that the prize is ready / was cancelled
  const item = await prisma.novaStoreItem.findUnique({ where: { id: out.itemId }, select: { titleAr: true, titleEn: true, emoji: true } }).catch(() => null)
  const nameAr = `${item?.emoji ?? '🎁'} ${item?.titleAr ?? 'الجايزة'}`, nameEn = `${item?.emoji ?? '🎁'} ${item?.titleEn || item?.titleAr || 'the prize'}`
  await novaNotify(out.studentId, 'NOVA_STORE', (n) => ok
    ? { title: `${n}'s prize is handed over: ${nameEn}`, titleAr: `جايزة ${n} اتسلّمت: ${nameAr}`, message: 'Bought with Nova coins — well done!', messageAr: 'اتاخدت بعملات نوفا — برافو!' }
    : { title: `${n}'s prize was cancelled: ${nameEn}`, titleAr: `جايزة ${n} اتلغت: ${nameAr}`, message: `${out.price} coins are back in the balance.`, messageAr: `${out.price} عملة رجعت للرصيد.` })
  return out
}
async function decideTx(id: string, ok: boolean, byId: string) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.novaRedeem.findUnique({ where: { id } })
    if (!r) throw new StoreError('NOT_FOUND', 'Not found · مش موجود', 404)
    if (r.status !== 'REQUESTED') throw new StoreError('DONE', 'Already decided · اتقرر قبل كده')
    const u = await tx.novaRedeem.updateMany({ where: { id, status: 'REQUESTED' }, data: { status: ok ? 'DELIVERED' : 'CANCELLED', decidedBy: byId, decidedAt: new Date() } })
    if (!u.count) throw new StoreError('DONE', 'Already decided · اتقرر قبل كده')
    if (!ok) await tx.novaStoreItem.updateMany({ where: { id: r.itemId, stock: { not: null } }, data: { stock: { increment: 1 } } })
    return { ...r, status: ok ? 'DELIVERED' : 'CANCELLED' }
  })
}

// ── seasons ──
export async function saveSeason(input: unknown, id?: string) {
  const d = seasonSchema.parse(input) as Required<SeasonInput>
  const others = await prisma.novaSeason.findMany({ where: id ? { id: { not: id } } : {} })
  if (others.some((o) => overlaps(o, d))) throw new StoreError('OVERLAP', 'Another season covers these dates · فيه موسم تاني في نفس التواريخ')
  return id ? prisma.novaSeason.update({ where: { id }, data: d }) : prisma.novaSeason.create({ data: d })
}
export const currentSeason = (day = cairoToday()) => prisma.novaSeason.findFirst({ where: { fromDate: { lte: day }, toDate: { gte: day } } })

/** the child's season pass (own points only); reaching a tier gives its coins once (refKey SEASON:<id>:<tier>) */
export async function childSeason(studentId: string) {
  const s = await currentSeason()
  if (!s) return null
  const xp = (await prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null, day: { gte: s.fromDate, lte: s.toDate } }, _sum: { xp: true } }))._sum.xp ?? 0
  const p = passOf(xp, s.tierXp, s.tiers)
  if (s.tierCoins > 0) {
    for (let t = 1; t <= p.tier; t++) {
      await prisma.novaPoint.create({ data: { studentId, source: 'CHALLENGE', refKey: `SEASON:${s.id}:${t}:${studentId}`, xp: 0, coins: s.tierCoins, day: cairoToday(), reason: `Season pass ${t} · باس الموسم ${t}` } }).catch(() => null)
    }
  }
  return { id: s.id, nameAr: s.nameAr, nameEn: s.nameEn, theme: s.theme, toDate: s.toDate, prizeAr: s.prizeAr, prizeEn: s.prizeEn, tierCoins: s.tierCoins, xp, ...p }
}

/** S1614 numbers for the manager: coins given / spent, what children take most, waiting deliveries */
export async function storeNumbers(campusIds: string[] | null) {
  const studentIds = campusIds ? (await prisma.student.findMany({ where: { campusId: { in: campusIds } }, select: { id: true } })).map((s) => s.id) : null
  const sw = studentIds ? { studentId: { in: studentIds } } : {}
  const [given, spent, top, waiting] = await Promise.all([
    prisma.novaPoint.aggregate({ where: { ...sw, voidedAt: null }, _sum: { coins: true } }),
    prisma.novaRedeem.aggregate({ where: { ...sw, status: { not: 'CANCELLED' } }, _sum: { price: true } }),
    prisma.novaRedeem.groupBy({ by: ['itemId'], where: { ...sw, status: { not: 'CANCELLED' } }, _count: { _all: true }, orderBy: { _count: { itemId: 'desc' } }, take: 5 }),
    prisma.novaRedeem.count({ where: { ...sw, status: 'REQUESTED' } }),
  ])
  const items = await prisma.novaStoreItem.findMany({ where: { id: { in: top.map((t) => t.itemId) } }, select: { id: true, titleAr: true, titleEn: true, emoji: true } })
  return { given: given._sum.coins ?? 0, spent: spent._sum.price ?? 0, waiting, top: top.map((t) => ({ ...items.find((i) => i.id === t.itemId), count: t._count._all })) }
}
