'use client'

/**
 * S1008 (owner 15/12): «complete your data» for students, instructors and staff — the English name (certificates, cards).
 * Shown on the home page only while it is missing; «Later» hides it for 14 days on this device. Parents use ProfileGapsCard.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

const LATER_KEY = 'tn_name_en_later'
const SEEN_KEY = 'tn_name_en_seen' // training note 18: after the first time it is one small line that opens the card

export function EnglishNameCard({ student }: { student?: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['me-english-name'], queryFn: () => fetchApi<{ applies: boolean; nameEn: string | null }>('/api/me/english-name'), staleTime: 300_000, retry: false })
  const [value, setValue] = useState('')
  const [later, setLater] = useState(() => { try { return Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < 14 * 86_400_000 } catch { return false } })
  const save = useMutation({
    mutationFn: () => fetchApi<{ nameEn: string }>('/api/me/english-name', { method: 'PUT', body: JSON.stringify({ nameEn: value }) }),
    onSuccess: (r) => { qc.setQueryData(['me-english-name'], { applies: true, nameEn: r.nameEn }); notify.success(L('Saved — thank you', 'اتحفظ — شكراً')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const [open, setOpen] = useState(() => { try { if (localStorage.getItem(SEEN_KEY)) return false; localStorage.setItem(SEEN_KEY, '1'); return true } catch { return true } })
  if (!data?.applies || data.nameEn || later) return null
  if (!open) return (
    <button type="button" onClick={() => setOpen(true)} className="flex min-h-10 w-full items-center gap-2 rounded-xl border border-dashed border-indigo-200 bg-white px-3 text-start text-sm text-indigo-700" data-testid="english-name-line">
      📝 {L('Write your name in English (certificates, card)', 'اكتب اسمك بالإنجليزي (الشهادات والكارنيه)')}
    </button>
  )
  return (
    <section className="space-y-2 rounded-2xl border border-indigo-100 bg-white p-4" data-testid="english-name-card">
      <p className="font-bold text-slate-900">📝 {L('Complete your data', 'كمّل بياناتك')}</p>
      <p className="text-xs text-slate-500">{student ? L('Your full name in English, as it should be printed on your certificates.', 'اسمك الكامل بالإنجليزي، زي ما هيتكتب على شهاداتك.') : L('Your name in English, for certificates and the staff card.', 'اسمك بالإنجليزي، للشهادات وكارنيه الموظف.')}</p>
      <input dir="ltr" lang="en" autoCapitalize="words" aria-label={L('Name in English', 'الاسم بالإنجليزي')} placeholder={L("Youssef Ahmed Mohamed", "مثلاً: Youssef Ahmed Mohamed")} className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={value} onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && value.trim() && !save.isPending) save.mutate() }} />
      <div className="flex gap-2">
        <button type="button" onClick={() => { setLater(true); try { localStorage.setItem(LATER_KEY, String(Date.now())) } catch { /* private mode */ } }} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm text-slate-600">{L('Later', 'بعدين')}</button>
        <button type="button" disabled={save.isPending || !value.trim()} onClick={() => save.mutate()} className="min-h-11 flex-1 rounded-xl bg-indigo-600 text-sm font-bold text-white disabled:opacity-40">{save.isPending ? L('Saving…', 'بيحفظ…') : L('Save', 'احفظ')}</button>
      </div>
    </section>
  )
}
