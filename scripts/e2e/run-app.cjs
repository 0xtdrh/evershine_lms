/**
 * Starts the e2e app and keeps it running (19/12). The app ended by itself four times mid-run with no message: the real Windows
 * code was 0xC0000409 = the program aborted itself inside native code. So, when that happens:
 * - the real code and the requests that were open at that moment are written to D:/tn-e2e-app-ended.txt (to find the cause),
 * - the app starts again at once and the run goes on; D:/tn-e2e-app-down exists meanwhile and the script's curl waits for it.
 * The check that was open when it ended still fails, and the run's last line says how many times the app ended: never hidden.
 */
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const port = process.argv[2], LOG = 'D:/tn-e2e-app-ended.txt', DOWN = 'D:/tn-e2e-app-down', OPEN = 'D:/tn-e2e-open-requests.txt'
const FINISHING = process.env.E2E_FINISHING || 'D:/tn-e2e-finishing', CRASHES = 'D:/tn-e2e-app-crashes.txt'
let crashes = 0
fs.writeFileSync(CRASHES, '0'); fs.rmSync(DOWN, { force: true })

function answers(cb) {
  http.get({ port, path: '/login', timeout: 20000 }, (r) => { r.resume(); cb(true) }).on('error', () => cb(false))
}
function start() {
  const began = Date.now()
  fs.writeFileSync(OPEN, '')
  const p = spawn(process.execPath, ['--require', require.resolve('./log-requests.cjs'), require.resolve('next/dist/bin/next'), 'start', '-p', port], { stdio: 'inherit', env: { ...process.env, E2E_OPEN_REQUESTS: OPEN } })
  const up = () => answers((ok) => (ok ? fs.rmSync(DOWN, { force: true }) : setTimeout(up, 300)))
  if (crashes) setTimeout(up, 500)
  p.on('exit', (code, signal) => {
    const open = new Map()
    for (const l of fs.readFileSync(OPEN, 'utf8').split('\n')) { const [k, id, what] = l.split('\t'); if (k === '+') open.set(id, what); else if (k === '-') open.delete(id) }
    const last = fs.readFileSync(OPEN, 'utf8').split('\n').filter((l) => l.startsWith('+')).slice(-6).map((l) => l.split('\t')[2])
    fs.appendFileSync(LOG, `== APP EXIT code ${code} (0x${((code ?? 0) >>> 0).toString(16)}) signal ${signal} after ${Math.round((Date.now() - began) / 60000)} min ${new Date().toISOString()}\n   open: ${[...open.values()].join(' | ') || '-'}\n   last: ${last.join(' | ')}\n`)
    // stopped on purpose (the end of the run) or it cannot even start: do not start again
    if (fs.existsSync(FINISHING) || (code >>> 0) !== 0xc0000409 || crashes >= 10) process.exit(code ?? 1)
    crashes++
    fs.writeFileSync(CRASHES, String(crashes)); fs.writeFileSync(DOWN, '')
    start()
  })
}
start()
