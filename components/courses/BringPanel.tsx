'use client'

/**
 * S2403 (owner 23/12) «what to bring» on the courses page: one sentence for the whole track / course, each level, and any
 * session of a level. The most specific wins (session > level > course > track > the general sentence of Quick registration).
 * The family sees it on the welcome card and under the next session.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Backpack, ChevronDown, Loader2, Pencil } from 'lucide-react'
import type { HubItem } from '@/lib/courses/hub-engine'
import type { BringNoteRow, BringScope } from '@/lib/bring/rules'
import { field, Panel, soft } from './parts'

type Target = { scope: BringScope; refId: string; sessionNo: number }
const same = (n: BringNoteRow, t: Target) => n.scope === t.scope && n.refId === t.refId && n.sessionNo === t.sessionNo

function Row({ label, target, notes, inherited, canEdit, testId }: { label: string; target: Target; notes: BringNoteRow[]; inherited: string; canEdit: boolean; testId?: string }) {
  const qc = useQueryClient()
  const ar = useI18n().locale === 'ar'
  const own = notes.find((n) => same(n, target))
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ ar: own?.textAr ?? '', en: own?.textEn ?? '' })
  const save = useMutation({
    mutationFn: (v: { ar: string; en: string }) => fetchApi('/api/courses-hub/bring', { method: 'PUT', body: JSON.stringify({ ...target, textAr: v.ar, textEn: v.en }) }),
    onSuccess: (_d, v) => { notify.success(v.ar || v.en ? L('Saved', 'اتحفظ') : L('Removed — the wider sentence shows again', 'اتشالت — الجملة الأعم هتظهر')); setOpen(false); qc.invalidateQueries({ queryKey: ['bring-notes'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const shown = own ? (ar ? own.textAr : own.textEn || own.textAr) : ''
  return (
    <li data-testid={testId} className="py-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-slate-900">{label}</p>
          {shown
            ? <p className="text-slate-700">{shown}</p>
            : <p className="text-slate-400">{inherited ? L(`Same as above: ${inherited}`, `زي اللي فوق: ${inherited}`) : L('Nothing written', 'مفيش جملة')}</p>}
        </div>
        {canEdit && !open && (
          <button type="button" aria-label={L(`Edit what to bring for ${label}`, `عدّل «تجيب معاك» لـ ${label}`)} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" onClick={() => { setF({ ar: own?.textAr ?? '', en: own?.textEn ?? '' }); setOpen(true) }}>
            <Pencil className="h-4 w-4" />
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2 space-y-2">
          <textarea dir="rtl" rows={2} maxLength={300} className={`${field} h-auto py-2`} placeholder="مثال: زجاجة مياه، وتعالوا قبل الحصة بـ 10 دقايق" value={f.ar} onChange={(e) => setF({ ...f, ar: e.target.value })} aria-label={L('In Arabic', 'بالعربي')} />
          <input dir="ltr" maxLength={300} className={field} placeholder={L('In English (optional)', 'بالإنجليزي (اختياري)')} value={f.en} onChange={(e) => setF({ ...f, en: e.target.value })} aria-label={L('In English (optional)', 'بالإنجليزي (اختياري)')} />
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={save.isPending} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-60" onClick={() => save.mutate({ ar: f.ar.trim(), en: f.en.trim() })}>
              {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}
            </button>
            {own && <button type="button" disabled={save.isPending} className={soft} onClick={() => save.mutate({ ar: '', en: '' })}>{L('Remove', 'شيلها')}</button>}
            <button type="button" className={soft} onClick={() => setOpen(false)}>{L('Cancel', 'إلغاء')}</button>
          </div>
        </div>
      )}
    </li>
  )
}

export function BringPanel({ item }: { item: HubItem }) {
  const ar = useI18n().locale === 'ar'
  const { can } = useMyPermissions()
  const canEdit = can('class_sections', 'update') || can('curriculum', 'update')
  const [openLevel, setOpenLevel] = useState<string | null>(null)
  const { data: notes = [] } = useQuery({ queryKey: ['bring-notes', item.kind, item.id], queryFn: () => fetchApi<BringNoteRow[]>(`/api/courses-hub/bring?kind=${item.kind}&id=${item.id}`) })
  const { data: general } = useQuery({ queryKey: ['register-public-settings'], queryFn: () => fetchApi<{ texts: Record<string, { en: string; ar: string }> }>('/api/public/register/settings'), staleTime: 300_000 })
  const say = (n: BringNoteRow | undefined) => (n ? (ar ? n.textAr : n.textEn || n.textAr) : '')
  const generalText = general?.texts?.welcomeBring ? (ar ? general.texts.welcomeBring.ar : general.texts.welcomeBring.en) : ''
  const trackNote = item.kind === 'TRACK' ? notes.find((n) => n.scope === 'TRACK' && n.refId === item.id) : undefined
  const above = (...xs: (BringNoteRow | undefined)[]) => say(xs.find(Boolean)) || generalText
  return (
    <Panel testId="hub-bring" title={<span className="inline-flex items-center gap-2"><Backpack className="h-5 w-5 text-indigo-600" aria-hidden />{L('What to bring', 'تجيب معاك إيه')}</span>}>
      <p className="mb-1 text-sm text-slate-500">{L('Shown to the family on the welcome card and under the next session. The most exact one wins: a session, then its level, then the course.', 'بتظهر للأهل في كارت الترحيب وتحت الحصة الجاية. الأدق هو اللي يظهر: الحصة، وبعدها المستوى، وبعدها الكورس.')}</p>
      <ul className="divide-y divide-slate-100">
        {item.kind === 'TRACK' && <Row label={L(`All of ${item.name}`, `${item.name} كله`)} target={{ scope: 'TRACK', refId: item.id, sessionNo: 0 }} notes={notes} inherited={generalText} canEdit={canEdit} testId="bring-track" />}
        {item.courses.map((c) => {
          const courseNote = notes.find((n) => n.scope === 'COURSE' && n.refId === c.id)
          return [
            (item.courses.length > 1 || item.kind === 'COURSE') && <Row key={`c-${c.id}`} label={item.courses.length > 1 ? c.name : L('The whole course', 'الكورس كله')} target={{ scope: 'COURSE', refId: c.id, sessionNo: 0 }} notes={notes} inherited={above(trackNote)} canEdit={canEdit} testId="bring-course" />,
            ...item.levels.filter((l) => l.subjectId === c.id).map((l) => {
              const levelNote = notes.find((n) => n.scope === 'LEVEL' && n.refId === l.id)
              const sessionCount = notes.filter((n) => n.scope === 'SESSION' && n.refId === l.id).length
              return (
                <li key={`l-${l.id}`} className="py-1">
                  <ul><Row label={l.name} target={{ scope: 'LEVEL', refId: l.id, sessionNo: 0 }} notes={notes} inherited={above(courseNote, trackNote)} canEdit={canEdit} testId="bring-level" /></ul>
                  <button type="button" aria-expanded={openLevel === l.id} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-indigo-700" onClick={() => setOpenLevel(openLevel === l.id ? null : l.id)}>
                    <ChevronDown className={`h-4 w-4 transition-transform ${openLevel === l.id ? 'rotate-180' : ''}`} aria-hidden />
                    {L(`One session only${sessionCount ? ` (${sessionCount} written)` : ''}`, `حصة معيّنة بس${sessionCount ? ` (مكتوب ${sessionCount})` : ''}`)}
                  </button>
                  {openLevel === l.id && (
                    <ul data-testid="bring-sessions" className="ms-4 divide-y divide-slate-100 border-s-2 border-indigo-100 ps-3">
                      {Array.from({ length: Math.max(1, l.sessions) }, (_, i) => i + 1).map((no) => (
                        <Row key={no} label={L(`Session ${no}`, `حصة ${no}`)} target={{ scope: 'SESSION', refId: l.id, sessionNo: no }} notes={notes} inherited={above(levelNote, courseNote, trackNote)} canEdit={canEdit} testId={`bring-session-${no}`} />
                      ))}
                    </ul>
                  )}
                </li>
              )
            }),
          ]
        })}
      </ul>
      {generalText && <p className="mt-2 text-xs text-slate-500">{L(`Nothing written anywhere = the general sentence: ${generalText}`, `لو مفيش أي جملة = الجملة العامة: ${generalText}`)}</p>}
    </Panel>
  )
}
