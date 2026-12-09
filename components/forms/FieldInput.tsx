'use client'

/**
 * 6-1 forms: one question on the public page (and the builder preview). Big, thumb-friendly inputs; the kids theme has
 * bigger buttons and pictures. Values follow lib/forms/rules.ts (checkField).
 */
import { useQuery } from '@tanstack/react-query'
import { Check, Plus, Star, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { isSafeFormLink, type ChildAnswer, type ContactAnswer, type FormField } from '@/lib/forms/rules'

export type Prefill = { contact: ContactAnswer; children: ChildAnswer[] } | null

const label = (en?: string | null, ar?: string | null) => L(en || ar || '', ar || en || '')
const box = 'h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100'

export function FieldInput({ f, value, onChange, error, kids, slug, prefill }: {
  f: FormField; value: unknown; onChange: (v: unknown) => void; error?: string; kids: boolean; slug: string; prefill: Prefill
}) {
  const title = label(f.labelEn, f.labelAr)
  const help = label(f.helpEn, f.helpAr)
  if (f.type === 'TEXT_BLOCK') {
    return (
      <div className="space-y-1">
        {title && <p className="text-lg font-bold text-slate-900">{title}</p>}
        {help && <p className="whitespace-pre-line text-sm text-slate-600">{help}</p>}
      </div>
    )
  }
  return (
    <div className="space-y-2" data-field={f.id}>
      <label className="block">
        <span className={`block font-semibold text-slate-900 ${kids ? 'text-lg' : 'text-base'}`}>{title}{f.required && <span className="text-rose-500"> *</span>}</span>
        {help && <span className="mt-0.5 block text-sm text-slate-500">{help}</span>}
      </label>
      <Input f={f} value={value} onChange={onChange} kids={kids} slug={slug} prefill={prefill} />
      {error && <p className="text-sm font-medium text-rose-600" role="alert">{error.split(' · ')[L('0', '1') === '0' ? 0 : 1] ?? error}</p>}
    </div>
  )
}

function Input({ f, value, onChange, kids, slug, prefill }: { f: FormField; value: unknown; onChange: (v: unknown) => void; kids: boolean; slug: string; prefill: Prefill }) {
  switch (f.type) {
    case 'SHORT_TEXT': return <input dir="auto" className={box} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} maxLength={300} />
    case 'LONG_TEXT': return <textarea dir="auto" className={`${box} h-28 py-2`} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} maxLength={5000} />
    case 'PHONE': return <input type="tel" inputMode="tel" dir="ltr" autoComplete="tel" className={box} placeholder="01xxxxxxxxx" value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'EMAIL': return <input type="email" inputMode="email" dir="ltr" autoComplete="email" className={box} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'NUMBER': return <input inputMode="numeric" dir="ltr" className={box} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'DATE': return <input type="date" className={box} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} />
    case 'YES_NO': return <Choices kids={kids} options={[{ id: 'y', en: 'Yes', ar: 'أيوه' }, { id: 'n', en: 'No', ar: 'لأ' }]} selected={value === true ? ['y'] : value === false ? ['n'] : []} onPick={(id) => onChange(id === 'y')} />
    case 'CONSENT':
      return (
        <button type="button" onClick={() => onChange(value === true ? false : true)} className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 text-start transition active:scale-[0.99] ${value === true ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
          <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${value === true ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300'}`}>{value === true && <Check className="h-4 w-4" />}</span>
          <span className="text-sm text-slate-700">{L('I agree', 'موافق')}{f.link && isSafeFormLink(f.link) && <> — <a href={f.link} target="_blank" rel="noopener" className="text-indigo-600 underline" onClick={(e) => e.stopPropagation()}>{L('read', 'اقرا')}</a></>}</span>
        </button>
      )
    case 'RATING':
      return (
        <div className="flex gap-2" role="radiogroup">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={Number(value) === n} aria-label={String(n)} onClick={() => onChange(n)} className="active:scale-95">
              <Star className={`${kids ? 'h-11 w-11' : 'h-9 w-9'} ${Number(value) >= n ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
            </button>
          ))}
        </div>
      )
    case 'SINGLE': case 'IMAGE_CHOICE': case 'MULTI': {
      const multi = f.type === 'MULTI'
      const sel = multi ? ((value as string[]) ?? []) : value ? [String(value)] : []
      return (
        <Choices kids={kids} pictures={f.type === 'IMAGE_CHOICE'} options={(f.options ?? []).map((o) => ({ id: o.id, en: o.labelEn, ar: o.labelAr, image: o.image }))} selected={sel}
          onPick={(id) => onChange(multi ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : id)} />
      )
    }
    case 'REF': return <RefPick slug={slug} f={f} value={value} onChange={onChange} />
    case 'CONTACT': return <ContactInput value={(value as ContactAnswer) ?? {}} onChange={onChange} />
    case 'CHILDREN': return <ChildrenInput value={(value as ChildAnswer[]) ?? []} onChange={onChange} max={f.maxItems ?? 6} known={prefill?.children ?? []} />
  }
  return null
}

function Choices({ options, selected, onPick, kids, pictures }: { options: { id: string; en: string; ar: string; image?: string | null }[]; selected: string[]; onPick: (id: string) => void; kids: boolean; pictures?: boolean }) {
  return (
    <div className={pictures ? 'grid grid-cols-2 gap-2' : 'grid gap-2'}>
      {options.map((o) => {
        const on = selected.includes(o.id)
        return (
          <button key={o.id} type="button" aria-pressed={on} onClick={() => onPick(o.id)}
            className={`flex items-center gap-3 rounded-xl border px-3 text-start transition active:scale-[0.98] ${kids ? 'min-h-14 text-lg' : 'min-h-12 text-base'} ${on ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-200 bg-white text-slate-700'} ${pictures ? 'flex-col justify-center py-3 text-center' : ''}`}>
            {pictures && o.image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={o.image} alt="" className="h-20 w-full rounded-lg object-cover" />}
            {!pictures && <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${on ? 'border-indigo-500 bg-indigo-500 text-white' : 'border-slate-300'}`}>{on && <Check className="h-3.5 w-3.5" />}</span>}
            <span>{L(o.en || o.ar, o.ar || o.en)}</span>
          </button>
        )
      })}
    </div>
  )
}

function RefPick({ slug, f, value, onChange }: { slug: string; f: FormField; value: unknown; onChange: (v: unknown) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['form-refs', slug, f.id], queryFn: () => fetchApi<{ id: string; name: string }[]>(`/api/public/forms/${slug}/refs?field=${f.id}`), staleTime: 300_000 })
  return (
    <select className={box} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} disabled={isLoading}>
      <option value="">{isLoading ? L('Loading…', 'بيحمّل…') : L('Choose…', 'اختار…')}</option>
      {(data ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  )
}

function ContactInput({ value, onChange }: { value: ContactAnswer; onChange: (v: ContactAnswer) => void }) {
  const set = (p: Partial<ContactAnswer>) => onChange({ ...value, ...p })
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <input dir="auto" autoComplete="given-name" className={box} placeholder={L('First name', 'الاسم')} value={value.firstName ?? ''} onChange={(e) => set({ firstName: e.target.value })} />
        <input dir="auto" autoComplete="family-name" className={box} placeholder={L('Last name', 'اسم العيلة')} value={value.lastName ?? ''} onChange={(e) => set({ lastName: e.target.value })} />
      </div>
      <label className="block text-sm text-slate-600">{L('Mobile (WhatsApp)', 'الموبايل (واتساب)')}
        <input type="tel" inputMode="tel" dir="ltr" autoComplete="tel" className={box} placeholder="01xxxxxxxxx" value={value.phone ?? ''} onChange={(e) => set({ phone: e.target.value })} />
      </label>
    </div>
  )
}

function ChildrenInput({ value, onChange, max, known }: { value: ChildAnswer[]; onChange: (v: ChildAnswer[]) => void; max: number; known: ChildAnswer[] }) {
  const chosen = (k: ChildAnswer) => value.some((v) => (k.studentId && v.studentId === k.studentId) || (k.memberId && v.memberId === k.memberId))
  const newOnes = value.filter((v) => !v.studentId && !v.memberId)
  const setNew = (i: number, p: Partial<ChildAnswer>) => {
    let n = -1
    onChange(value.map((v) => (!v.studentId && !v.memberId && ++n === i ? { ...v, ...p } : v)))
  }
  return (
    <div className="space-y-2">
      {known.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {known.map((k) => {
            const on = chosen(k)
            return (
              <button key={k.studentId ?? k.memberId} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((v) => !((k.studentId && v.studentId === k.studentId) || (k.memberId && v.memberId === k.memberId))) : [...value, { studentId: k.studentId, memberId: k.memberId, firstName: k.firstName }])}
                className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-base transition active:scale-95 ${on ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                {on ? <Check className="h-4 w-4" /> : <span className="text-lg">🧒</span>}{k.firstName}
              </button>
            )
          })}
        </div>
      )}
      {newOnes.map((c, i) => (
        <div key={i} className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-700">{L(`Child ${i + 1}`, `الطفل ${i + 1}`)}</span>
            <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => { let n = -1; onChange(value.filter((v) => (v.studentId || v.memberId) || ++n !== i)) }} className="rounded-full p-1 text-slate-400 hover:text-rose-600"><X className="h-4 w-4" /></button>
          </div>
          <input dir="auto" className={box} placeholder={L('First name', 'الاسم')} value={c.firstName ?? ''} onChange={(e) => setNew(i, { firstName: e.target.value })} />
          <label className="block text-sm text-slate-600">{L('Birth date', 'تاريخ الميلاد')}
            <input type="date" className={box} value={c.dob ?? ''} max={cairoToday()} onChange={(e) => setNew(i, { dob: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['MALE', 'FEMALE'] as const).map((g) => (
              <button key={g} type="button" aria-pressed={c.gender === g} onClick={() => setNew(i, { gender: g })} className={`min-h-11 rounded-xl border text-base transition active:scale-95 ${c.gender === g ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-900' : 'border-slate-200 bg-white text-slate-700'}`}>
                {g === 'MALE' ? L('Boy 👦', 'ولد 👦') : L('Girl 👧', 'بنت 👧')}
              </button>
            ))}
          </div>
        </div>
      ))}
      {value.length < max && (
        <button type="button" onClick={() => onChange([...value, { firstName: '', dob: '', gender: undefined }])} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-indigo-300 px-4 text-sm font-semibold text-indigo-700 active:scale-95">
          <Plus className="h-4 w-4" /> {known.length || newOnes.length ? L('Another child', 'طفل تاني') : L('Add a child', 'ضيف طفل')}
        </button>
      )}
    </div>
  )
}
