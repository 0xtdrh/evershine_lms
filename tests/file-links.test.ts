import { describe, expect, it } from 'vitest'
import { isFileLink } from '@/lib/data-exchange/client'

describe('export links are downloaded in place, never opened as raw text (final test 14/12)', () => {
  it('Excel, CSV and export addresses', () => {
    for (const u of ['/api/team-rankings?format=xlsx', '/api/business-growth?months=6&format=xlsx', '/api/forms/x/responses?format=xlsx&lang=ar', '/api/agreements/x?format=csv', '/api/partners/export?kind=balances', '/api/curriculum/editions/x/export']) expect(isFileLink(u), u).toBe(true)
  })
  it('a picture, a paper or a page is still opened', () => {
    for (const u of ['/api/staff/x/documents/y', '/api/partners/x/money/proof/y', '/api/register/welcome/x', '/api/exports-list', '/dashboard/x?format=xlsx']) expect(isFileLink(u), u).toBe(false)
  })
})
