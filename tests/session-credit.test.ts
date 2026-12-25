import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creditedInstructor, type CreditFacts } from '@/lib/attendance/session-credit'

const f = (x: Partial<CreditFacts>): CreditFacts => ({ written: null, saver: null, substitute: null, main: 'marwan', former: new Set(), ...x })

describe('S2576: whose session it is when attendance is saved', () => {
  it('the office saves the list: the group’s own instructor is written, never the first one of the system', () => {
    expect(creditedInstructor(f({}), 'secretary')).toBe('marwan')
  })
  it('a stranger’s name written by the old way is put right on the next save', () => {
    expect(creditedInstructor(f({ written: 'ahmed' }), 'secretary')).toBe('marwan')
    expect(creditedInstructor(f({ written: 'ahmed', saver: 'marwan' }), 'u')).toBe('marwan')
  })
  it('a correction never moves the session to someone else', () => {
    // the group went to Sara; she (or the office) corrects a day Marwan gave
    expect(creditedInstructor(f({ main: 'sara', written: 'marwan', former: new Set(['marwan']), saver: 'sara' }), 'u')).toBe('marwan')
    // a manager who is an instructor elsewhere saves for Marwan
    expect(creditedInstructor(f({ saver: 'manager-teacher' }), 'u')).toBe('marwan')
  })
  it('the confirmed substitute of that day gets it', () => {
    expect(creditedInstructor(f({ substitute: 'sub' }), 'secretary')).toBe('sub')
    expect(creditedInstructor(f({ substitute: 'sub', saver: 'sub' }), 'u')).toBe('sub')
  })
  it('a group with no instructor: the saver if he teaches, else an id no pay counts', () => {
    expect(creditedInstructor(f({ main: null, saver: 'x' }), 'u')).toBe('x')
    expect(creditedInstructor(f({ main: null }), 'u')).toBe('u')
  })
  it('no attendance is saved in the name of the first instructor again', () => {
    const files: string[] = []
    const walk = (d: string) => readdirSync(d).forEach((n) => { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.tsx?$/.test(n)) files.push(p) })
    walk('app/api'); walk('lib/attendance')
    expect(files.filter((p) => readFileSync(p, 'utf8').includes('resolveMarkedByTeacherId'))).toEqual([])
  })
})
