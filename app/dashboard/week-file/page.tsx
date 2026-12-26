'use client'
/** 2-د (S2783): a partner's teacher scans the code on the printed file of a session → its guide opens. Managers (?tab=alerts) see the files scanned by someone else. */
import { Suspense, useEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import QRScannerModal from '@/components/QRScannerModal'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { FileKey2, Loader2, QrCode } from 'lucide-react'

interface Opened { sessionId: string; titleAr: string; titleEn: string; number: number; open: boolean; text: string | null }
interface Alert { code: string; group: string; place: string; number: number; times: number; at: string; by: string }

export default function WeekFileWrap() { return <Suspense><WeekFile /></Suspense> }
function WeekFile() {
  useI18n()
  const { data: s } = useSession()
  if (!s) return null
  if (['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER'].includes(s.user.role)) return <AccessDenied />
  return (
    <PageFrame>
      <PageHeader icon={FileKey2} title={s.user.role === 'TEACHER' ? L('Open the session file', 'افتح ملف الحصة') : L('Session files scanned wrongly', 'ملفات حصص اتمسحت غلط')}
        help={s.user.role === 'TEACHER' ? L('Every printed file has a code. Scan it once and its guide opens.', 'كل ملف مطبوع عليه كود. امسحه مرة واحدة ودليل الحصة يفتح.') : L('A partner’s teacher scanned a file that was used already, or of another group. Ask them, then press «I asked».', 'مدرّسة عند شريك مسحت ملف اتستخدم قبل كده أو بتاع جروب تاني. اسأل، وبعدين دوس «سألت».')} />
      {s.user.role === 'TEACHER' ? <Scan /> : <Alerts />}
    </PageFrame>
  )
}
function Scan() {
  const sp = useSearchParams(), router = useRouter()
  const [cam, setCam] = useState(false), [typed, setTyped] = useState('')
  const once = useRef(false)
  const open = useMutation({
    mutationFn: (code: string) => fetchApi<Opened>('/api/week-files/open', { method: 'POST', body: JSON.stringify({ code }) }),
    onSuccess: (r) => { if (r.open) router.replace(`/dashboard/curriculum/session/${r.sessionId}`) },
  })
  const { mutate } = open
  useEffect(() => { const c = sp.get('code'); if (c && !once.current) { once.current = true; mutate(c) } }, [sp, mutate])
  const go = (c: string) => { setCam(false); if (c.trim()) mutate(c) }
  return (
    <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-center">
      <Button className="h-14 w-full text-base" disabled={open.isPending} onClick={() => setCam(true)}>{open.isPending ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <QrCode className="me-2 h-5 w-5" />}{L('Scan the code', 'امسح الكود')}</Button>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(typed) }}>
        <Input dir="ltr" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={L('or type it here', 'أو اكتبه هنا')} aria-label={L('The code', 'الكود')} className="h-11 text-center" />
        <Button type="submit" variant="outline" className="h-11" disabled={open.isPending || typed.trim().length < 4}>{L('Open', 'افتح')}</Button>
      </form>
      {open.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{(open.error as Error).message}</p>}
      {open.data && !open.data.open && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{L(`Session ${open.data.number} is saved for you.`, `حصة ${open.data.number} اتسجلتلك.`)} {open.data.text}</p>}
      <p className="text-xs text-slate-500">{L('Lost the paper? Call TechNova: they give you a number for one use.', 'الورقة ضاعت؟ كلّم TechNova وهيدّوك رقم يفتح مرة واحدة.')}</p>
      <QRScannerModal open={cam} onClose={() => setCam(false)} onDetected={go} title={L('The code on the file', 'كود الملف')} />
    </div>
  )
}
function Alerts() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['week-file-alerts'], queryFn: () => fetchApi<Alert[]>('/api/week-files?alerts=1'), retry: false })
  const seen = useMutation({ mutationFn: (code: string) => fetchApi('/api/week-files', { method: 'PATCH', body: JSON.stringify({ code }) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['week-file-alerts'] }), onError: (e: Error) => notify.error(e.message) })
  if (q.error) return <ListEmpty title={(q.error as Error).message} failed onRetry={() => q.refetch()} />
  if (!q.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
  if (!q.data.length) return <ListEmpty icon={FileKey2} title={L('No wrong scans', 'مفيش مسح غلط')} />
  return (
    <ul className="divide-y rounded-lg border border-slate-200 bg-white">{q.data.map((a) => (
      <li key={a.code} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
        <span><b>{a.group}</b> · {L(`session ${a.number}`, `حصة ${a.number}`)}<span className="block text-xs text-slate-500">{a.place} · {a.by} · {new Date(a.at).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{a.times > 1 && ` · ${L(`${a.times} times`, `${a.times} مرات`)}`}</span></span>
        <Button size="sm" variant="outline" disabled={seen.isPending} onClick={() => seen.mutate(a.code)}>{L('I asked', 'سألت')}</Button>
      </li>
    ))}</ul>
  )
}
