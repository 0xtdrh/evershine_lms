'use client'

/**
 * S1331: the guests' passports for the team — one event's children (inside the event) or every guest to follow up (the «Guests»
 * tab), the hot ones first. The office sends the link, calls, makes a new link and turns a guest into a student; the instructor
 * writes one sentence and adds a short video / photos. On top of an event: what it brought beside what it cost.
 */
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, FlaskConical, GraduationCap, Link2, Loader2, MessageCircle, PhoneCall, Printer, Users, Video } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { money } from './labels'

type Heat = 'HOT' | 'WARM' | 'COLD' | 'DONE'
interface Guest {
  id: string; eventId: string; event: { en: string; ar: string }; kind: 'GUEST' | 'THANKS'; name: string; age: number | null; heat: Heat; ready: boolean
  sentAt: string | null; openedAt: string | null; views: number; gift: string; giftWhy: string | null; giftPct: number; giftStartAt: string | null; giftDoneAt: string | null; trialAt: string | null; callAt: string | null
  friends: number; followedAt: string | null; followNote: string | null; code: string | null; registered: boolean; converted: boolean; studentId: string | null; dob: string | null; campusId: string | null; parent: { name: string; phone: string } | null
}
interface Report { guests: number; opened: number; started: number; done: number; registered: number; money: number; cost: number; pct: number | null; costFrom: 'TYPED' | 'TEMPLATE' | 'TEAM' | 'REAL'; friends: number }
const HEAT_TEXT = (): Record<Heat, string> => ({ HOT: L('🔥 Call now', '🔥 كلّمه دلوقتي'), WARM: L('Opened it', 'فتح الباسبور'), COLD: L('Not opened', 'لسه مافتحش'), DONE: L('Done', 'خلص') })
const TONE: Record<Heat, string> = { HOT: 'border-rose-300 bg-rose-50', WARM: 'border-amber-200 bg-white', COLD: 'border-slate-200 bg-white', DONE: 'border-slate-200 bg-slate-50' }
const when = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' })

/** What this family did, in one line of words. */
function story(g: Guest): string {
  const out: string[] = []
  if (g.trialAt) out.push(L('asked for a trial session', 'طلب حصة تجربة'))
  if (g.callAt) out.push(L('asked for a call', 'طلب مكالمة'))
  if (g.giftDoneAt) out.push(L('finished the gift', 'خلّص الهدية'))
  else if (g.giftStartAt) out.push(L(`watched ${g.giftPct}% of the gift`, `اتفرج على ${g.giftPct}% من الهدية`))
  else if (g.gift === 'NONE' && g.ready && g.kind === 'GUEST') out.push(g.giftWhy === 'HAD' ? L('had a gift at an earlier event', 'خد هدية في فعالية قبل كده') : g.giftWhy === 'NO_VIDEO' ? L('no gift: no lesson with a video for this age', 'من غير هدية: مفيش حصة لسنه فيها فيديو') : L('no gift for this event', 'الفعالية من غير هدية'))
  if (g.openedAt) out.push(L(`opened it ${g.views} times`, `فتحه ${g.views} مرة`))
  if (g.friends) out.push(L(`brought ${g.friends} friends`, `جاب ${g.friends} من صحابه`))
  if (!g.ready) out.push(L('ready after the event is closed', 'بيجهز بعد قفل الفعالية'))
  else if (!g.openedAt) out.push(g.sentAt ? L(`sent ${when(g.sentAt)}`, `اتبعت ${when(g.sentAt)}`) : L('not sent yet', 'لسه ماتبعتش'))
  return out.join(' · ')
}

export function GuestsPanel({ eventId, cards }: { eventId?: string; cards?: boolean }) {
  useI18n()
  const { can, role } = useMyPermissions()
  const qc = useQueryClient()
  const router = useRouter()
  const desk = role !== 'TEACHER'
  const key = ['event-guests', eventId ?? 'all']
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<{ list: Guest[]; report: Report | null }>(`/api/events/guests${eventId ? `?eventId=${eventId}` : ''}`), enabled: can('events', 'update') })
  const [heat, setHeat] = useState<Heat | 'ALL'>('ALL')
  const refresh = () => qc.invalidateQueries({ queryKey: ['event-guests'] })
  const act = useMutation({
    mutationFn: ({ id, ...body }: { id: string; action: string; note?: string | null }) => fetchApi<{ link?: string; page?: string }>(`/api/events/guests/${id}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => void refresh(),
    onError: (e: Error) => notify.error(e.message),
  })
  if (!can('events', 'update')) return null
  const list = data?.list ?? []
  const shown = list.filter((g) => heat === 'ALL' || g.heat === heat)
  const whatsapp = (g: Guest) => {
    // the window opens inside the press, so the phone does not block it
    const w = window.open('', '_blank')
    act.mutate({ id: g.id, action: 'whatsapp' }, { onSuccess: (r) => { if (w && r.link) w.location.href = r.link; else w?.close() }, onError: () => w?.close() })
  }
  // the trial form opens filled; kept in this tab only (a mobile never goes into an address)
  const trial = (g: Guest) => {
    sessionStorage.setItem('tn_trial_prefill', JSON.stringify({ childName: g.name, childDob: g.dob ?? '', parentName: g.parent?.name ?? '', phone: g.parent?.phone ?? '', campusId: g.campusId ?? '' }))
    router.push('/dashboard/trials')
  }
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); notify.success(L('The new link is copied. The old one stopped.', 'اللينك الجديد اتنسخ. القديم وقف.')) } catch { notify.success(text) } }

  return (
    <section className="space-y-3">
      {data?.report && data.report.guests > 0 && <Yield r={data.report} eventId={eventId!} onSaved={refresh} />}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'HOT', 'WARM', 'COLD', 'DONE'] as const).map((h) => (
            <button key={h} type="button" onClick={() => setHeat(h)} className={`rounded-full border px-3 py-1.5 text-xs ${heat === h ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>
              {h === 'ALL' ? L('All', 'الكل') : HEAT_TEXT()[h]} ({h === 'ALL' ? list.length : list.filter((g) => g.heat === h).length})
            </button>
          ))}
        </div>
        {cards && eventId && <a href={`/reports/event-guests/${eventId}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 bg-white px-3 text-sm"><Printer className="me-1 h-4 w-4" /> {L('Print the guest cards', 'اطبع كروت الضيوف')}</a>}
      </div>
      {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
      {!isLoading && !shown.length && <ListEmpty icon={Users} title={L('No guests here yet', 'مفيش ضيوف هنا لسه')} hint={L('After an event is closed, every child who came gets a passport page, and the families to call show here.', 'بعد ما الفعالية تتقفل، كل طفل حضر بياخد صفحة باسبور، والعيلات اللي محتاجة مكالمة بتظهر هنا.')} />}
      {shown.map((g) => (
        <article key={g.id} className={`space-y-2 rounded-2xl border p-3 ${TONE[g.heat]}`}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p><b className="text-slate-900"><bdi>{g.name}</bdi></b>{g.age != null && <span className="text-sm text-slate-500"> · {L(`${g.age} years`, `${g.age} سنة`)}</span>}{g.kind === 'THANKS' && <span className="text-xs text-slate-500"> · {L('our student (a thank-you page)', 'طالب عندنا (صفحة شكر)')}</span>}</p>
              {g.parent && <p className="text-sm text-slate-600">{g.parent.name} · <a href={`tel:${g.parent.phone}`} dir="ltr" className="text-indigo-700">{g.parent.phone}</a></p>}
              {!eventId && <p className="text-xs text-slate-500">{L(g.event.en, g.event.ar)}</p>}
              <p className="mt-1 text-sm text-slate-700">{story(g)}</p>
              {g.code && <p className="text-xs text-slate-500">{L('Discount code', 'كود الخصم')}: <b dir="ltr">{g.code}</b></p>}
              {g.followedAt && <p className="text-xs text-emerald-700">✓ {L(`Called ${when(g.followedAt)}`, `اتكلّموا ${when(g.followedAt)}`)}{g.followNote ? `: ${g.followNote}` : ''}</p>}
            </div>
            {g.kind === 'GUEST' && <StatusPill status={g.registered ? 'ACTIVE' : g.heat === 'HOT' ? 'PENDING' : 'DONE'}>{g.registered ? L('Registered', 'سجّل') : HEAT_TEXT()[g.heat]}</StatusPill>}
          </div>
          {desk && g.ready && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={act.isPending} variant={g.sentAt ? 'outline' : 'default'} onClick={() => whatsapp(g)}><MessageCircle className="me-1 h-4 w-4" /> {g.sentAt ? L('WhatsApp', 'واتساب') : L('Send the passport', 'ابعت الباسبور')}</Button>
              {g.kind === 'GUEST' && !g.registered && <Button size="sm" variant={g.heat === 'HOT' ? 'default' : 'outline'} disabled={act.isPending} onClick={async () => { const note = await askText(L('What did the family say? (you may leave it empty)', 'العيلة قالت إيه؟ (ممكن تسيبها فاضية)')); if (note !== null) act.mutate({ id: g.id, action: 'called', note }) }}><PhoneCall className="me-1 h-4 w-4" /> {L('We called them', 'كلّمناهم')}</Button>}
              {g.kind === 'GUEST' && !g.registered && g.parent && can('trial_lessons', 'create') && <Button size="sm" variant="outline" onClick={() => trial(g)}><FlaskConical className="me-1 h-4 w-4" /> {L('Book the trial', 'احجز التجربة')}</Button>}
              {g.studentId && g.registered && !g.converted && g.kind === 'GUEST' && <Button size="sm" disabled={act.isPending} onClick={async () => { if (await ask(L(`Is ${g.name} the same child who registered? The stamp, the certificate and the photos of the event go to the student's passport.`, `${g.name} هو نفس الطفل اللي سجّل؟ ختم الفعالية والشهادة والصور هيتنقلوا لباسبور الطالب.`))) act.mutate({ id: g.id, action: 'convert' }, { onSuccess: () => notify.success(L('Moved to the student', 'اتنقلوا للطالب')) }) }}><GraduationCap className="me-1 h-4 w-4" /> {L('Move the stamp to the student', 'انقل الختم للطالب')}</Button>}
              <Button size="sm" variant="ghost" disabled={act.isPending} onClick={async () => { if (await ask(L('Make a new link? The old one stops at once (use it when the link went to a wrong number).', 'تعمل لينك جديد؟ القديم هيقف فورًا (استخدمها لو اللينك راح لرقم غلط).'))) act.mutate({ id: g.id, action: 'link' }, { onSuccess: (r) => { if (r.page) void copy(r.page) } }) }}><Link2 className="me-1 h-4 w-4" /> {L('New link', 'لينك جديد')}</Button>
            </div>
          )}
        </article>
      ))}
    </section>
  )
}

function Yield({ r, eventId, onSaved }: { r: Report; eventId: string; onSaved: () => void }) {
  const steps: [string, number][] = [[L('Guests', 'ضيوف'), r.guests], [L('Opened', 'فتحوا'), r.opened], [L('Started the gift', 'بدأوا الهدية'), r.started], [L('Finished it', 'خلّصوها'), r.done], [L('Registered', 'سجّلوا'), r.registered]]
  const edit = async () => {
    const v = await askText(L('What did the event cost in all? (EGP — materials, place, team)', 'الفعالية كلّفت كام كلها؟ (جنيه — خامات ومكان وفريق)'))
    if (v === null || !v.trim()) return
    const cost = Number(v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/,/g, ''))
    if (!Number.isFinite(cost) || cost < 0) return notify.error(L('Write a number', 'اكتب رقم'))
    try { await fetchApi(`/api/events/${eventId}/guests`, { method: 'PUT', body: JSON.stringify({ cost }) }); onSaved() } catch (e) { notify.error((e as Error).message) }
  }
  return (
    <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3">
      <p className="text-sm font-semibold text-indigo-950">{L(`This event brought ${r.registered} students and ${money(r.money)}, and cost ${money(r.cost)}`, `الفعالية دي جابت ${r.registered} طالب و${money(r.money)}، وكلّفت ${money(r.cost)}`)}</p>
      <div className="grid grid-cols-5 gap-1 text-center">
        {steps.map(([t, n]) => <div key={t} className="rounded-xl bg-white p-1.5"><p className="text-lg font-bold text-slate-900">{n}</p><p className="text-[11px] leading-tight text-slate-600">{t}</p></div>)}
      </div>
      <p className="text-xs text-slate-600">
        {r.costFrom === 'TYPED' ? L('The cost was typed by the team.', 'التكلفة مكتوبة بإيد الفريق.') : r.costFrom === 'TEMPLATE' ? L('The cost is an estimate from the template.', 'التكلفة تقدير من القالب.') : r.costFrom === 'REAL' ? L('The cost is the expenses tied to the event and the team pay.', 'التكلفة هي المصاريف المربوطة بالفعالية وأجر الفريق.') : L('The cost is the team pay only.', 'التكلفة هي أجر الفريق بس.')}{' '}
        <button type="button" onClick={() => void edit()} className="min-h-8 font-semibold text-indigo-700 underline">{L('Write the real cost', 'اكتب التكلفة الحقيقية')}</button>
        {r.friends > 0 && <> · {L(`${r.friends} friends came through these children`, `${r.friends} صحاب جم عن طريق الأطفال دول`)}</>}
      </p>
    </div>
  )
}

interface Sign { timestamp: number; signature: string; cloudName: string; apiKey: string; folder: string; allowedFormats: string; type: string }
export interface ChildNote { note: string | null; projectUrl: string | null; hasVideo: boolean; photos: number; photosAllowed: boolean }

/** The instructor's part for one child: a sentence, a short video (10–15 s), his photos, a project link. */
export function ChildNoteDialog({ eventId, attendeeId, name, initial, onClose, onSaved }: { eventId: string; attendeeId: string; name: string; initial: ChildNote; onClose: () => void; onSaved: () => void }) {
  useI18n()
  const url = `/api/events/${eventId}/guests/${attendeeId}`
  const [note, setNote] = useState(initial.note ?? '')
  const [project, setProject] = useState(initial.projectUrl ?? '')
  const [has, setHas] = useState({ video: initial.hasVideo, photos: initial.photos })
  const [busy, setBusy] = useState('')
  const upload = async (file: File) => {
    const s = await fetchApi<Sign>(url)
    const fd = new FormData()
    for (const [k, v] of Object.entries({ api_key: s.apiKey, timestamp: String(s.timestamp), signature: s.signature, folder: s.folder, allowed_formats: s.allowedFormats, type: s.type })) fd.append(k, v)
    fd.append('file', file)
    const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/auto/upload`, { method: 'POST', body: fd })
    const j = await res.json()
    if (!res.ok) throw new Error(j?.error?.message || L('Upload failed', 'الرفع مانفعش'))
    return { publicId: j.public_id, resourceType: j.resource_type, format: j.format, bytes: j.bytes, duration: j.duration ?? null }
  }
  const put = (body: unknown) => fetchApi<{ photos: number }>(url, { method: 'PUT', body: JSON.stringify(body) })
  const run = async (what: string, fn: () => Promise<unknown>) => { setBusy(what); try { await fn(); onSaved() } catch (e) { notify.error((e as Error).message) } finally { setBusy('') } }
  const pickVideo = (f?: File) => f && run('video', async () => { await put({ video: await upload(f) }); setHas((h) => ({ ...h, video: true })) })
  const pickPhotos = (files: FileList | null) => files?.length && run('photo', async () => { for (const f of [...files].slice(0, 6)) { const r = await put({ addPhoto: await upload(f) }); setHas((h) => ({ ...h, photos: r.photos })) } })
  const save = () => run('save', async () => { await put({ note, projectUrl: project }); notify.success(L('Saved', 'اتحفظ')); onClose() })
  const file = 'flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-800'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>{L(`For ${name}'s passport`, `لباسبور ${name}`)}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('A sentence to the child', 'جملة للطفل')}
            <Textarea rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('You finished the robot before everybody. Well done!', 'خلّصت الروبوت قبل الكل. برافو عليك!')} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className={file}>{busy === 'video' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />} {has.video ? L('Change the video', 'غيّر الفيديو') : L('Your video to him', 'فيديو منك ليه')}<input type="file" accept="video/*" capture="user" className="hidden" disabled={!!busy} onChange={(e) => void pickVideo(e.target.files?.[0])} /></label>
            {initial.photosAllowed
              ? <label className={file}>{busy === 'photo' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />} {L(`His photos (${has.photos}/6)`, `صوره (${has.photos}/6)`)}<input type="file" accept="image/*" multiple className="hidden" disabled={!!busy || has.photos >= 6} onChange={(e) => void pickPhotos(e.target.files)} /></label>
              : <p className="rounded-xl bg-amber-50 p-2 text-center text-xs font-semibold text-amber-900">{L('No photos: the family did not agree', 'من غير صور: العيلة ماوافقتش على التصوير')}</p>}
          </div>
          <p className="text-xs text-slate-500">{L('The video: 10–15 seconds, 30 at most. Photos of this child alone.', 'الفيديو: 10 لـ 15 ثانية، و30 بالكتير. الصور للطفل ده لوحده.')}</p>
          {has.photos > 0 && <button type="button" disabled={!!busy} className="text-xs font-semibold text-rose-700 underline" onClick={() => void run('photo', async () => { await put({ removePhotos: true }); setHas((h) => ({ ...h, photos: 0 })) })}>{L('Remove all his photos', 'شيل كل صوره')}</button>}
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('A link to his project (optional)', 'لينك مشروعه (اختياري)')}<Input dir="ltr" value={project} onChange={(e) => setProject(e.target.value)} placeholder="https://scratch.mit.edu/…" /></label>
        </div>
        <div className="mt-3 flex justify-end gap-2"><Button variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button><Button disabled={!!busy} onClick={() => void save()}>{busy === 'save' && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button></div>
      </DialogContent>
    </Dialog>
  )
}
