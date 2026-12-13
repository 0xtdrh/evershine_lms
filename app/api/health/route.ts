import { access, readFile } from 'fs/promises'
import path from 'path'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

/** The folder of the running build (the same switch next.config.ts reads). */
const DIST = process.env.NEXT_DIST_DIR || '.next'

type Check = {
  ok: boolean
  detail?: string
}

async function readBuildId(): Promise<Check & { buildId?: string }> {
  try {
    const buildId = (await readFile(path.join(process.cwd(), DIST, 'BUILD_ID'), 'utf8')).trim()
    return { ok: Boolean(buildId), buildId: buildId || undefined }
  } catch {
    return { ok: false, detail: '.next/BUILD_ID is missing' }
  }
}

async function checkStaticAssets(): Promise<Check> {
  try {
    await access(path.join(process.cwd(), DIST, 'static'))
    return { ok: true }
  } catch {
    return { ok: false, detail: '.next/static is missing' }
  }
}

async function checkDatabase(): Promise<Check> {
  try {
    await prisma.$queryRaw`SELECT 1`
    return { ok: true }
  } catch (error) {
    // S336: public page — never show the database address or driver text outside development
    return {
      ok: false,
      detail: process.env.NODE_ENV === 'development' && error instanceof Error ? error.message : 'Database not reachable',
    }
  }
}

export async function GET() {
  const [build, staticAssets, database] = await Promise.all([
    readBuildId(),
    checkStaticAssets(),
    checkDatabase(),
  ])

  const checks = { build, staticAssets, database }
  const ok = Object.values(checks).every((check) => check.ok)

  return NextResponse.json(
    {
      success: ok,
      data: {
        status: ok ? 'ok' : 'degraded',
        app: 'technova',
        runtime: 'nodejs',
        nodeEnv: process.env.NODE_ENV ?? 'unknown',
        checks,
      },
      meta: { timestamp: new Date().toISOString() },
    },
    {
      status: ok ? 200 : 503,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
      },
    }
  )
}
