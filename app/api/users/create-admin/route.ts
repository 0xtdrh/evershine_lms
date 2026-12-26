/**
 * POST /api/users/create-admin — Allow SUPER_ADMIN to provision a campus-level administrator account (User + Admin profile)
 */

import { securityAlert } from '@/lib/security/alerts'
import { passwordProblem } from '@/lib/security/password-policy'
import { allowsCampus } from '@/lib/places/rules'
import { loadPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { hash } from '@node-rs/argon2'
import { z } from 'zod'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }

const createAdminSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(50), // S2128 (23/12): a name of spaces only is no name
  lastName: z.string().trim().min(1, 'Last name is required').max(50),
  email: z.string().email('Invalid email address').toLowerCase().trim(),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  role: z.enum(['ADMIN', 'SUPER_ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING']),
  campusId: z.string().optional(),
  department: z.string().max(100).optional().nullable(),
})

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) {
    return errors.unauthorized()
  }

  // Security gate: only SuperAdmin can create administrator accounts.
  // Campus-level Admins are scoped operators and must not provision peer admins.
  if (session.user.role !== 'SUPER_ADMIN') {
    return errors.forbidden('Only Super Administrators can create administrator accounts.')
  }

  let body: any
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: [], message: 'Invalid JSON payload' }] } as never)
  }

  const parsed = createAdminSchema.safeParse(body)
  if (!parsed.success) {
    return errors.validation({
      errors: parsed.error.issues.map((issue) => ({
        path: issue.path.map(String),
        message: issue.message,
      })),
    } as never)
  }

  const { firstName, lastName, email, password, role, campusId, department } = parsed.data
  { const weak = passwordProblem(role, password); if (weak) return errors.validation({ errors: [{ path: ['password'], message: `${weak.en} · ${weak.ar}` }] } as never) }
  // M0: new staff only in one of the person's places
  if (campusId && !allowsCampus(await loadPlaces(session.user), campusId)) return errors.forbidden('This place is not yours')

  if (role === 'SUPER_ADMIN') {
    return errors.forbidden('Super Administrator accounts must be created through the protected bootstrap process.')
  }

  // Campus is required for ADMIN, SUPER_ADMIN, BRANCH_MANAGER, and SECRETARY.
  // MARKETING staff may optionally be unscoped (works across campuses).
  const campusRequired = role !== 'MARKETING'
  if (campusRequired && !campusId) {
    return errors.validation({
      errors: [{ path: ['campusId'], message: 'Campus assignment is required for this role' }],
    } as never)
  }

  try {
    // Check if the campus exists (only when one was provided)
    if (campusId) {
      const campus = await prisma.campus.findUnique({
        where: { id: campusId },
      })

      if (!campus) {
        return errors.validation({
          errors: [{ path: ['campusId'], message: 'Selected campus does not exist' }],
        } as never)
      }
    }

    // Check if user already exists
    const existingUser = await prisma.user.findUnique({
      where: { email },
    })

    if (existingUser) {
      return errors.validation({
        errors: [{ path: ['email'], message: 'Email address is already in use by another account' }],
      } as never)
    }

    const passwordHash = await hash(password, ARGON2_OPTIONS)

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create User
      const newUser = await tx.user.create({
        data: {
          email,
          passwordHash,
          role,
          isActive: true,
          // staff page (piece أ): the person changes the temporary password at the first sign-in
          mustChangePassword: body?.mustChangePassword === true,
        },
      })

      // 2. Create the appropriate profile record for the selected role
      let profileId: string
      if (role === 'BRANCH_MANAGER') {
        const p = await tx.branchManager.create({
          data: { userId: newUser.id, firstName, lastName, campusId: campusId!, department: department || null, isActive: true },
        })
        profileId = p.id
      } else if (role === 'SECRETARY') {
        const p = await tx.secretary.create({
          data: { userId: newUser.id, firstName, lastName, campusId: campusId!, isActive: true },
        })
        profileId = p.id
      } else if (role === 'MARKETING') {
        const p = await tx.marketingStaff.create({
          data: { userId: newUser.id, firstName, lastName, campusId: campusId || null, isActive: true },
        })
        profileId = p.id
      } else {
        const p = await tx.admin.create({
          data: { userId: newUser.id, firstName, lastName, campusId: campusId!, department: department || null, isActive: true },
        })
        profileId = p.id
      }

      // 3. Create Audit Log
      await tx.auditLog.create({
        data: {
          userId: session.user.id,
          action: 'CREATE',
          entityType: `${role}Profile`,
          entityId: newUser.id,
          changes: {
            email,
            role,
            firstName,
            lastName,
            campusId: campusId || null,
            department: department || null,
          },
        },
      })

      return { userId: newUser.id, profileId }
    })

    if (['SUPER_ADMIN', 'ADMIN'].includes(String(role))) await securityAlert('NEW_ADMIN', { actorId: session.user.id, text: `${email} (${role})` })
    return successResponse(result, { message: 'Account created successfully' })
  } catch (err: any) {
    console.error('[CREATE_ADMIN_ERROR]', err)
    return errors.internal()
  }
}
