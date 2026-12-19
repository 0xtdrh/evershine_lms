// Starts the e2e app and writes the REAL Windows exit code when it ends (bash turns every unknown one into 127).
// 0xC0000005 = bad memory access, 0xC0000409 = the program aborted itself, 1 / -1 = another program stopped it.
const { spawn } = require('node:child_process')
const { appendFileSync } = require('node:fs')
const started = Date.now()
const p = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-p', process.argv[2]], { stdio: 'inherit' })
p.on('exit', (code, signal) => {
  appendFileSync('D:/tn-e2e-app-ended.txt', `== APP EXIT pid ${p.pid} code ${code} (0x${((code ?? 0) >>> 0).toString(16)}) signal ${signal} after ${Math.round((Date.now() - started) / 60000)} min ${new Date().toISOString()} ==\n`)
  process.exit(code ?? 1)
})
