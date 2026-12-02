'use client'

/**
 * S144 «Safe community» (owner 2/12): one community for all TechNova + one per track + one per place.
 * Students: projects, questions (the instructor or a classmate answers), challenges — all waits for the instructor first.
 * Parents: read their children's communities, see everything their child wrote, close the community for a child.
 * Instructors / managers: review, answer, challenges + winners, reports, settings.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PostCard, type Post } from '@/components/community/PostCard'
import { Composer } from '@/components/community/Composer'
import { ReviewQueue } from '@/components/community/ReviewQueue'
import { Challenges } from '@/components/community/Challenges'

interface Feed {
  posts: Post[]; blocked: boolean; scopes: { key: string; type: string; name: string }[]; who: 'STUDENT' | 'PARENT' | 'STAFF' | 'NONE'
  enabled: boolean; noMarketing: boolean; moderator: boolean; manager: boolean; canCreateChallenges: boolean
}
interface Kid { id: string; name: string; blocked: boolean; posts: { id: string; kind: string; title: string; status: string }[]; replies: { id: string; body: string; status: string }[] }
const STATE: Record<string, [string, string]> = { PENDING: ['waiting', 'مستني'], APPROVED: ['shared', 'اتنشر'], REJECTED: ['not shared', 'مااتنشرش'], HIDDEN: ['hidden', 'مخفي'] }
const SCOPE_ICON: Record<string, string> = { COMPANY: '🌍', TRACK: '🧭', PLACE: '🏫' }

function FamilyPanel() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['community-family'], queryFn: () => fetchApi<Kid[]>('/api/community/family') })
  const toggle = useMutation({
    mutationFn: (v: { studentId: string; blocked: boolean }) => fetchApi('/api/community/family', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: (_r, v) => { notify.success(v.blocked ? L('Closed for your child', 'اتقفل لابنك') : L('Open again', 'اتفتح تاني')); qc.invalidateQueries({ queryKey: ['community-family'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  return (
    <section className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm">
      <h2 className="font-bold text-indigo-900">👨‍👩‍👧 {L('Your children in the community', 'أولادك في المجتمع')}</h2>
      {data.map((k) => (
        <div key={k.id} className="space-y-1 rounded-xl bg-white p-2">
          <div className="flex items-center justify-between gap-2">
            <b>{k.name}</b>
            <button type="button" disabled={toggle.isPending} onClick={() => toggle.mutate({ studentId: k.id, blocked: !k.blocked })} className={`min-h-9 rounded-full px-3 text-xs font-semibold ${k.blocked ? 'bg-emerald-600 text-white' : 'border border-rose-200 text-rose-700'}`}>{k.blocked ? L('Open it again', 'افتحه تاني') : L('Close the community for him', 'اقفل المجتمع له')}</button>
          </div>
          {k.blocked && <p className="text-xs text-rose-700">{L('Closed: your child cannot open or write in the community.', 'مقفول: ابنك مايقدرش يفتح المجتمع ولا يكتب فيه.')}</p>}
          {!k.posts.length && !k.replies.length ? <p className="text-xs text-slate-400">{L('Nothing written yet.', 'لسه ماكتبش حاجة.')}</p> : (
            <ul className="space-y-0.5 text-xs text-slate-600">
              {k.posts.slice(0, 5).map((p) => <li key={p.id}>• {p.title} — {L(STATE[p.status]?.[0] ?? p.status, STATE[p.status]?.[1] ?? p.status)}</li>)}
              {k.replies.slice(0, 3).map((r) => <li key={r.id}>↳ {r.body.slice(0, 60)} — {L(STATE[r.status]?.[0] ?? r.status, STATE[r.status]?.[1] ?? r.status)}</li>)}
            </ul>
          )}
        </div>
      ))}
    </section>
  )
}

function SettingsPanel() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['community-settings'], queryFn: () => fetchApi<{ enabled: boolean; repliesNeedApproval: boolean; postsPerDay: number; repliesPerDay: number }>('/api/community/settings') })
  const [s, setS] = useState<typeof data | null>(null)
  const v = s ?? data
  const save = useMutation({
    mutationFn: () => fetchApi('/api/community/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setS(null); qc.invalidateQueries({ queryKey: ['community-settings'] }); qc.invalidateQueries({ queryKey: ['community'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!v) return null
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={v.enabled} onChange={(e) => setS({ ...v, enabled: e.target.checked })} />{L('The community is open for students and parents', 'المجتمع مفتوح للطلاب وأولياء الأمور')}</label>
      <label className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={v.repliesNeedApproval} onChange={(e) => setS({ ...v, repliesNeedApproval: e.target.checked })} />{L('A student’s reply waits for review (instructor or secretary) before it shows', 'رد الطالب بيستنى المراجعة (المدرب أو السكرتيرة) قبل ما يظهر')}</label>
      <label className="flex items-center gap-2">{L('Posts a day per student', 'منشورات في اليوم لكل طالب')}<Input type="number" min={1} max={50} className="h-9 w-20" value={v.postsPerDay} onChange={(e) => setS({ ...v, postsPerDay: Number(e.target.value) || 5 })} /></label>
      <label className="flex items-center gap-2">{L('Replies a day per student', 'ردود في اليوم لكل طالب')}<Input type="number" min={1} max={200} className="h-9 w-20" value={v.repliesPerDay} onChange={(e) => setS({ ...v, repliesPerDay: Number(e.target.value) || 20 })} /></label>
      <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-500">🛡️ {L('Always on: no private messages, first name + first letter only, projects and questions wait for the instructor or the secretary, no phone numbers / e-mails / outside links, «report» on everything.', 'شغالين دايمًا: مفيش رسايل خاصة، الاسم الأول + أول حرف بس، المشاريع والأسئلة بتستنى المدرب أو السكرتيرة، من غير أرقام تليفونات ولا إيميلات ولا لينكات بره، و«بلّغ» على كل حاجة.')}</p>
      <Button size="sm" disabled={!s || save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
    </div>
  )
}

export default function CommunityPage() {
  useI18n()
  const [tab, setTab] = useUrlTab()
  const [scope, setScope] = useState('')
  const [writing, setWriting] = useState<'PROJECT' | 'QUESTION' | null>(null)
  const t = tab ?? 'projects'
  const kind = t === 'questions' ? 'QUESTION' : null
  const qs = `${scope ? `scope=${encodeURIComponent(scope)}` : ''}${kind ? `&kind=${kind}` : ''}`
  const { data, isLoading, refetch } = useQuery({ queryKey: ['community', 'feed', scope, kind], queryFn: () => fetchApi<Feed>(`/api/community?${qs}`), enabled: t === 'projects' || t === 'questions' || !tab })
  const meta = useQuery({ queryKey: ['community', 'meta'], queryFn: () => fetchApi<Feed>('/api/community?kind=NONE') })
  const m = data ?? meta.data
  if (!m) return meta.error ? <p className="py-10 text-center text-sm text-slate-500">{(meta.error as Error).message}</p> : <PageSkeleton variant="list" rows={5} />
  const current = scope || m.scopes[0]?.key || 'COMPANY'
  const tabs: [string, string][] = [
    ['projects', L('Projects', 'المشاريع')], ['questions', L('Ask', 'اسأل')], ['challenges', L('Challenges', 'التحديات')],
    ...(m.moderator ? [['review', L('To review', 'للمراجعة')] as [string, string]] : []),
    ...(m.manager ? [['settings', L('Settings', 'الإعدادات')] as [string, string]] : []),
  ]
  const feedPosts = (data?.posts ?? []).filter((p) => (t === 'questions' ? p.kind === 'QUESTION' : p.kind !== 'QUESTION'))
  const student = m.who === 'STUDENT'
  const mayWriteHere = student && !(m.noMarketing && current === 'COMPANY')

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div>
        <h1 className="text-xl font-bold text-slate-900">🌟 {L('TechNova community', 'مجتمع TechNova')}</h1>
        <p className="text-sm text-slate-500">{L('Projects, questions and challenges from TechNova kids — safe: the instructor or the branch reads everything first.', 'مشاريع وأسئلة وتحديات أطفال TechNova — بأمان: المدرب أو الفرع بيقرا كل حاجة الأول.')}</p>
      </div>
      {m.who === 'PARENT' && <FamilyPanel />}
      {m.blocked ? <p className="rounded-2xl bg-slate-100 p-4 text-center text-sm text-slate-600">{L('Your parent closed the community for you for now.', 'ولي أمرك قفل المجتمع ليك دلوقتي.')}</p> : !m.enabled && m.who !== 'STAFF' ? <p className="rounded-2xl bg-slate-100 p-4 text-center text-sm text-slate-600">{L('The community is closed now.', 'المجتمع مقفول دلوقتي.')}</p> : (
        <>
          <div className="-mx-1 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-semibold">
            {tabs.map(([k, label]) => <button key={k} type="button" onClick={() => { setTab(k); setWriting(null) }} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 ${t === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
          </div>
          {(t === 'projects' || t === 'questions') && (
            <>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
                {m.scopes.map((s) => <button key={s.key} type="button" onClick={() => setScope(s.key)} className={`min-h-9 shrink-0 rounded-full border px-3 text-xs font-semibold ${current === s.key ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{SCOPE_ICON[s.type]} {s.type === 'COMPANY' ? L('All TechNova', 'TechNova كلها') : s.name}</button>)}
              </div>
              {mayWriteHere && (writing ? <Composer kind={writing} scope={current} onDone={() => { setWriting(null); refetch() }} /> : (
                <Button className="w-full sm:w-auto" onClick={() => setWriting(t === 'questions' ? 'QUESTION' : 'PROJECT')}>{t === 'questions' ? L('+ Ask the instructors', '+ اسأل المدربين') : L('+ Share a project', '+ شارك مشروع')}</Button>
              ))}
              {student && m.noMarketing && current === 'COMPANY' && <p className="text-xs text-slate-500">{L('You can share in your track and branch communities.', 'تقدر تشارك في مجتمع المسار والفرع بتوعك.')}</p>}
              {isLoading ? <PageSkeleton variant="list" rows={4} title={false} /> : !feedPosts.length ? <p className="py-8 text-center text-sm text-slate-500">{t === 'questions' ? L('No questions yet — be the first!', 'لسه مفيش أسئلة — اسأل إنت الأول!') : L('No projects yet — share yours!', 'لسه مفيش مشاريع — شارك مشروعك!')}</p> : (
                <div className="space-y-2 tn-stagger">{feedPosts.map((p) => <PostCard key={p.id} p={p} canReact={m.who === 'STUDENT' || m.who === 'STAFF'} queryKey={['community']} />)}</div>
              )}
            </>
          )}
          {t === 'challenges' && <Challenges who={m.who} scopes={m.scopes.map((s) => ({ key: s.key, name: s.type === 'COMPANY' ? L('All TechNova', 'TechNova كلها') : s.name }))} canCreate={m.canCreateChallenges} />}
          {t === 'review' && m.moderator && <ReviewQueue />}
          {t === 'settings' && m.manager && <SettingsPanel />}
        </>
      )}
    </div>
  )
}
