/**
 * S125 (owner 1/12): short links /s/<code> for forms, campaigns and pages — one place, counted. The QR shows the short link.
 */
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789' // no 0/o/1/l/i: easy to read and type

export function newCode(len = 6): string {
  const b = randomBytes(len)
  return Array.from(b, (x) => ALPHABET[x % ALPHABET.length]).join('')
}

/** A path inside the site only (never another site: no open redirect). */
export function safePath(p: string): string | null {
  return /^\/(?!\/)[A-Za-z0-9\-._~/?=&%]{0,490}$/.test(p) ? p : null
}

/** The short link of a target (made once, reused). */
export async function shortLinkFor(path: string, kind: 'FORM' | 'CAMPAIGN' | 'PAGE', refId: string | null, userId: string | null) {
  const p = safePath(path)
  if (!p) throw new Error('BAD_PATH')
  const old = await prisma.shortLink.findFirst({ where: { path: p, kind }, select: { code: true, clicks: true } })
  if (old) return old
  for (let i = 0; i < 5; i++) {
    const code = newCode()
    try {
      return await prisma.shortLink.create({ data: { code, path: p, kind, refId, createdById: userId }, select: { code: true, clicks: true } })
    } catch { /* clash: try another */ }
  }
  throw new Error('NO_CODE')
}

/** Open a short link: its path (counted), or null. */
export async function openShortLink(code: string): Promise<string | null> {
  if (!/^[a-z0-9]{4,20}$/.test(code)) return null
  const row = await prisma.shortLink.findUnique({ where: { code }, select: { id: true, path: true } })
  if (!row) return null
  prisma.shortLink.update({ where: { id: row.id }, data: { clicks: { increment: 1 } } }).catch(() => {})
  return safePath(row.path)
}
