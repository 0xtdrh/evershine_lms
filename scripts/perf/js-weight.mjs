// Batch 4 (S333, owner 5/12): how much JavaScript a screen downloads (gzip), from the last production build (.next).
// node scripts/perf/js-weight.mjs  → one line per screen + total of the shared dashboard part.
import fs from 'node:fs'
import zlib from 'node:zlib'
import path from 'node:path'

const ROOT = '.next'
const SCREENS = ['dashboard', 'dashboard/students', 'dashboard/fees', 'dashboard/groups', 'dashboard/attendance/sections', 'dashboard/teacher', 'dashboard/parent-home']
const gz = new Map()
const size = (f) => {
  if (!gz.has(f)) {
    const p = path.join(ROOT, f.replace(/^\/?_next\//, ''))
    gz.set(f, fs.existsSync(p) ? zlib.gzipSync(fs.readFileSync(p)).length : 0)
  }
  return gz.get(f)
}
function filesOf(route) {
  const m = path.join(ROOT, 'server/app', route, 'page_client-reference-manifest.js')
  if (!fs.existsSync(m)) return null
  const src = fs.readFileSync(m, 'utf8')
  const g = {}
  new Function('globalThis', src)(g)
  const man = Object.values(g.__RSC_MANIFEST ?? {})[0]
  const files = new Set()
  // every client module the page tree uses lists its chunks as [id, file, id, file, …]
  for (const mod of Object.values(man.clientModules ?? {})) for (const c of mod.chunks ?? []) if (typeof c === 'string' && c.includes('/')) files.add(c)
  for (const list of Object.values(man.entryJSFiles ?? {})) for (const f of list) files.add(f)
  // + React / Next themselves (every page loads them)
  const bm = JSON.parse(fs.readFileSync(path.join(ROOT, 'build-manifest.json'), 'utf8'))
  for (const f of [...(bm.rootMainFiles ?? []), ...(bm.polyfillFiles ?? [])]) files.add(f)
  return [...files].filter((f) => f.endsWith('.js'))
}
const kb = (n) => `${(n / 1024).toFixed(0)} KB`
let shared = null
for (const r of SCREENS) {
  const files = filesOf(r)
  if (!files) { console.log(`${r}: not built`); continue }
  shared = shared ? shared.filter((f) => files.includes(f)) : files
  console.log(`/${r}: ${kb(files.reduce((n, f) => n + size(f), 0))} (${files.length} files)`)
}
if (shared) console.log(`shared by all: ${kb(shared.reduce((n, f) => n + size(f), 0))}`)
