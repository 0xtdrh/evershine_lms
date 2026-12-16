'use client'
/**
 * RL06 + NG25 (owner 15/12): the papers in a student's file — the signed contract the office scanned, documents made in the
 * documents centre, other papers. Each one can be shown to the parents («تظهر لولي الأمر»). Hidden when the person has no
 * `student_papers:read`.
 */
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { FileSignature, Upload, Eye, EyeOff, Trash2, ExternalLink } from 'lucide-react'
import { PAPER_AR, PAPER_EN, PAPER_KINDS, PAPER_TYPES, PAPER_MAX_BYTES, defaultFamilyVisible, type PaperKind } from '@/lib/student-papers/rules'
import { paperHref, uploadPaper } from '@/lib/student-papers/client'

interface Paper { id: string; kind: PaperKind; title: string; fileName: string; mime: string; size: number; familyVisible: boolean; createdAt: string; uploadedBy: string | null }
interface Data { papers: Paper[]; can: { add: boolean; share: boolean; remove: boolean } }

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`)
const day = (iso: string) => new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' })

export function StudentPapersCard({ studentId, firstName }: { studentId: string; firstName?: string }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['student-papers', studentId]
  const { data, isError } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/students/${studentId}/papers`), retry: false })
  const [kind, setKind] = useState<PaperKind>('SIGNED_CONTRACT')
  const [title, setTitle] = useState('')
  const [family, setFamily] = useState(defaultFamilyVisible('SIGNED_CONTRACT'))
  const fileRef = useRef<HTMLInputElement>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: key })

  const upload = useMutation({
    mutationFn: async (file: File) => {
      if (!(PAPER_TYPES as readonly string[]).includes(file.type)) throw new Error(L('Only a photo (JPG / PNG / WEBP) or a PDF', 'صورة (JPG / PNG / WEBP) أو PDF بس'))
      if (file.size > PAPER_MAX_BYTES) throw new Error(L('The file must be under 3 MB', 'الملف لازم يكون أقل من 3 ميجا'))
      return uploadPaper(studentId, file, { kind, title, fileName: file.name, familyVisible: data?.can.share ? family : false })
    },
    onSuccess: () => { notify.success(L('Saved in the file', 'اتحفظت في الملف')); setTitle(''); if (fileRef.current) fileRef.current.value = ''; refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const share = useMutation({
    mutationFn: (p: Paper) => fetchApi(`/api/students/${studentId}/papers/${p.id}`, { method: 'PATCH', body: JSON.stringify({ familyVisible: !p.familyVisible }) }),
    onSuccess: (_d, p) => { notify.success(p.familyVisible ? L('Hidden from the parents', 'اتخفت عن ولي الأمر') : L('The parents can see it now — they were told', 'ولي الأمر يقدر يشوفها دلوقتي، واتبعتله إشعار')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const remove = useMutation({
    mutationFn: (p: Paper) => fetchApi(`/api/students/${studentId}/papers/${p.id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Removed', 'اتشالت')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })

  if (isError || !data) return null
  const pick = (k: PaperKind) => { setKind(k); setFamily(defaultFamilyVisible(k)) }
  return (
    <Card data-testid="student-papers">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><FileSignature className="h-4 w-4 text-indigo-600" aria-hidden />{L('Papers in the file', 'أوراق الملف')}</CardTitle>
        <CardDescription>{L('The signed contract and the documents made for this student. «Shown to the parents» = they open it from «My children».', 'العقد الممضي والوثائق اللي طلعت للطالب. «ظاهرة لولي الأمر» = يفتحها من «أولادي».')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.papers.length === 0 ? (
          <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-500">{L('No papers yet.', 'مفيش أوراق لسه.')}{data.can.add ? ` ${L('Print the contract, have the parent sign it, then upload a photo of it here.', 'اطبع العقد، ولي الأمر يمضيه، وارفع صورته هنا.')}` : ''}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {data.papers.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 p-3 text-sm" data-testid="paper-row">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-slate-800">{p.title}</p>
                  <p className="text-xs text-slate-500">{L(PAPER_EN[p.kind] ?? p.kind, PAPER_AR[p.kind] ?? p.kind)} · {day(p.createdAt)} · {kb(p.size)}{p.uploadedBy ? ` · ${p.uploadedBy}` : ''}</p>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${p.familyVisible ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {p.familyVisible ? L('Shown to the parents', 'ظاهرة لولي الأمر') : L('Office only', 'للمكتب بس')}
                </span>
                <div className="flex gap-1">
                  <a href={paperHref(studentId, p.id)} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700 hover:bg-slate-50" data-testid="paper-open">
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />{L('Open', 'افتح')}
                  </a>
                  {data.can.share && (
                    <Button type="button" size="sm" variant="outline" className="min-h-9" disabled={share.isPending} onClick={() => share.mutate(p)} data-testid="paper-share">
                      {p.familyVisible ? <><EyeOff className="h-3.5 w-3.5" aria-hidden />{L('Hide', 'اخفيها')}</> : <><Eye className="h-3.5 w-3.5" aria-hidden />{L('Show to the parents', 'تظهر لولي الأمر')}</>}
                    </Button>
                  )}
                  {data.can.remove && (
                    <Button type="button" size="sm" variant="ghost" className="min-h-9 text-rose-600" disabled={remove.isPending} aria-label={L('Remove', 'شيلها')}
                      onClick={async () => { if (await ask(L(`Remove «${p.title}» from the file? It cannot be brought back.`, `تشيل «${p.title}» من الملف؟ مش هترجع تاني.`), { yes: L('Remove', 'شيلها'), danger: true })) remove.mutate(p) }}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {data.can.add && (
          <div className="space-y-2 rounded-xl border border-dashed border-slate-300 p-3" data-testid="paper-add">
            <div className="flex flex-wrap gap-2">
              {PAPER_KINDS.map((k) => (
                <button key={k} type="button" onClick={() => pick(k)} aria-pressed={kind === k}
                  className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${kind === k ? 'border-indigo-600 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>
                  {L(PAPER_EN[k], PAPER_AR[k])}
                </button>
              ))}
            </div>
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder={L(`Name (optional) — e.g. Contract ${firstName ?? ''} 2026`, `الاسم (اختياري) — مثلاً: عقد ${firstName ?? ''} 2026`)}
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" data-testid="paper-title" />
            {data.can.share && (
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={family} onChange={(e) => setFamily(e.target.checked)} className="h-4 w-4" data-testid="paper-family" />
                {L('Show it to the parents', 'تظهر لولي الأمر')}
              </label>
            )}
            <input ref={fileRef} type="file" accept={PAPER_TYPES.join(',')} className="hidden" data-testid="paper-file"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) upload.mutate(f) }} />
            <Button type="button" className="min-h-11 w-full" disabled={upload.isPending} onClick={() => fileRef.current?.click()} data-testid="paper-upload">
              <Upload className="h-4 w-4" aria-hidden />{upload.isPending ? L('Uploading…', 'بيترفع…') : L('Choose a photo or a PDF', 'اختار صورة أو PDF')}
            </Button>
            <p className="text-xs text-slate-500">{L('Photo or PDF, under 3 MB. Kept in our own system — not on any outside site.', 'صورة أو PDF أقل من 3 ميجا. بتتحفظ في السيستم بتاعنا، مش على أي موقع برّه.')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
