'use client'

/** Beside the child's name on the attendance screen: his package, «the kit goes home», «first choice for the team». */
import { L } from '@/lib/i18n/client'

export interface Mark { name: string; nameAr: string | null; kitHome: boolean; team: boolean }
export function PackageMark({ v }: { v?: Mark | null }) {
  if (!v) return null
  return <p className="mt-1 text-xs text-slate-600">{L(v.name, v.nameAr || v.name)}{v.kitHome ? ` · ${L('the kit goes home', 'الكيت بيروّح معاه')}` : ''}{v.team ? ` · ${L('first for the team', 'أولوية في الفريق')}` : ''}</p>
}
