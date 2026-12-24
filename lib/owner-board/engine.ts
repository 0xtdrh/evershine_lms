/**
 * S143 «Owner board» (owner 2/12): the 10 numbers that matter on one phone screen — built from the systems already there
 * (one system): business growth (p14: active, new, stopped, continuation, collection, overdue, income / profit, NPS, targets,
 * «needs your attention»), family care (6-5: families at risk), registration (6-1-ب / 6-8: bookings, website funnel),
 * the first-session guarantee (6-7) and renewal answers (why they stop).
 * Places follow the person: a branch manager sees his branch only, and never company profit (owner 2/12).
 * Pure rules: ./calc.ts. Server-only.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import type { Places } from '@/lib/places/rules'
import { businessGrowth } from '@/lib/business/engine'
import { familiesHealth } from '@/lib/crm/bodies-engine'
import { checkPermission } from '@/lib/rbac'
import { REASON_LABEL, monthDone, paced, tile, topReasons, type Tile } from './calc'

const fmtMoney = (n: number) => Math.round(n).toLocaleString('en-US')
const monthStart = (ym: string) => new Date(`${ym}-01T00:00:00.000Z`)
const addMonths = (ym: string, n: number) => { const d = monthStart(ym); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7) }

export async function ownerBoard(user: { id: string; role: string }, places: Places) {
  const today = cairoToday()
  const done = monthDone(today)
  const g = await businessGrowth(user, places, { months: 3 })
  const row = (ym: string) => g.monthRows.find((r) => r.ym === ym)
  const now = row(g.current)!, last = row(g.lastDone)!, before = row(addMonths(g.lastDone, -1))
  const target = (k: string) => g.targets[0].items.find((i) => i.metric === k)
  const tgt = (k: string) => ({ target: target(k)?.target ?? null, targetState: target(k)?.state ?? 'NONE' as const })
  const placeWhere = places.all ? {} : { campusId: { in: places.campusIds } }

  // the same days of last month (for the counts of a running month)
  const startNow = monthStart(g.current), startPrev = monthStart(g.lastDone)
  const prevSameDay = new Date(startPrev.getTime() + (Date.now() - startNow.getTime()))
  const [reasonsRows, bookNow, bookPrev, bookConfirmed, funnelDone, health, guarantee] = await Promise.all([
    prisma.renewalRequest.findMany({ where: { status: 'NO', respondedAt: { gte: startPrev, lt: startNow }, ...(places.all ? {} : { classSectionId: { in: (await prisma.classSection.findMany({ where: { campusId: { in: places.campusIds } }, select: { id: true } })).map((c) => c.id) } }) }, select: { reason: true } }),
    prisma.courseBooking.count({ where: { createdAt: { gte: startNow }, ...placeWhere } }),
    prisma.courseBooking.count({ where: { createdAt: { gte: startPrev, lt: prevSameDay }, ...placeWhere } }),
    prisma.courseBooking.count({ where: { createdAt: { gte: startNow }, status: 'CONFIRMED', ...placeWhere } }),
    places.all ? prisma.registerFunnel.count({ where: { createdAt: { gte: startNow }, mode: 'PUBLIC', finishedAt: { not: null } } }) : Promise.resolve(null),
    familiesHealth(user, false, places),
    prisma.guaranteeAnswer.findMany({ where: { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } }, select: { answer: true, classSectionId: true } }),
  ])
  const gGroups = places.all ? null : new Set((await prisma.classSection.findMany({ where: { id: { in: guarantee.map((x) => x.classSectionId) }, campusId: { in: places.campusIds } }, select: { id: true } })).map((c) => c.id))
  const gRows = guarantee.filter((x) => !gGroups || gGroups.has(x.classSectionId))
  const happyPct = gRows.length ? Math.round((gRows.filter((x) => x.answer === 'HAPPY').length / gRows.length) * 100) : null
  const families = health.counts.RISK + health.counts.WATCH + health.counts.OK
  const reasons = topReasons(reasonsRows)
  const netNow = now.income - now.refunds, netLast = last.income - last.refunds

  const tiles: Tile[] = [
    tile({ key: 'active', en: 'Active students', ar: 'الطلاب النشطين', unit: 'count', value: now.active, prev: last.active, higherIsBetter: true, ...tgt('activeStudents'),
      subEn: 'attended this month', subAr: 'حضروا الشهر ده', href: '/dashboard/business-growth' }),
    tile({ key: 'new', en: 'New students', ar: 'الطلاب الجداد', unit: 'count', value: now.newStudents, prev: paced(last.newStudents, done), higherIsBetter: true, ...tgt('newStudents'),
      subEn: `last month in all: ${last.newStudents}`, subAr: `الشهر اللي فات كله: ${last.newStudents}`, href: '/dashboard/business-growth' }),
    tile({ key: 'stopped', en: `Stopped (${g.lastDone})`, ar: `اللي وقفوا (${g.lastDone})`, unit: 'count', value: last.stopped, prev: before?.stopped ?? null, higherIsBetter: false,
      subEn: reasons.length ? `top reason: ${REASON_LABEL[reasons[0].reason]?.[0] ?? reasons[0].reason}` : 'no reasons recorded', subAr: reasons.length ? `أكتر سبب: ${REASON_LABEL[reasons[0].reason]?.[1] ?? reasons[0].reason}` : 'مفيش أسباب متسجلة',
      details: reasons.map((r) => ({ en: REASON_LABEL[r.reason]?.[0] ?? r.reason, ar: REASON_LABEL[r.reason]?.[1] ?? r.reason, value: r.count })), href: '/dashboard/renewals' }),
    tile({ key: 'continuation', en: `Continued (${g.lastDone})`, ar: `نسبة التجديد (${g.lastDone})`, unit: 'pct', value: last.continuation, prev: before?.continuation ?? null, higherIsBetter: true, ...tgt('continuation'),
      badBelow: 70, href: '/dashboard/renewals' }),
    tile({ key: 'collection', en: 'Collected of what is due', ar: 'التحصيل من المستحق', unit: 'pct', value: now.collectionPct, prev: last.collectionPct, higherIsBetter: true, ...tgt('collection'),
      warnBelow: 80, subEn: `${fmtMoney(now.collected)} of ${fmtMoney(now.invoiced)} EGP`, subAr: `${fmtMoney(now.collected)} من ${fmtMoney(now.invoiced)} جنيه`, href: '/dashboard/accountant/fees' }),
    tile({ key: 'overdue', en: 'Late money', ar: 'الفلوس المتأخرة', unit: 'money', value: g.overdue, prev: null, higherIsBetter: false,
      ...(netLast > 0 ? { badAbove: netLast * 0.2, warnAbove: netLast * 0.1 } : {}), subEn: 'invoices past their due date', subAr: 'فواتير عدّى ميعادها', href: '/dashboard/fees' }),
    g.companyMoney
      ? tile({ key: 'profit', en: `Profit (${g.lastDone})`, ar: `الربح التقريبي (${g.lastDone})`, unit: 'money', value: last.profit, prev: before?.profit ?? null, higherIsBetter: true, badBelow: 0,
          subEn: `income this month so far: ${fmtMoney(netNow)} EGP`, subAr: `دخل الشهر ده لحد دلوقتي: ${fmtMoney(netNow)} جنيه`, href: '/dashboard/month-close' })
      : tile({ key: 'income', en: 'Income this month', ar: 'دخل الشهر', unit: 'money', value: Math.round(netNow), prev: paced(netLast, done), higherIsBetter: true, ...tgt('income'),
          subEn: `last month in all: ${fmtMoney(netLast)} EGP`, subAr: `الشهر اللي فات كله: ${fmtMoney(netLast)} جنيه`, href: '/dashboard/business-growth' }),
    tile({ key: 'registration', en: 'New bookings', ar: 'التسجيل (حجوزات جديدة)', unit: 'count', value: bookNow, prev: bookPrev, higherIsBetter: true,
      subEn: `${bookConfirmed} confirmed${funnelDone != null ? ` · ${funnelDone} from the website` : ''}`, subAr: `${bookConfirmed} اتأكدوا${funnelDone != null ? ` · ${funnelDone} من الموقع` : ''}`, href: '/dashboard/reports/registration' }),
    tile({ key: 'atRisk', en: 'Families at risk', ar: 'عائلات في خطر نخسرها', unit: 'count', value: health.counts.RISK, prev: null, higherIsBetter: false,
      ...(families ? { badAbove: families * 0.15, warnAbove: families * 0.05 } : {}),
      subEn: `${health.counts.WATCH} to watch · of ${families} families`, subAr: `${health.counts.WATCH} محتاجين متابعة · من ${families} عيلة`,
      details: health.rows.filter((r) => r.level === 'RISK').slice(0, 5).map((r) => ({ en: r.name, ar: r.name, value: r.children.join('، ') })), href: '/dashboard/crm?tab=risk' }),
    tile({ key: 'satisfaction', en: `Family satisfaction (NPS ${g.lastDone})`, ar: `رضا العائلات (NPS ${g.lastDone})`, unit: 'score', value: last.nps, prev: before?.nps ?? null, higherIsBetter: true, warnBelow: 30, badBelow: 0,
      subEn: [happyPct != null ? `first session: ${happyPct}% happy` : null, last.rating != null ? `sessions ${last.rating}/5` : null].filter(Boolean).join(' · ') || 'no answers yet',
      subAr: [happyPct != null ? `أول حصة: ${happyPct}% مبسوطين` : null, last.rating != null ? `الحصص ${last.rating}/5` : null].filter(Boolean).join(' · ') || 'مفيش ردود لسه',
      href: '/dashboard/ratings' }),
  ]

  // S1724 (owner 21/12): groups that may lose money NOW (the daily loss check, lib/loss) — counts only, so a branch manager sees it too
  const risk = await (await import('@/lib/loss/engine')).riskGroups(places).catch(() => [])
  tiles.push(tile({ key: 'groupsLosing', en: 'Groups that may lose', ar: 'جروبات في خطر', unit: 'count', value: risk.length, prev: null, higherIsBetter: false, badAbove: 0,
    subEn: risk.length ? `${risk.filter((r) => r.flag === 'LOSS').length} red · ${risk.filter((r) => r.flag === 'LOW').length} yellow` : 'every group covers its costs', subAr: risk.length ? `${risk.filter((r) => r.flag === 'LOSS').length} أحمر · ${risk.filter((r) => r.flag === 'LOW').length} أصفر` : 'كل الجروبات بتغطي تكلفتها',
    details: risk.slice(0, 5).map((r) => ({ en: r.name, ar: r.name, value: r.breakEven != null ? `${r.students}/${r.breakEven}` : `${r.students}` })), href: '/dashboard/profitability#risk' }))

  // S1122 (owner 18/12): the partners (schools, nurseries…) — children learning at their places, the biggest 3, and (money
  // people only) what is still open on approved statements. Shown only when the person's places include a partner place.
  const pPlaces = await prisma.campus.findMany({ where: { kind: 'PARTNER', partnerId: { not: null }, ...(places.all ? {} : { id: { in: places.campusIds } }) }, select: { id: true, partnerId: true, partner: { select: { name: true } } } })
  if (pPlaces.length) {
    // ZG06/ZG10 tests (18/12): CHILDREN, not enrolments (a child in two classes is one child — the education stats count the
    // same way), plus the classes counted by head only (no named children)
    const pIds = pPlaces.map((p) => p.id)
    const [named, headOnly] = await Promise.all([
      prisma.studentEnrollment.findMany({ where: { status: 'ACTIVE', classSection: { campusId: { in: pIds }, status: 'ACTIVE' } }, select: { studentId: true, classSection: { select: { campusId: true } } } }),
      prisma.classSection.findMany({ where: { campusId: { in: pIds }, status: 'ACTIVE', unnamedHeadcount: { gt: 0 } }, select: { campusId: true, unnamedHeadcount: true } }),
    ])
    const byPartner = new Map<string, { name: string; n: number; kids: Set<string> }>()
    const slot = (campusId: string) => {
      const pl = pPlaces.find((p) => p.id === campusId)
      if (!pl?.partnerId) return null
      const cur = byPartner.get(pl.partnerId) ?? { name: pl.partner?.name ?? '', n: 0, kids: new Set<string>() }
      byPartner.set(pl.partnerId, cur)
      return cur
    }
    for (const e of named) { const cur = slot(e.classSection.campusId); if (cur && !cur.kids.has(e.studentId)) { cur.kids.add(e.studentId); cur.n++ } }
    for (const g of headOnly) { const cur = slot(g.campusId); if (cur) cur.n += g.unnamedHeadcount ?? 0 }
    const total = [...byPartner.values()].reduce((n, x) => n + x.n, 0)
    const money = checkPermission(user.role as never, 'partner_finance' as never, 'read' as never)
    const owed = money ? (await (await import('@/lib/partners/statement-engine')).openBalances()).filter((b) => byPartner.has(b.partnerId) || places.all).reduce((s, b) => s + (b.rest > 0 ? b.rest : 0), 0) : null
    tiles.push(tile({ key: 'partners', en: 'Children at partners', ar: 'أطفال عند الشركاء', unit: 'count', value: total, prev: null, higherIsBetter: true,
      subEn: `${byPartner.size} partners${owed != null ? ` · partners owe us ${fmtMoney(owed)} EGP` : ''}`, subAr: `${arCount(byPartner.size, AR_NOUN.partner)}${owed != null ? ` · لينا عندهم ${fmtMoney(owed)} جنيه` : ''}`,
      details: [...byPartner.values()].sort((a, b) => b.n - a.n).slice(0, 3).map((x) => ({ en: x.name, ar: x.name, value: x.n })), href: '/dashboard/partners' }))
  }

  // S1331: what the events bring — guests of the last 90 days who became students
  const guests = await (await import('@/lib/events/guest-staff')).guestConversion(places.all ? null : places.campusIds)
  if (guests.guests) tiles.push(tile({ key: 'eventGuests', en: 'Event guests who registered (90 days)', ar: 'ضيوف الفعاليات اللي سجّلوا (90 يوم)', unit: 'count', value: guests.registered, prev: null, higherIsBetter: true,
    subEn: `of ${guests.guests} guests · paid ${fmtMoney(guests.money)} EGP`, subAr: `من ${arCount(guests.guests, AR_NOUN.guest)} · دفعوا ${fmtMoney(guests.money)} جنيه`, href: '/dashboard/events?when=guests' }))

  // S1289: the events of the last 90 days — what they left and how many children joined after them
  const ev = checkPermission(user.role as never, 'fees', 'read') ? await (await import('@/lib/events/money')).eventsTile(places) : null
  if (ev?.events) tiles.push(tile({ key: 'events', en: 'Students who joined after an event (90 days)', ar: 'طلاب انضموا بعد فعالية (90 يوم)', unit: 'count', value: ev.joined, prev: null, higherIsBetter: true,
    subEn: `${ev.events} events · ${ev.came} children · ${ev.profit >= 0 ? 'left' : 'cost'} ${fmtMoney(Math.abs(ev.profit))} EGP`, subAr: `${ev.events} فعالية · ${ev.came} طفل · ${ev.profit >= 0 ? 'سابت' : 'كلّفت'} ${fmtMoney(Math.abs(ev.profit))} جنيه`, href: '/dashboard/events?when=report' }))

  return { current: g.current, lastDone: g.lastDone, today, companyMoney: g.companyMoney, scopeKey: g.scopeKey, tiles, attention: g.attention.slice(0, 6) }
}
export type OwnerBoard = Awaited<ReturnType<typeof ownerBoard>>
