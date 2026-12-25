import { L } from '@/lib/i18n/client'

/** Why a button is grey: the list of what is still missing (S2534). Nothing missing = nothing shown. */
export function StillNeeded({ items }: { items: (string | false | null | undefined)[] }) {
  const missing = items.filter(Boolean) as string[]
  if (!missing.length) return null
  return <p className="text-xs text-amber-700" role="status">{L('Still needed: ', 'لسه ناقص: ')}{missing.join(L(', ', '، '))}</p>
}
