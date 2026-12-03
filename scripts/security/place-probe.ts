/**
 * SECURITY place check (owner 4/12): a branch manager of ONE branch opens every student / group / invoice API with the id of a
 * student / group / invoice of ANOTHER branch. Every answer must refuse (403 / 404). Read-only (GET).
 *
 *   DATABASE_URL=mysql://root@127.0.0.1:3499/e2e AUTH_SECRET=<the copy's secret> npx tsx scripts/security/place-probe.ts http://127.0.0.1:5099
 * Local copies only.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { encode } from 'next-auth/jwt'

const BASE = process.argv[2] ?? 'http://127.0.0.1:5099'
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) { console.error('Refusing: local copies only.'); process.exit(1) }
const p = new PrismaClient()

// GET routes whose FIRST dynamic part is a student / group / invoice id
const KINDS: [RegExp, 'student' | 'group' | 'invoice'][] = [
  [/^\/api\/students\/\[[^\]]+\]/, 'student'], [/^\/api\/passport\/\[studentId\]/, 'student'], [/^\/api\/profile\/\[studentId\]/, 'student'],
  [/^\/api\/groups\/\[[^\]]+\]/, 'group'], [/^\/api\/fees\/\[[^\]]+\]/, 'invoice'],
]
function routes() {
  const out: { path: string; kind: 'student' | 'group' | 'invoice' }[] = []
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const f = join(d, n)
      if (statSync(f).isDirectory()) walk(f)
      else if (n === 'route.ts' && /export\s+(async\s+function|const)\s+GET\b/.test(readFileSync(f, 'utf8'))) {
        const path = '/' + f.replace(/\\/g, '/').replace(/^app\//, '').replace(/\/route\.ts$/, '')
        const k = KINDS.find(([re]) => re.test(path))
        if (k) out.push({ path, kind: k[1] })
      }
    }
  }
  walk('app/api')
  return out
}

async function main() {
  const bm = await p.user.findFirstOrThrow({ where: { role: 'BRANCH_MANAGER', isActive: true, allLocations: false, branchManager: { campusId: { not: undefined } } }, select: { id: true, email: true, role: true, branchManager: { select: { campusId: true } } } })
  const mine = bm.branchManager!.campusId
  const extra = (await p.userPlaceAccess.findMany({ where: { userId: bm.id }, select: { campusId: true } })).map((x) => x.campusId)
  const notMine = { notIn: [mine, ...extra] }
  const student = await p.student.findFirstOrThrow({ where: { campusId: notMine }, select: { id: true } })
  const group = await p.classSection.findFirstOrThrow({ where: { campusId: notMine }, select: { id: true } })
  const invoice = await p.feeInvoice.findFirstOrThrow({ where: { classSection: { campusId: notMine } }, select: { id: true } })
  const ids = { student: student.id, group: group.id, invoice: invoice.id }
  const t = await encode({ token: { sub: bm.id, id: bm.id, email: bm.email, role: bm.role, campusId: mine, loginAt: Date.now(), twoFactorSetup: false }, secret: process.env.AUTH_SECRET!, salt: 'authjs.session-token', maxAge: 3600 })
  const cookie = `authjs.session-token=${t}`
  const bad: string[] = []
  let calls = 0
  for (const r of routes()) {
    const url = BASE + r.path.replace(/\[[^\]]+\]/, ids[r.kind]).replace(/\[[^\]]+\]/g, 'zzprobe000000000000000000')
    calls++
    const res = await fetch(url, { headers: { cookie }, redirect: 'manual' }).catch((e) => ({ status: 0, text: async () => String(e) }) as never)
    const body = (await res.text()).slice(0, 140).replace(/\s+/g, ' ')
    if ((res.status >= 200 && res.status < 300) || res.status >= 500 || res.status === 0) bad.push(`${res.status} ${r.path}  ${body}`)
  }
  for (const b of bad) console.log('BAD  ' + b)
  console.log(`\n${calls} routes opened by a branch manager with another branch's ids; ${bad.length} did not refuse`)
  await p.$disconnect()
}

main().catch(async (e) => { console.error(e); await p.$disconnect(); process.exit(1) })
