import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import cloudinary from '@/lib/cloudinary'
import { errors } from '@/lib/api-response'

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user) return errors.unauthorized()

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        profilePictureUrl: true,
        profilePicturePublicId: true,
        profileStatus: true,
        profileUpdatedAt: true,
        profileSource: true,
      },
    })

    if (!user) {
      return errors.notFound('User')
    }

    return NextResponse.json({ success: true, data: user })
  } catch (error) {
    console.error('[PROFILE_ME_GET]', error)
    return errors.internal()
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Please sign in again · ادخل على حسابك تاني' }, { status: 401 })
    if (!['SUPER_ADMIN', 'ACCOUNTANT', 'ADMIN', 'GUARDIAN'].includes(session.user.role)) {
      return NextResponse.json({ success: false, error: 'You cannot change these details yourself · مش من صلاحياتك تغيّر البيانات دي بنفسك' }, { status: 403 })
    }

    const formData = await request.formData()
    const displayName = formData.get('displayName')?.toString()?.trim()
    const profileImageFile = formData.get('profileImage') as File | null

    // Validate displayName if provided
    if (displayName !== undefined && displayName !== null && displayName !== '') {
      if (displayName.length < 2 || displayName.length > 80) {
        return NextResponse.json(
          { success: false, error: 'The name is between 2 and 80 letters · الاسم من 2 لـ 80 حرف' },
          { status: 400 }
        )
      }
    }

    let profilePictureUrl: string | null = null
    let profilePicturePublicId: string | null = null

    // Handle file upload if provided
    if (profileImageFile && profileImageFile.size > 0) {
      // security part 3 (23/11): a photo only (any file used to be accepted as "auto" and kept public)
      if (profileImageFile.size > 4 * 1024 * 1024) {
        return NextResponse.json({ success: false, error: 'The photo is larger than 4 MB · الصورة أكبر من 4 ميجا' }, { status: 400 })
      }
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(profileImageFile.type)) {
        return NextResponse.json({ success: false, error: 'Use a JPG, PNG or WEBP photo · استخدم صورة JPG أو PNG أو WEBP' }, { status: 400 })
      }
      try {
        const buffer = Buffer.from(await profileImageFile.arrayBuffer())

        // Delete old image if it exists
        const currentUser = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { profilePicturePublicId: true },
        })

        if (currentUser?.profilePicturePublicId) {
          try {
            await cloudinary.uploader.destroy(currentUser.profilePicturePublicId)
          } catch (delErr) {
            console.warn('[PROFILE_PICTURE_DELETE_OLD]', delErr)
          }
        }

        // Upload new image
        const uploadResult = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              folder: 'technova/profile-pictures',
              resource_type: 'image',
              allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
              width: 400,
              height: 400,
              crop: 'fill',
              quality: 'auto',
              fetch_format: 'auto',
            },
            (error, result) => {
              if (error) reject(error)
              else resolve(result)
            }
          )
          stream.end(buffer)
        })

        const result = uploadResult as any
        profilePictureUrl = result.secure_url
        profilePicturePublicId = result.public_id
      } catch (uploadErr) {
        console.error('[PROFILE_PICTURE_UPLOAD]', uploadErr)
        return NextResponse.json(
          { success: false, error: 'The photo was not uploaded, try again · الصورة مااترفعتش، جرّب تاني' },
          { status: 500 }
        )
      }
    }

    // Update user profile
    const updateData: any = {
      profileStatus: 'ACTIVE',
      profileUpdatedAt: new Date(),
      profileSource: 'SELF',
    }

    if (displayName !== undefined && displayName !== null && displayName !== '') {
      updateData.displayName = displayName
    }

    if (profilePictureUrl !== null) {
      updateData.profilePictureUrl = profilePictureUrl
      updateData.profilePicturePublicId = profilePicturePublicId
    }

    const user = await prisma.user.update({
      where: { id: session.user.id },
      data: updateData,
      select: {
        id: true,
        email: true,
        role: true,
        displayName: true,
        profilePictureUrl: true,
        profilePicturePublicId: true,
        profileStatus: true,
        profileUpdatedAt: true,
        profileSource: true,
      },
    })

    return NextResponse.json({ success: true, data: user })
  } catch (error) {
    console.error('[PROFILE_ME_PATCH]', error)
    return NextResponse.json({ success: false, error: 'Your details were not saved, try again · بياناتك مااتحفظتش، جرّب تاني' }, { status: 500 })
  }
}
