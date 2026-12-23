'use client'

/**
 * S2433 (owner 24/12): «who receives it» for ONE team notification — roles / job titles / named people + «the owner gets a
 * summary only». Nothing chosen = today's way (the people the system picks). Saved with the page's «Save».
 */
import { useState } from 'react'
import { L } from '@/lib/i18n/client'

export type Rule = { roles: string[]; jobTitleIds: string[]; userIds: string[]; ownerDigest: boolean }
export type Choices = { people: { id: string; name: string; role: string }[]; jobTitles: { id: string; nameAr: string; nameEn: string }[] }
export const EMPTY_RULE: Rule = { roles: [], jobTitleIds: [], userIds: [], ownerDigest: false }

export const ROLE_NAMES: Record<string, [string, string]> = {
  SUPER_ADMIN: ['Owner (Super Admin)', 'المالك (سوبر أدمن)'], ADMIN: ['Admin', 'أدمن'], BRANCH_MANAGER: ['Branch manager', 'مدير الفرع'], SECRETARY: ['Secretary', 'السكرتيرة'],
  ACCOUNTANT: ['Accountant', 'المحاسب'], MARKETING: ['Marketing', 'التسويق'], TEACHER: ['Instructor', 'المدرب'],
}
const chip = (on: boolean) => `min-h-9 rounded-full border px-3 text-xs ${on ? 'border-indigo-700 bg-indigo-700 text-white' : 'border-slate-200 bg-white text-slate-700'}`
const toggle = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

/** One line: «as today» / «Branch manager + Ahmed · owner: summary». */
export function ruleSummary(r: Rule | undefined, choices: Choices | undefined): string {
  if (!r) return L('As today (chosen by the system)', 'زي النهارده (السيستم بيختار)')
  const names = [
    ...r.roles.map((x) => L(ROLE_NAMES[x]?.[0] ?? x, ROLE_NAMES[x]?.[1] ?? x)),
    ...r.jobTitleIds.map((id) => { const t = choices?.jobTitles.find((j) => j.id === id); return t ? L(t.nameEn, t.nameAr) : id }),
    ...r.userIds.map((id) => choices?.people.find((p) => p.id === id)?.name ?? id),
  ]
  const who = names.length ? names.join(' + ') : L('as today', 'زي النهارده')
  return r.ownerDigest ? `${who} · ${L('owner: a summary only', 'المالك: ملخص بس')}` : who
}

export function RecipientsEditor({ rule, choices, disabled, onChange }: { rule: Rule | undefined; choices: Choices | undefined; disabled: boolean; onChange: (r: Rule | undefined) => void }) {
  const [open, setOpen] = useState(false)
  const r = rule ?? EMPTY_RULE
  const set = (next: Rule) => onChange(next.roles.length || next.jobTitleIds.length || next.userIds.length || next.ownerDigest ? next : undefined)
  const [pick, setPick] = useState('')
  return (
    <div className="mt-1 text-xs" data-testid="recipients-editor">
      <button type="button" onClick={() => setOpen((v) => !v)} className="text-indigo-700 underline">{L('Who receives it:', 'مين يستلمه:')} {ruleSummary(rule, choices)}</button>
      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-indigo-100 bg-indigo-50/50 p-2">
          <p className="text-slate-600">{L('Choose nothing to keep today\'s way. Choosing roles / titles / people keeps only them (named people always get it).', 'لو ما اخترتش حاجة يفضل زي النهارده. لو اخترت أدوار / مسميات / أشخاص يستلمه هما بس (الأشخاص المسمّيين دايمًا).')}</p>
          <div className="flex flex-wrap gap-1">{Object.keys(ROLE_NAMES).map((k) => (
            <button key={k} type="button" disabled={disabled} onClick={() => set({ ...r, roles: toggle(r.roles, k) })} className={chip(r.roles.includes(k))}>{L(ROLE_NAMES[k][0], ROLE_NAMES[k][1])}</button>
          ))}</div>
          {!!choices?.jobTitles.length && <div className="flex flex-wrap gap-1">{choices.jobTitles.map((t) => (
            <button key={t.id} type="button" disabled={disabled} onClick={() => set({ ...r, jobTitleIds: toggle(r.jobTitleIds, t.id) })} className={chip(r.jobTitleIds.includes(t.id))}>{L(t.nameEn, t.nameAr)}</button>
          ))}</div>}
          <div className="flex flex-wrap items-center gap-1">
            {r.userIds.map((id) => <button key={id} type="button" disabled={disabled} onClick={() => set({ ...r, userIds: r.userIds.filter((x) => x !== id) })} className={chip(true)}>{choices?.people.find((p) => p.id === id)?.name ?? id} ✕</button>)}
            <select value={pick} disabled={disabled} onChange={(e) => { const id = e.target.value; setPick(''); if (id && !r.userIds.includes(id)) set({ ...r, userIds: [...r.userIds, id] }) }} className="min-h-9 rounded-lg border border-slate-200 bg-white px-2">
              <option value="">{L('+ a person', '+ شخص بعينه')}</option>
              {(choices?.people ?? []).filter((p) => !r.userIds.includes(p.id)).map((p) => <option key={p.id} value={p.id}>{p.name} — {L(ROLE_NAMES[p.role]?.[0] ?? p.role, ROLE_NAMES[p.role]?.[1] ?? p.role)}</option>)}
            </select>
          </div>
          <label className="flex min-h-9 items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-indigo-700" disabled={disabled} checked={r.ownerDigest} onChange={(e) => set({ ...r, ownerDigest: e.target.checked })} data-testid="recipients-owner-digest" />
            {L('The owner gets a summary only (one message at the end of the day)', 'المالك ياخد ملخص بس (رسالة واحدة آخر اليوم)')}</label>
          {rule && <button type="button" disabled={disabled} onClick={() => onChange(undefined)} className="text-slate-600 underline">{L('Back to today\'s way', 'رجّعه زي النهارده')}</button>}
        </div>
      )}
    </div>
  )
}
