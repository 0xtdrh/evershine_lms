'use client'

/** S2765 «المطبوعات»: every paper in one place — see a real one, who signs it, and when it was last printed fine. */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, ExternalLink, PenLine, Printer, SlidersHorizontal } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { StatusPill } from '@/components/ui/status-pill'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { Signatures } from '@/components/prints/Signatures'
import { PaperCustomise } from '@/components/prints/PaperCustomise'
import { canCustomise, CHECKS, PAPER_GROUPS, type CheckKey, type CheckState, type Paper, type PaperCheck, type PaperGroup, type PaperSet, type Signer } from '@/lib/prints/rules'

export interface PaperRow extends Paper { sample: string | null; signedBy: PaperSet | null; toCheck: CheckKey[]; check: PaperCheck | null; state: CheckState }
export interface Board { papers: PaperRow[]; signers: Signer[]; stampId: string | null; canSet: boolean }
const STATE: Record<CheckState, { tone: 'neutral' | 'bad' | 'wait' | 'good'; en: string; ar: string }> = {
  NEVER: { tone: 'neutral', en: 'Not printed yet', ar: 'لسه ماتجربتش' }, BAD: { tone: 'bad', en: 'Something is wrong', ar: 'فيها حاجة غلط' }, OLD: { tone: 'wait', en: 'Look at it again', ar: 'بصّ عليها تاني' }, OK: { tone: 'good', en: 'Printed fine', ar: 'اتطبعت صح' },
}

export default function PrintsPage() {
  const ar = useI18n().locale === 'ar'
  const { status } = useSession(), { can, ready } = useMyPermissions(), qc = useQueryClient()
  const [urlTab, setTab] = useUrlTab(), tab = urlTab === 'sign' ? 'sign' : 'papers'
  const [only, setOnly] = useState<CheckState | 'ALL'>('ALL'), [open, setOpen] = useState<PaperRow | null>(null), [custom, setCustom] = useState<string | null>(null)
  // «Customise this paper» on the paper itself lands here with the paper's own window open.
  useEffect(() => { setCustom(new URLSearchParams(window.location.search).get('paper')) }, [])
  const allowed = can('documents', 'read')
  const { data, isLoading } = useQuery({ queryKey: ['prints'], queryFn: () => fetchApi<Board>('/api/prints'), enabled: allowed })
  if (status === 'loading' || !ready) return null
  if (!allowed) return <AccessDenied />
  const again = () => qc.invalidateQueries({ queryKey: ['prints'] })
  const rows = (data?.papers ?? []).filter((p) => only === 'ALL' || p.state === only), count = (s: CheckState) => (data?.papers ?? []).filter((p) => p.state === s).length
  const customRow = data?.canSet ? data.papers.find((p) => p.key === custom && canCustomise(p)) : undefined
  const tabCls = (on: boolean) => `min-h-11 rounded-xl px-4 text-sm font-semibold ${on ? 'bg-indigo-600 text-white' : 'bg-white text-slate-700 border border-slate-200'}`
  return (
    <PageFrame>
      <PageHeader icon={Printer} title={L('Prints', 'المطبوعات')} help={L('Every paper that leaves TechNova: see a real one, who signs it, and when it was last printed fine.', 'كل ورقة بتخرج من TechNova: شوف واحدة حقيقية، مين بيوقّعها، وآخر مرة اتطبعت صح إمتى.')} />
      {data?.canSet && <div className="flex gap-2"><button type="button" className={tabCls(tab === 'papers')} onClick={() => setTab('papers')}>{L('Papers', 'الأوراق')}</button><button type="button" className={tabCls(tab === 'sign')} onClick={() => setTab('sign')}>{L('Signatures and stamp', 'التوقيعات والختم')}</button></div>}
      {isLoading && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />}
      {data && tab === 'sign' && data.canSet && <Signatures board={data} onSaved={again} />}
      {data && (tab === 'papers' || !data.canSet) && <>
        <div className="flex flex-wrap gap-2">{(['ALL', 'BAD', 'NEVER', 'OLD', 'OK'] as const).filter((s) => s === 'ALL' || count(s) > 0).map((s) => <button key={s} type="button" onClick={() => setOnly(s)} className={`min-h-11 rounded-full border px-3 text-sm ${only === s ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 bg-white text-slate-700'}`}>{s === 'ALL' ? L('All', 'الكل') : L(STATE[s].en, STATE[s].ar)} ({s === 'ALL' ? data.papers.length : count(s)})</button>)}</div>
        {(Object.keys(PAPER_GROUPS) as PaperGroup[]).filter((g) => rows.some((r) => r.group === g)).map((g) => (
          <section key={g} className="space-y-2">
            <h2 className="text-sm font-bold text-slate-700">{L(...PAPER_GROUPS[g])}</h2>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{rows.filter((r) => r.group === g).map((p) => {
              const names = [p.signedBy?.signer, p.signedBy?.signer2].map((i) => data.signers.find((s) => s.id === i)).filter((s): s is Signer => !!s).map((s) => L(s.nameEn || s.nameAr, s.nameAr)), st = STATE[p.state]
              return (
                <article key={p.key} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="paper-row">
                  <div className="flex items-start justify-between gap-2"><h3 className="font-semibold text-slate-900">{ar ? p.ar : p.en}</h3><StatusPill tone={st.tone}>{L(st.en, st.ar)}</StatusPill></div>
                  {p.sign && <p className="flex items-center gap-1 text-xs text-slate-600"><PenLine className="h-3.5 w-3.5" />{names.length ? names.join(L(' and ', ' و')) : p.signedBy?.stamp ? '' : L('No signature chosen', 'مفيش توقيع متحدد')}{p.signedBy?.stamp && (names.length ? ` · ${L('with the stamp', 'بالختم')}` : L('The stamp only', 'الختم بس'))}</p>}
                  {p.check && <p className="text-xs text-slate-500">{p.check.at} · {p.check.by}{p.check.missing.length > 0 && <span className="text-red-700"> · {p.check.missing.map((k) => { const c = CHECKS.find(([x]) => x === k)!; return L(c[1], c[2]) }).join('، ')}{p.check.note && `: ${p.check.note}`}</span>}</p>}
                  <div className="flex flex-wrap gap-2">
                    {data.canSet && canCustomise(p) && <button type="button" onClick={() => setCustom(p.key)} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-indigo-700"><SlidersHorizontal className="h-4 w-4" />{L('Customise', 'خصّصها')}</button>}
                    {data.canSet && p.design && <Link href={p.design} className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-indigo-700"><SlidersHorizontal className="h-4 w-4" />{L('Its designer', 'المصمّم بتاعها')}</Link>}
                    {p.sample ? <a href={p.sample} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-sky-700"><ExternalLink className="h-4 w-4" />{L('See the last one', 'شوف آخر واحدة')}</a> : <span className="inline-flex min-h-11 items-center text-xs text-slate-500">{L('None printed yet in the system', 'لسه مفيش واحدة في السيستم')}</span>}
                    {p.sample && <button type="button" onClick={() => setOpen(p)} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-semibold text-indigo-700"><CheckCircle2 className="h-4 w-4" />{L('I printed it', 'طبعتها')}</button>}
                  </div>
                </article>
              )
            })}</div>
          </section>
        ))}
      </>}
      {data && customRow && <PaperCustomise key={customRow.key} p={customRow} board={data} title={ar ? customRow.ar : customRow.en} onClose={() => setCustom(null)} onSaved={() => { again(); qc.invalidateQueries({ queryKey: ['paper-foot'] }) }} />}
      {open && <CheckDialog p={open} ar={ar} onClose={() => setOpen(null)} onSaved={again} />}
    </PageFrame>
  )
}

function CheckDialog({ p, ar, onClose, onSaved }: { p: PaperRow; ar: boolean; onClose: () => void; onSaved: () => void }) {
  const [good, setGood] = useState<CheckKey[]>([]), [note, setNote] = useState(''), [busy, setBusy] = useState(false)
  const missing = p.toCheck.filter((k) => !good.includes(k)).length
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/prints', { method: 'POST', body: JSON.stringify({ paper: p.key, good, note }) }); notify.success(L('Written', 'اتسجل')); onSaved(); onClose() } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="sm:max-w-md">
      <DialogHeader><DialogTitle>{ar ? p.ar : p.en}</DialogTitle></DialogHeader>
      <p className="text-sm text-slate-600">{L('With the paper in your hand, tick what is right.', 'والورقة في إيدك، علّم على اللي صح.')}</p>
      <div>{p.toCheck.map((k) => { const c = CHECKS.find(([x]) => x === k)!; return <label key={k} className="flex min-h-11 items-center gap-3 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={good.includes(k)} onChange={(e) => setGood(e.target.checked ? [...good, k] : good.filter((x) => x !== k))} />{L(c[1], c[2])}</label> })}</div>
      {missing > 0 && <label className="block space-y-1 text-sm text-slate-700"><span className="flex items-center gap-1"><AlertTriangle className="h-4 w-4 text-amber-600" />{L('What was wrong?', 'إيه اللي كان غلط؟')}</span><textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className="w-full rounded-xl border border-slate-300 p-2" /></label>}
      <Button className="h-11 w-full" disabled={busy || (missing > 0 && note.trim().length < 3)} onClick={save}>{L('Save', 'حفظ')}</Button>
    </DialogContent></Dialog>
  )
}
