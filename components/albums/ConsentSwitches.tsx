'use client'

/** S2402: the two answers about a child's photos. «Our page» opens only after the first yes; no answer = no. */
import { L } from '@/lib/i18n/client'

export interface ConsentValue { album: boolean; marketing: boolean }

export function ConsentSwitches({ value, busy, locked, onChange }: { value: ConsentValue; busy?: boolean; /** a parent said no to these: they cannot be switched on here */ locked?: ConsentValue; onChange: (v: ConsentValue) => void }) {
  const line = (key: keyof ConsentValue, title: string, hint: string, off = false) => (
    <label className={`flex min-h-12 items-start justify-between gap-3 py-2 ${off ? 'opacity-50' : ''}`}>
      <span><span className="block text-sm font-medium text-slate-900">{title}</span><span className="block text-xs text-slate-500">{hint}</span></span>
      <input type="checkbox" role="switch" className="mt-0.5 h-6 w-6 shrink-0" checked={value[key]} disabled={busy || off || (!!locked?.[key] && !value[key])} onChange={(e) => onChange(key === 'album' ? { album: e.target.checked, marketing: e.target.checked && value.marketing } : { ...value, marketing: e.target.checked })} />
    </label>
  )
  return (
    <div className="divide-y divide-slate-100" data-testid="photo-consent">
      {line('album', L('Photos in the session album', 'صور في ألبوم الحصة'), L('Seen by this family, the families of the children in the same photo, and the place of the session.', 'بيشوفها الأهل، وأهالي الأطفال اللي في نفس الصورة، والمكان اللي فيه الحصة.'))}
      {line('marketing', L('Also on the TechNova page', 'وكمان على صفحة TechNova'), L('The website and social media.', 'الموقع والسوشيال ميديا.'), !value.album)}
    </div>
  )
}
