import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { verifyUrl } from '@/lib/certificates/rules'
import { siteBase } from '@/lib/certificates/engine'
import { errors, successResponse } from '@/lib/api-response'
import { printItems } from '@/lib/certificates/print'
import { copiesOf, plainDesign } from '@/lib/certificates/design'
import { getCertSettings } from '@/lib/certificates/settings'
import { familyPrintState } from '@/lib/certificates/family-print'

/**
 * GET /api/certificates/mine?studentId=xxx
 * Student sees their own certificates; a guardian must pass studentId for
 * one of their linked children. Certificates still awaiting the reveal
 * ceremony are included but flagged isRevealed:false so the UI can render
 * them blurred with a "ceremony coming soon" message — never hidden
 * entirely, since the student/parent should know a certificate was earned.
 */
export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()

  let studentId: string | null = null

  if (session.user.role === 'STUDENT') {
    const student = await prisma.student.findUnique({ where: { userId: session.user.id }, select: { id: true } })
    if (!student) return errors.notFound('Student profile')
    studentId = student.id
  } else if (session.user.role === 'GUARDIAN' || session.user.role === 'PARENT') {
    const requestedId = request.nextUrl.searchParams.get('studentId')
    if (!requestedId) return errors.validation({ errors: [{ path: ['studentId'], message: 'studentId is required' }] } as never)
    const guardian = await prisma.guardian.findUnique({
      where: { userId: session.user.id },
      include: { students: { select: { id: true } } },
    })
    const isLinked = guardian?.students.some((s) => s.id === requestedId)
    if (!isLinked) return errors.forbidden('This student is not linked to your account')
    studentId = requestedId
  } else {
    return errors.forbidden()
  }

  // 9-ب batch 2: a certificate waiting for a manager's approval is not shown yet; one hidden for an unpaid invoice shows
  // as «ready after payment» without its design / QR; the secret code / QR only once revealed.
  const certificates = await prisma.certificate.findMany({
    where: { studentId: studentId!, status: 'VALID', OR: [{ holdReason: null }, { holdReason: 'INVOICE' }] },
    include: {
      subject: { select: { name: true } },
      template: { select: { backgroundUrl: true, fieldLayout: true, widthPx: true, heightPx: true } },
      levelResult: { select: { studentEnrollment: { select: { classSectionId: true } } } },
    },
    orderBy: { issuedDate: 'desc' },
  })
  // owner 11/12: may the family print it (rule «print» + prints left, S715)
  const printOf = await familyPrintState(certificates.filter((c) => c.isRevealed && !c.holdReason))

  // S890 (owner 13/12): the card shows the certificate exactly as it prints (its design + language); only open ones
  const openIds = certificates.filter((c) => c.isRevealed && !c.holdReason).map((c) => c.id)
  const drawn = openIds.length ? await printItems({ id: session.user.id as string, role: session.user.role as string }, openIds, [studentId!]) : []
  const plain = openIds.length ? plainDesign((await getCertSettings()).language) : null
  const viewOf = new Map(drawn.map((i) => [i.id, { data: i.data, plain: !i.design, copies: copiesOf(i.design ?? plain!).map((d) => ({ language: d.language, orientation: d.orientation, signatures: d.signatures, front: d.front })) }]))

  return successResponse(certificates.map((c) => {
    const locked = c.holdReason === 'INVOICE'
    const open = c.isRevealed && !locked
    return {
      id: c.id, title: c.title, type: c.type, certificateNumber: c.certificateNumber, issuedDate: c.issuedDate,
      isRevealed: open, lockedUntilPaid: locked, subject: c.subject,
      // only the system's own scope tags (never a staff note)
      remarks: /^(RECORDED|TRACK_GRADUATION|STAR_MONTH|EVENT):\S{1,120}$/u.test(c.remarks ?? '') ? c.remarks : null,
      qrCodeUrl: open ? c.qrCodeUrl : null, template: open ? c.template : null,
      // 9-ب batch 4 (S687): the family shares a link that PROVES the certificate (number + secret code → full details)
      shareUrl: open && c.verifyCode ? verifyUrl(siteBase(), c.certificateNumber, c.verifyCode) : null,
      view: open ? viewOf.get(c.id) ?? null : null,
      print: open ? printOf.get(c.id) ?? null : null,
      // S709: the square picture to post needs the name as it is on the certificate (the frozen copy)
      studentName: open ? (((c.snapshot ?? null) as { fullNameAr?: string | null; fullNameEn?: string | null } | null)?.fullNameAr || ((c.snapshot ?? null) as { fullNameEn?: string | null } | null)?.fullNameEn || null) : null,
    }
  }))
}
