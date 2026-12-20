// e2e only: a line when a request begins and one when it ends, so the requests open at a crash are known (see run-app.cjs).
const fs = require('node:fs')
const http = require('node:http')
if (process.env.E2E_OPEN_REQUESTS) {
  const fd = fs.openSync(process.env.E2E_OPEN_REQUESTS, 'a')
  const emit = http.Server.prototype.emit
  let n = 0
  http.Server.prototype.emit = function (name, req, res) {
    if (name === 'request') {
      const id = ++n
      fs.writeSync(fd, `+\t${id}\t${req.method} ${String(req.url).split('?')[0]}\n`) // no query: it may hold a token
      res.once('close', () => fs.writeSync(fd, `-\t${id}\n`))
    }
    return emit.apply(this, arguments)
  }
}
