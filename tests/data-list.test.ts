import { describe, expect, it } from 'vitest'
import { compactColumns, panelColumns } from '@/lib/ui/data-list'

const cols = [
  { key: 'name', compact: true }, { key: 'reg' }, { key: 'groups', compact: true }, { key: 'status', compact: true },
  { key: 'fee', compact: true }, { key: 'extra', compact: true }, { key: 'actions', hideInPanel: true },
]

describe('S322 DataList rules', () => {
  it('the tablet table shows the marked columns, at most 4, in order', () => {
    expect(compactColumns(cols).map((c) => c.key)).toEqual(['name', 'groups', 'status', 'fee'])
  })
  it('nothing marked → the first 3 that are not buttons', () => {
    expect(compactColumns([{ key: 'a' }, { key: 'btn', hideInPanel: true }, { key: 'b' }, { key: 'c' }, { key: 'd' }]).map((c) => c.key)).toEqual(['a', 'b', 'c'])
  })
  it('the side panel shows every column except the buttons', () => {
    expect(panelColumns(cols).map((c) => c.key)).not.toContain('actions')
    expect(panelColumns(cols)).toHaveLength(6)
  })
})
