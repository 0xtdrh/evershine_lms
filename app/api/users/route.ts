/**
 * GET /api/users — Paginated/searchable list of all system users (Admin/Super Admin only)
 */

import { userWhere } from '@/lib/places/rules'
import { requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse, paginatedResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { containsVariants } from '@/lib/students/name-search'
import { qEnum, qInt } from '@/lib/http/query'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  
  // Checking admin permission to read users
  if (!checkPermission(session.user.role as Role, 'users', 'read')) {
    return errors.forbidden()
  }

  const { searchParams } = new URL(request.url)
  const query = searchParams.get('query') || ''
  const roleParam = searchParams.get('role') || ''
  const page = qInt(searchParams.get('page'), 1, 1, 100000)
  const limit = qInt(searchParams.get('limit'), 20, 1, 100)

  const where: any = {}

  if (roleParam) {
    if (roleParam.includes(',')) {
      // only real roles: an unknown one in the address used to crash the list (night hunt 7/12)
      where.role = { in: roleParam.split(',').filter((r) => qEnum('Role', r)) as Role[] }
    } else {
      where.role = { in: [qEnum('Role', roleParam)].filter(Boolean) as Role[] } // unknown role → nobody
    }
  }

  // Campus admins may manage campus accounts, but must never enumerate the
  // highest-privilege Super Administrator identities.
  if (session.user.role === 'ADMIN') {
    where.role = where.role?.in
      ? { in: where.role.in.filter((role: Role) => role !== 'SUPER_ADMIN') }
      : { not: 'SUPER_ADMIN' as Role }
  }

  if (query) {
    // WHY no mode: 'insensitive' on any contains clause below:
    // MySQL utf8mb4_unicode_ci collation handles case-insensitive LIKE natively.
    // mode: 'insensitive' is a PostgreSQL-only Prisma option and throws a runtime
    // error on MySQL, causing all user searches to return empty results.
    where.OR = [
      { email: { contains: query } },
      {
        student: {
          OR: [
            ...containsVariants('firstName', query),
            ...containsVariants('lastName', query),
            ...containsVariants('fatherName', query),
          ],
        },
      },
      {
        teacher: {
          OR: [
            ...containsVariants('firstName', query),
            ...containsVariants('lastName', query),
          ],
        },
      },
      {
        admin: {
          OR: [
            ...containsVariants('firstName', query),
            ...containsVariants('lastName', query),
          ],
        },
      },
      {
        parent: {
          OR: [
            ...containsVariants('firstName', query),
            ...containsVariants('lastName', query),
          ],
        },
      },
      {
        guardian: {
          OR: [
            ...containsVariants('firstName', query),
            ...containsVariants('lastName', query),
            // Parents are identified by phone number (Credential Management search)
            { phoneNumber: { contains: query.replace(/[\s\-()]/g, '') } },
          ],
        },
      },
    ]
  }

  try {
    // M0: accounts of the person's places (+ their own)
  Object.assign(where, userWhere(await requestPlaces(session.user), session.user.id))

  // ?summary=1 → the numbers of the Admins tab over EVERY matching account (the screen used to
  // count only the 10 rows of the page it shows)
  if (searchParams.get('summary') === '1') {
    const userIs = { user: where }
    const [superAdmins, a, b, c, d] = await Promise.all([
      prisma.user.count({ where: { AND: [where, { role: 'SUPER_ADMIN' as Role }] } }),
      prisma.admin.findMany({ where: userIs, select: { campusId: true }, distinct: ['campusId'] }),
      prisma.branchManager.findMany({ where: userIs, select: { campusId: true }, distinct: ['campusId'] }),
      prisma.secretary.findMany({ where: userIs, select: { campusId: true }, distinct: ['campusId'] }),
      prisma.marketingStaff.findMany({ where: { ...userIs, campusId: { not: null } }, select: { campusId: true }, distinct: ['campusId'] }),
    ])
    const campuses = new Set([...a, ...b, ...c, ...d].map((r) => r.campusId).filter(Boolean))
    return successResponse({ superAdmins, campuses: campuses.size })
  }

  const [total, users] = await prisma.$transaction([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          student: { select: { firstName: true, lastName: true } },
          teacher: { select: { firstName: true, lastName: true } },
          admin: {
            include: {
              campus: {
                select: { id: true, name: true }
              }
            }
          },
          branchManager: {
            include: {
              campus: { select: { id: true, name: true } }
            }
          },
          secretary: {
            include: {
              campus: { select: { id: true, name: true } }
            }
          },
          marketingStaff: {
            include: {
              campus: { select: { id: true, name: true } }
            }
          },
          parent: { select: { firstName: true, lastName: true } },
          guardian: { select: { firstName: true, lastName: true } },
          accountant: {
            include: {
              campus: { select: { id: true, name: true } }
            }
          },
        },
      }),
    ])

    const formattedUsers = users.map((u) => {
      const profile = u.student ?? u.teacher ?? u.admin ?? u.branchManager ?? u.secretary ?? u.marketingStaff ?? u.parent ?? u.guardian ?? u.accountant
      const name = profile ? `${profile.firstName} ${profile.lastName}` : 'No Profile Associated'
      const staffProfile = u.admin ?? u.branchManager ?? u.secretary ?? u.marketingStaff
      return {
        id: u.id,
        email: u.email,
        role: u.role,
        isActive: u.isActive,
        profilePictureUrl: u.profilePictureUrl,
        name,
        lastLogin: u.lastLogin,
        adminProfile: staffProfile ? {
          firstName:  staffProfile.firstName,
          lastName:   staffProfile.lastName,
          campusId:   staffProfile.campusId,
          campusName: staffProfile.campus?.name ?? 'Unassigned',
          department: 'department' in staffProfile ? (staffProfile.department ?? 'N/A') : 'N/A'
        } : null,
        accountantProfile: u.accountant ? {
          firstName:   u.accountant.firstName,
          lastName:    u.accountant.lastName,
          employeeId:  u.accountant.employeeId,
          campusId:    u.accountant.campusId,
          campusName:  u.accountant.campus?.name ?? 'Unassigned',
          phoneNumber: u.accountant.phoneNumber,
        } : null
      }
    })

    return paginatedResponse(formattedUsers, { page, limit, total })
  } catch (err: any) {
    console.error('[USERS_GET_ERROR]', err)
    return errors.internal()
  }
}
