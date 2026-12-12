/**
 * lib/excel/brand-logo.ts
 *
 * Centralised academy logo utility for all Excel exports.
 *
 * WHY centralised: Multiple Excel export modules (monitoring-report,
 * report-generator, fee-lists, etc.) all need the same logo embedding
 * logic. Duplicating fetch + base64 conversion in each file is a
 * maintenance hazard. This module provides a single source of truth
 * for the logo path and a cached fetch mechanism.
 *
 * LOGO SOURCE: /brand/bglogo.png — the official academy crest.
 * Place the logo file at public/brand/bglogo.png to make it servable
 * by Next.js static file serving.
 */

import ExcelJS from 'exceljs'

// WHY this specific path: The official academy logo (crest with shield,
// laurels, "Recognize Yourself" motto) lives at designs/bglogo.png in
// the repo and must be copied to public/brand/bglogo.png for browser fetch.
const LOGO_PATH = '/brand/bglogo.png'

// WHY fallback: If bglogo.png is missing, try the previous primary logo
const LOGO_FALLBACK_PATH = '/brand/logo-primary-web.png'

/**
 * S49 (12/12): the logo bytes. In the browser a relative fetch works; on the SERVER (every Excel made by an API route)
 * a relative fetch always failed, so server Excel files had no logo. There: read public/ from the disk (local / VPS),
 * else fetch the site's full address (Vercel serves public/ from its CDN). Node's fs is reached through
 * process.getBuiltinModule so no browser / edge bundle ever pulls it in.
 */
async function logoBytes(path: string): Promise<Uint8Array | null> {
  if (typeof window !== 'undefined') {
    const r = await fetch(path)
    return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
  }
  const proc = (globalThis as { process?: { cwd?: () => string; env?: Record<string, string | undefined>; getBuiltinModule?: (m: string) => unknown } }).process
  try {
    const fs = proc?.getBuiltinModule?.('fs') as { readFileSync: (p: string) => Uint8Array } | undefined
    if (fs && proc?.cwd) return new Uint8Array(fs.readFileSync(`${proc.cwd()}/public${path}`))
  } catch { /* not on this disk — try the site address */ }
  const base = proc?.env?.NEXTAUTH_URL || proc?.env?.NEXT_PUBLIC_APP_URL || (proc?.env?.VERCEL_URL ? `https://${proc.env.VERCEL_URL}` : '')
  if (!base) return null
  const r = await fetch(new URL(path, base))
  return r.ok ? new Uint8Array(await r.arrayBuffer()) : null
}

/**
 * Fetches the academy logo and adds it to an ExcelJS workbook.
 *
 * @returns The image ID for use with worksheet.addImage(), or null
 *          if the logo could not be loaded (graceful degradation).
 */
export async function addBrandLogo(workbook: ExcelJS.Workbook): Promise<number | null> {
  // Try primary logo first, then fallback
  for (const path of [LOGO_PATH, LOGO_FALLBACK_PATH]) {
    try {
      const bytes = await logoBytes(path)
      if (!bytes) continue

      // WHY manual base64: ExcelJS accepts base64 strings for images.
      // Buffer.from().toString('base64') is not available in browser
      // environments without a polyfill. This approach works universally.
      let binary = ''
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
      }
      const base64 = btoa(binary)

      const imageId = workbook.addImage({
        base64,
        extension: 'png',
      })

      return imageId
    } catch {
      // Continue to fallback path
      continue
    }
  }

  console.warn('[BRAND_LOGO] Logo fetch failed for all paths — proceeding without logo')
  return null
}

/**
 * Standard logo placement dimensions for Excel report headers.
 *
 * WHY these dimensions: The bglogo.png is a square crest (shield + laurels).
 * 75×75 pixels at column 0 provides a clean header without overlapping
 * the title text that starts at column 2-3.
 */
export const LOGO_PLACEMENT = {
  /** Default square placement for crest-style logos */
  crest: { width: 75, height: 75 },
  /** Wider placement for horizontal/letterhead-style logos */
  letterhead: { width: 180, height: 60 },
} as const
