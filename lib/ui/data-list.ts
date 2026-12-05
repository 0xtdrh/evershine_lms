/** S322 — pure rules of the DataList (components/ui/data-list.tsx): which columns the tablet table and the side panel show. */

export interface DataColumnBase {
  key: string
  /** shown in the short tablet table */
  compact?: boolean
  /** left out of the side panel (e.g. the buttons column — the panel has its own buttons) */
  hideInPanel?: boolean
  align?: 'start' | 'end'
}

/** The tablet table: the columns marked compact (at most 4), else the first 3 that are not buttons. */
export function compactColumns<C extends DataColumnBase>(cols: C[]): C[] {
  const marked = cols.filter((c) => c.compact)
  return (marked.length ? marked : cols.filter((c) => !c.hideInPanel)).slice(0, marked.length ? 4 : 3)
}

/** The side panel: every column except the ones hidden there. */
export function panelColumns<C extends DataColumnBase>(cols: C[]): C[] {
  return cols.filter((c) => !c.hideInPanel)
}
