'use client'

/**
 * Schools pack B piece 2 (owner 16/12): «Is this your child?» — a child from a school's class list carrying this family's
 * mobile (a brother already with us). One tap adds it (asks the birth date / boy-girl when the list did not give them).
 * An account newer than the list waits for the school / TechNova to confirm. Hides itself when there is nothing.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { School } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface Kid { id: string; firstName: string; className: string; place: string; needs: { birth: boolean; gender: boolean } }

export function SchoolChildrenCard() {
  useI18n()
  const qc = useQueryClient()
  const { data = [] } = useQuery<Kid[]>({ queryKey: ['school-children'], queryFn: () => fetchApi('/api/guardian-portal/school-children'), staleTime: 300_000 })
  const [open, setOpen] = useState<string | null>(null)
  const [birth, setBirth] = useState('')
  const [gender, setGender] = useState<'' | 'MALE' | 'FEMALE'>('')
  const [busy, setBusy] = useState(false)
  if (!data.length) return null

  const add = async (k: Kid) => {
    setBusy(true)
    try {
      const r = await fetchApi<{ held: boolean; child: string }>('/api/guardian-portal/school-children', { method: 'POST', body: JSON.stringify({ inviteId: k.id, birthDate: birth || null, gender: gender || null }) })
      notify.success(r.held ? L(`We will confirm ${r.child} with the school and tell you`, `هنأكد ${r.child} مع المدرسة ونبلّغك`) : L(`${r.child} is in your family now`, `${r.child} بقى في عيلتك`))
      setOpen(null); setBirth(''); setGender('')
      qc.invalidateQueries({ queryKey: ['school-children'] })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-blue-200 bg-white p-3">
      {data.map((k) => (
        <div key={k.id} className="space-y-2">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900"><School className="h-5 w-5 text-blue-600" aria-hidden />
            {L(`Is ${k.firstName} (${k.className}, ${k.place}) your child?`, `${k.firstName} (${k.className}، ${k.place}) ابنك؟`)}</p>
          {open === k.id ? (
            <div className="space-y-2">
              {k.needs.birth && <label className="block text-xs text-slate-600">{L('Birth date', 'تاريخ الميلاد')}<Input type="date" value={birth} onChange={(e) => setBirth(e.target.value)} /></label>}
              {k.needs.gender && <div className="flex gap-2">{(['MALE', 'FEMALE'] as const).map((g) => <Button key={g} size="sm" type="button" variant={gender === g ? 'default' : 'outline'} className="flex-1" onClick={() => setGender(g)}>{g === 'MALE' ? L('Boy', 'ولد') : L('Girl', 'بنت')}</Button>)}</div>}
              <Button size="sm" className="w-full" disabled={busy || (k.needs.birth && !birth) || (k.needs.gender && !gender)} onClick={() => add(k)}>{L('Yes, add to my family', 'أيوه، ضيفه لعيلتي')}</Button>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button size="sm" className="flex-1" onClick={() => (k.needs.birth || k.needs.gender ? setOpen(k.id) : add(k))} disabled={busy}>{L('Yes, my child', 'أيوه ابني')}</Button>
              <Button size="sm" variant="outline" className="flex-1" onClick={() => qc.setQueryData<Kid[]>(['school-children'], (d) => (d ?? []).filter((x) => x.id !== k.id))}>{L('No', 'لأ')}</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
