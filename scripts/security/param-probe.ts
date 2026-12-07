/**
 * BAD ADDRESS VALUES (night hunt 7/12): every API route that shows data is called by the Super Admin (so permissions never
 * stop it) with nonsense in the address — a page of -3, a limit of «abc», a date of «2026-99-99», a month of «xx», a status
 * that does not exist. A route may refuse (4xx) or ignore them (2xx), but it must never crash (5xx): a crash there means a
 * bad link or an old bookmark shows an error page instead of the list.
 *
 *   DATABASE_URL=… AUTH_SECRET=… npx tsx scripts/security/param-probe.ts http://127.0.0.1:5099
 * Local copies only.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PrismaClient } from '@prisma/client'
import { encode } from 'next-auth/jwt'

const BASE = process.argv[2] ?? 'http://127.0.0.1:5099'
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) { console.error('Refusing: local copies only.'); process.exit(1) }

// jobs, webhooks, downloads of whole backups and the live stream are not lists — left out
const SKIP = /^\/api\/(cron|webhooks|admin\/backups|auth|live\/(screen|poll|media)|h5p\/\[blockId\]\/file|videos\/(m|k)|security\/csp-report)/
const BAD = 'page=-3&limit=abc&take=abc&skip=-5&from=notadate&to=2026-99-99&month=xx&date=bad&ym=2026-13&year=abcd&status=NOPE&months=-1&days=abc&q=%27%22%3B&format=nope&campusId=zz&groupId=zz&kind=zz&type=zz&role=zz&scope=zz&deliveryMode=zz&placement=zz&sort=zz&order=zz&mode=zz&audience=zz&period=zz&week=zz&studentId=zz&teacherId=zz&levelId=zz&trackId=zz'

function routes() {
  const out: string[] = []
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const f = join(d, n)
      if (statSync(f).isDirectory()) walk(f)
      else if (n === 'route.ts' && /export\s+(async\s+function|const)\s+GET\b|export\s*\{[^}]*\bGET\b/.test(readFileSync(f, 'utf8'))) out.push('/' + f.replace(/\\/g, '/').replace(/^app\//, '').replace(/\/route\.ts$/, ''))
    }
  }
  walk('app/api')
  return out.filter((r) => !SKIP.test(r))
}
const fill = (path: string) => path.replace(/\[\.\.\.[^\]]+\]/g, 'x/y').replace(/\[[^\]]+\]/g, 'zzprobe000000000000000000')

async function main() {
  const p = new PrismaClient()
  const sa = await p.user.findFirstOrThrow({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true, email: true, role: true } })
  await p.$disconnect()
  const t = await encode({ token: { sub: sa.id, id: sa.id, email: sa.email, role: sa.role, campusId: null, loginAt: Date.now(), twoFactorSetup: false }, secret: process.env.AUTH_SECRET!, salt: 'authjs.session-token', maxAge: 3600 })
  const cookie = `authjs.session-token=${t}`
  const bad: string[] = []
  const list = routes()
  for (const r of list) {
    const url = `${BASE}${fill(r)}?${BAD}`
    const res = await fetch(url, { headers: { cookie }, redirect: 'manual', signal: AbortSignal.timeout(30_000) }).catch((e) => ({ status: 0, text: async () => String(e) }) as never)
    if (res.status >= 500 || res.status === 0) bad.push(`${res.status} ${r}  ${(await res.text()).slice(0, 120).replace(/\s+/g, ' ')}`)
  }
  for (const b of bad) console.log('CRASH ' + b)
  console.log(`\n${list.length} pages called with nonsense in the address; ${bad.length} crashed`)
}

main().catch((e) => { console.error(e); process.exit(1) })
