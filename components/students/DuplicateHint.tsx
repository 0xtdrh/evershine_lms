'use client'

/**
 * S338 (owner 4/12): «this child may already be registered» WHILE the staff type (quick register at the branch desk,
 * family accounts) — the same rules as the admission form (POST /api/students/duplicates, any branch, also withdrawn).
 * Only a warning: saving is never blocked here. Renders nothing until there is a match.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

interface Match { id: string; name: string; registrationNumber: string; campus: string | null; status: string; level: string }

export function DuplicateHint({ firstName, lastName, dateOfBirth, phones }: { firstName: string; lastName: string; dateOfBirth?: string | null; phones: string[] }) {
  const [found, setFound] = useState<Match[]>([])
  const key = JSON.stringify([firstName.trim(), lastName.trim(), dateOfBirth ?? '', phones.filter(Boolean)])
  useEffect(() => {
    if (firstName.trim().length < 2) { setFound([]); return }
    let stop = false
    const t = setTimeout(() => {
      fetchApi<Match[]>('/api/students/duplicates', {
        method: 'POST',
        body: JSON.stringify({ firstName: firstName.trim(), lastName: lastName.trim(), dateOfBirth: dateOfBirth || null, phones: phones.filter(Boolean).slice(0, 6) }),
      }).then((r) => { if (!stop) setFound(r) }).catch(() => { if (!stop) setFound([]) })
    }, 600)
    return () => { stop = true; clearTimeout(t) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  if (!found.length) return null
  return (
    <div data-testid="duplicate-hint" className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
      <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" />{L('This child may already be registered — check before saving:', 'الطفل ده ممكن يكون متسجل قبل كده — اتأكد قبل الحفظ:')}</p>
      <ul className="mt-1 space-y-0.5">
        {found.map((m) => (
          <li key={m.id}>
            <Link href={`/dashboard/students/${m.id}`} target="_blank" className="font-medium underline">{m.name}</Link>
            <span dir="ltr" className="ms-1">{m.registrationNumber}</span>
            {m.campus ? ` · ${m.campus}` : ''}
            {m.status !== 'ACTIVE' ? ` · ${L('not active', 'مش نشط')}` : ''}
          </li>
        ))}
      </ul>
    </div>
  )
}
