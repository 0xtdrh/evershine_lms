import { readFile } from 'fs/promises'
import path from 'path'
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'

/**
 * GET /api/version
 *
 * Returns the deployed build identity so you can verify a Hostinger deployment
 * from a browser tab or curl without SSH access.
 *
 * WHY this exists: After merging and deploying, visit /api/version to confirm
 * the buildId changed. If it matches the pre-deploy value, the build did not run.
 *
 * SECURITY: Returns no secrets, credentials, database URLs, or internal paths.
 */
export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type BuildMetadata = {
  buildId: string
  revision: string | null
  builtAt: string
}

async function readBuildMetadata(): Promise<BuildMetadata | null> {
  try {
    const raw = await readFile(path.join(process.cwd(), 'public', 'build-info.json'), 'utf8')
    const parsed = JSON.parse(raw) as Partial<BuildMetadata>
    if (typeof parsed.buildId !== 'string' || typeof parsed.builtAt !== 'string') return null
    return {
      buildId: parsed.buildId,
      revision: typeof parsed.revision === 'string' ? parsed.revision : null,
      builtAt: parsed.builtAt,
    }
  } catch {
    return null
  }
}

export async function GET() {
  let buildId: string | null = null
  let metadata = await readBuildMetadata()

  try {
    buildId = (
      await readFile(path.join(process.cwd(), process.env.NEXT_DIST_DIR || '.next', 'BUILD_ID'), 'utf8')
    ).trim()
  } catch {
    // .next/BUILD_ID is absent when running in a non-built environment (e.g. CI
    // smoke tests against the source). Return null — not an error.
    buildId = null
  }
  // Final test 14/12: the local copies build without the postbuild step, so build-info.json stayed on an old build and the
  // browser never learned that there is a new one. The build that really runs wins.
  if (buildId && metadata && metadata.buildId !== buildId) metadata = null

  // S658 (pentest 9/12): strangers get only the opaque build id (the app-update check needs it); the commit, build time
  // and environment are for the Super Admin.
  const sa = (await auth().catch(() => null))?.user?.role === 'SUPER_ADMIN'
  return NextResponse.json(
    sa
      ? {
          buildId: metadata?.buildId ?? buildId,
          revision: metadata?.revision ?? null,
          deployedAt: metadata?.builtAt ?? null,
          observedAt: new Date().toISOString(),
          nodeEnv: process.env.NODE_ENV ?? 'unknown',
        }
      : { buildId: metadata?.buildId ?? buildId },
    {
      headers: {
        // Never cache — this must always return the live value.
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  )
}
