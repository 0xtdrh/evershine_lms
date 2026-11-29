/**
 * «قواعدي» server side: the general rules from today's settings (./family-rules.ts), the rules of each child's group
 * (the exact list the parent accepts, ./group-rules-engine.ts), the policies the family agreed to, and the parent guide.
 */

import { prisma } from '@/lib/prisma'
import { buildFamilyRules, type Section } from './family-rules'
import { rulesForGroup } from './group-rules-engine'
import { getRequestSettings } from '@/lib/student-requests/engine'
import { getRenewalSettings } from '@/lib/groups/renewal'
import { getWalletSettings } from '@/lib/wallet/engine'
import { getPolicySettings } from '@/lib/assignments/engine'
import { resolvePolicy as resolveHomework } from '@/lib/assignments/rules'
import { getVideoSettings } from '@/lib/videos/engine'
import { getFeesSettings } from '@/lib/fees-extra/engine'
import { getReferralSettings } from '@/lib/referrals/engine'
import { getComplaintSettings } from '@/lib/complaints/engine'
import { resolvePolicy as resolveGroupPolicy } from '@/lib/groups/policy'
import { resolveExcuseRule } from '@/lib/excuses/rules'
import { getLmsSettings } from '@/lib/lms/settings'
import { getSchoolSettings } from '@/lib/schools/engine'
import { sectionsFor } from '@/lib/guide/content'

export async function generalFamilyRules(): Promise<Section[]> {
  const [requests, renewal, wallet, hw, videos, fees, referral, complaints, gp, ex, lms, schools] = await Promise.all([
    getRequestSettings(), getRenewalSettings(), getWalletSettings(), getPolicySettings(), getVideoSettings(), getFeesSettings(),
    getReferralSettings(), getComplaintSettings(), prisma.groupPolicy.findMany(), prisma.excuseRule.findMany(), getLmsSettings(), getSchoolSettings(),
  ])
  const policy = resolveGroupPolicy(gp, {})
  const excuse = resolveExcuseRule(ex, {})
  const homework = resolveHomework(hw?.company ?? null)
  return buildFamilyRules({
    requests, renewal,
    wallet: { paymobFeePercent: Number(wallet.paymobFeePercent) || 0, paymobFeeFixed: Number(wallet.paymobFeeFixed) || 0, hasWithdrawFees: Object.keys(wallet.withdrawFees ?? {}).length > 0, lowBalanceDays: Number(wallet.lowBalanceDays) || 3 },
    homework, videos: { deviceLimit: videos.deviceLimit },
    fees: { payFirst: (fees as { payFirst?: 'FEES' | 'TUITION' }).payFirst === 'TUITION' ? 'TUITION' : 'FEES' },
    referral, complaints,
    groupPolicy: { entry: policy.entry, minStudents: policy.minStudents, nextMonthKeepDays: policy.nextMonthKeepDays },
    excuse: { autoApprove: !!excuse.autoApprove, daysAfter: Number(excuse.daysAfter) || 0 },
    online: { parentJoinsUntilAge: lms.parentJoinMaxAge || null },
    schools: { familyMode: schools.familyMode },
  })
}

async function kidsOf(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { guardian: { select: { students: { select: { id: true, firstName: true, lastName: true } } } }, parent: { select: { students: { select: { id: true, firstName: true, lastName: true } } } } } })
  const all = [...(u?.guardian?.students ?? []), ...(u?.parent?.students ?? [])]
  return all.filter((k, i) => all.findIndex((x) => x.id === k.id) === i)
}

export async function familyRules(user: { id: string; role: string }) {
  const kids = await kidsOf(user.id)
  const enrollments = kids.length ? await prisma.studentEnrollment.findMany({
    where: { studentId: { in: kids.map((k) => k.id) }, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never }, classSection: { isActive: true } },
    select: { studentId: true, classSection: { select: { id: true, className: true, sectionName: true, kind: true, campus: { select: { name: true } }, level: { select: { name: true, subject: { select: { name: true } } } } } } },
  }) : []
  const accepted = await prisma.groupRulesAcceptance.findMany({ where: { userId: user.id }, select: { classSectionId: true, studentId: true, rulesHash: true, acceptedAt: true }, orderBy: { acceptedAt: 'desc' } })
  const groups = []
  for (const e of enrollments) {
    const r = await rulesForGroup(e.classSection.id)
    if (!r) continue
    const kid = kids.find((k) => k.id === e.studentId)!
    const a = accepted.find((x) => x.classSectionId === e.classSection.id && x.studentId === kid.id && x.rulesHash === r.hash)
    const g = e.classSection
    groups.push({
      groupId: g.id, studentId: kid.id, child: kid.firstName, group: `${g.className} ${g.sectionName}`.trim(), place: g.campus?.name ?? '',
      level: g.level ? `${g.level.subject?.name ?? ''} › ${g.level.name}` : '', items: r.items, acceptedAt: a?.acceptedAt ?? null,
      printHref: `/reports/group-rules/${g.id}?student=${kid.id}`,
    })
  }
  const agreements = await prisma.agreement.findMany({ where: { audience: 'PARENT', isActive: true }, select: { id: true, key: true, titleEn: true, titleAr: true, bodyEn: true, bodyAr: true, version: true, isPublic: true }, orderBy: { sortOrder: 'asc' } })
  const acc = agreements.length ? await prisma.agreementAcceptance.findMany({ where: { userId: user.id, agreementId: { in: agreements.map((x) => x.id) } }, select: { agreementId: true, version: true, acceptedAt: true } }) : []
  const guide = sectionsFor('PARENT').filter((s) => s.key === 'PARENT').flatMap((s) => s.steps)
  return {
    general: await generalFamilyRules(),
    groups,
    agreements: agreements.map((x) => ({ key: x.key, en: x.titleEn, ar: x.titleAr, bodyEn: x.bodyEn, bodyAr: x.bodyAr, publicHref: x.isPublic ? `/policies/${x.key}` : null, acceptedAt: acc.find((a) => a.agreementId === x.id && a.version === x.version)?.acceptedAt ?? null })),
    guide,
  }
}
