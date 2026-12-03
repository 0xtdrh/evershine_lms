/**
 * SECURITY read check (owner 4/12, «look for more mistakes»): every API route that SHOWS data is called with NO sign-in,
 * with made-up ids and no query. A stranger must never get a 2xx with data on a route that is not public on purpose, and
 * nothing may crash (5xx). Prints each suspicious answer; public routes are listed in PUBLIC_OK.
 *
 *   npx tsx scripts/security/read-probe.ts http://127.0.0.1:5099
 * Local copies only.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const BASE = process.argv[2] ?? 'http://127.0.0.1:5099'
if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(BASE)) { console.error('Refusing: local copies only.'); process.exit(1) }

// open on purpose: the public site, the verification pages, the live class (token checked), share links, webhooks, health
const PUBLIC_OK = /^\/api\/(public|auth|card-check|health|webhooks|live\/(code|poll|screen|content|media)|verify|certificates\/verify|t\/|q\/|s\/|admission-rules|site|courses|policies|forms\/public|h5p\/\[blockId\]\/file|cron|security\/csp-report|og|sitemap|robots|admissions\/public-options|logo|version|student\/rules-agreement)/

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
  return out
}
const fill = (path: string) => path.replace(/\[\.\.\.[^\]]+\]/g, 'x/y').replace(/\[[^\]]+\]/g, 'zzprobe000000000000000000')

async function main() {
  const bad: string[] = []
  let calls = 0
  for (const r of routes()) {
    calls++
    const res = await fetch(BASE + fill(r), { redirect: 'manual' }).catch((e) => ({ status: 0, text: async () => String(e) }) as never)
    const s = res.status
    const body = (await res.text()).slice(0, 140).replace(/\s+/g, ' ')
    const open = s >= 200 && s < 300
    if (s >= 500 || s === 0) bad.push(`CRASH ${s} ${r}  ${body}`)
    else if (open && !PUBLIC_OK.test(r)) bad.push(`OPEN  ${s} ${r}  ${body}`)
  }
  for (const b of bad) console.log(b)
  console.log(`\n${calls} routes read without sign-in; ${bad.length} to look at`)
}

main().catch((e) => { console.error(e); process.exit(1) })
