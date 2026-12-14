import { campusWhere, requestPlaces } from '@/lib/places/server'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { checkPermission, CAMPUS_SCOPED_ROLES } from '@/lib/rbac'
import type { Role } from '@prisma/client'
import { qFieldEnum, qInt } from '@/lib/http/query'
import { mayReadMedical } from '@/lib/sensitive/rules'
import { studentNameMatch } from '@/lib/students/name-search'

export async function GET(req: Request) {
  try {
    const session = await auth()
    if (!session) {
      return NextResponse.json({ success: false, error: 'Unauthorized · ادخل على حسابك تاني' }, { status: 401 })
    }
    const role = session.user.role as Role
    if (!checkPermission(role, 'admissions', 'read')) {
      return NextResponse.json({ success: false, error: 'Unauthorized · ادخل على حسابك تاني' }, { status: 401 })
    }

    const { searchParams } = new URL(req.url)
    const status = qFieldEnum('AdmissionRequest', 'status', searchParams.get('status'))
    // a negative / huge page or limit used to answer 500 or load every request at once
    const page = qInt(searchParams.get('page'), 1, 1, 100000)
    const limit = qInt(searchParams.get('limit'), 10, 1, 200)
    const skip = (page - 1) * limit

    const where: any = {}
    if (status) {
      where.status = status
    }
    // M0: requests for the person's places only
    // 2026-10-23 (live test): online requests come in WITHOUT a branch (the public form does not ask) — they belong to
    // every front desk until someone approves them into a branch; otherwise only all-places staff ever saw them
    const placeLimit = campusWhere(await requestPlaces(session.user), 'preferredCampusId')
    where.AND = []
    if (Object.keys(placeLimit).length) where.AND.push({ OR: [placeLimit, { preferredCampusId: null }, { preferredCampusId: '' }] })
    // search (the box on the screen was never sent): applicant names or any phone on the request, inside the place filter
    const q = (searchParams.get('search') ?? '').trim().slice(0, 80)
    if (q) {
      const digits = q.replace(/[\s\-()+]/g, '')
      const phoneFields = ['phoneNumber', 'guardianPhoneNumber', 'fatherPhoneNumber', 'motherPhoneNumber'] as const
      where.AND.push({
        OR: [
          ...studentNameMatch(q),
          ...(/^\d{3,}$/.test(digits) ? phoneFields.map((f) => ({ [f]: { contains: digits } })) : []),
        ],
      })
    }

    const [requests, total] = await Promise.all([
      prisma.admissionRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.admissionRequest.count({ where })
    ])

    return NextResponse.json({
      success: true,
      // step 8: the front desk sees that there is a medical note, never the note itself
      data: mayReadMedical(role) ? requests : requests.map((r) => ({ ...r, medicalNotes: null, medicalHidden: !!r.medicalNotes?.trim() })),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit)
      }
    })
  } catch (error) {
    console.error('[ADMISSIONS_GET]', error)
    return NextResponse.json({ success: false, error: 'Failed to fetch admission requests · الطلبات ماجاتش، جرّب تاني' }, { status: 500 })
  }
}
