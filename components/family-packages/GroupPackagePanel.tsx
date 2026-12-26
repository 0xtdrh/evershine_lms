'use client'

/** S2739 (group page): this group is only for one package, or for all of them. Shown only where packages are offered. */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { PackageRow } from '@/lib/family-packages/engine'
import { packageName } from './PackagePick'

export function GroupPackagePanel({ groupId, value }: { groupId: string; value: string | null }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['family-packages'], queryFn: () => fetchApi<{ packages: PackageRow[] }>('/api/family-packages'), enabled: can('family_packages', 'read'), retry: false })
  const list = (data?.packages ?? []).filter((p) => p.status === 'PUBLISHED' || p.id === value)
  if (!list.length) return null
  const save = async (id: string) => {
    try { await fetchApi('/api/family-packages/group', { method: 'PUT', body: JSON.stringify({ groupId, packageId: id || null }) }); notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['group-detail'] }); void qc.invalidateQueries({ queryKey: ['groups'] }) } catch (e) { notify.error((e as Error).message) }
  }
  return (
    <label className="block space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
      <b className="text-slate-900">{L('Package of this group', 'باقة الجروب')}</b>
      <select className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm disabled:opacity-60" disabled={!can('family_packages', 'update')} defaultValue={value ?? ''} onChange={(e) => save(e.target.value)}>
        <option value="">{L('Every offered package', 'كل الباقات المتاحة')}</option>
        {list.map((p) => <option key={p.id} value={p.id}>{L(`Only ${p.name}`, `${packageName(p)} بس`)}</option>)}
      </select>
    </label>
  )
}
