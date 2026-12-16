'use client'

/**
 * S997 (owner 15/12): next to «no instructor here is qualified for this level» — a button straight to the instructors'
 * qualifications, opened in a new tab so the waiting-list board stays where it was. Shown only to people who may edit
 * instructors (the page itself checks again).
 */
import Link from 'next/link'
import { GraduationCap } from 'lucide-react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L } from '@/lib/i18n/client'

export function QualifyLink() {
  const { can } = useMyPermissions()
  if (!can('teachers', 'update')) return null
  return (
    <Link href="/dashboard/teachers?qualify=1" target="_blank" data-testid="qualify-link"
      className="ms-1 inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-300 bg-white px-2 text-xs font-semibold text-amber-800 hover:bg-amber-50">
      <GraduationCap className="h-3.5 w-3.5" />{L('Open the instructors’ qualifications', 'افتح مؤهلات المدربين')}
    </Link>
  )
}
