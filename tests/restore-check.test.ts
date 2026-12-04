import { describe, expect, it } from 'vitest'
import { restoreCheckState } from '@/lib/backup/restore-check'

const now = new Date('2026-12-04T10:00:00Z')
const good = { checkedAt: '2026-12-01T10:00:00Z', file: 'local-2026-12-01.sql.gz', ok: true, tables: 136, rows: 50000, withManifest: true, broken: [] }

describe('S335 weekly restore test', () => {
  it('not set on the hosted site = nothing to show', () => expect(restoreCheckState(null, now, false).state).toBe('NOT_SET'))
  it('no file yet = NONE', () => expect(restoreCheckState(null, now).state).toBe('NONE'))
  it('a fresh passing check = OK (BOM tolerated)', () => {
    const c = restoreCheckState('﻿' + JSON.stringify(good), now)
    expect(c.state).toBe('OK'); expect(c.ageDays).toBe(3); expect(c.tables).toBe(136)
  })
  it('older than 8 days = OLD', () => expect(restoreCheckState(JSON.stringify({ ...good, checkedAt: '2026-11-25T09:00:00Z' }), now).state).toBe('OLD'))
  it('broken tables, an error, no tables or bad JSON = FAILED', () => {
    expect(restoreCheckState(JSON.stringify({ ...good, ok: false, broken: ['x (restored=1 manifest=2 live=)'] }), now).state).toBe('FAILED')
    expect(restoreCheckState(JSON.stringify({ ...good, error: 'Restore FAILED' }), now).state).toBe('FAILED')
    expect(restoreCheckState(JSON.stringify({ ...good, tables: 0 }), now).state).toBe('FAILED')
    expect(restoreCheckState('{oops', now).state).toBe('FAILED')
  })
})
