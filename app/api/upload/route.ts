/**
 * GET /api/upload
 * Returns a signed token allowing the frontend to upload a file directly
 * to Cloudinary. Bypasses the Vercel 4.5MB payload limit.
 */

import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { COURSE_MEDIA_FORMATS, generateUploadSignature, getBaseUploadFolder, isCloudinaryConfigured } from '@/lib/cloudinary'

const PORTAL_ROLES = new Set(['STUDENT', 'PARENT', 'GUARDIAN'])

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = String(session.user.role)

  const { searchParams } = new URL(request.url)
  const rawFolderParam = searchParams.get('folder') ?? ''
  const folderParam = rawFolderParam.replace(/^\/+|\/+$/g, '').trim()

  // Enforce safe folder structure and normalize slashes
  const baseFolder = getBaseUploadFolder()
  const allowedFolders = ['students', 'teachers', 'fee-proofs', 'documents', 'challans', 'results', 'announcements', 'website', 'course-media']

  // Students and parents may only upload payment proofs (fees page). Staff may
  // use the other folders. Anything else is refused instead of going to misc.
  const portalFolders = ['challans', 'fee-proofs']
  if (PORTAL_ROLES.has(role) && !portalFolders.includes(folderParam)) return errors.forbidden()
  if (!allowedFolders.includes(folderParam)) return errors.badRequest('Unknown upload folder')
  if (folderParam === 'course-media' && !checkPermission(normalizeRole(role), 'website', 'update')) return errors.forbidden()
  const folder = `${baseFolder}/${folderParam}`
  // S57: no storage keys = a clear «not available» (503) instead of a logged server error
  if (!isCloudinaryConfigured()) return errorResponse('UPLOAD_UNAVAILABLE', 'Uploading files is not available right now — الرفع مش متاح دلوقتي', 503)

  try {
    const sig = generateUploadSignature(folder, folderParam === 'course-media' ? COURSE_MEDIA_FORMATS : undefined)
    return successResponse(sig)
  } catch (error) {
    console.error('Cloudinary Signature Error:', error)
    return errors.internal()
  }
}
