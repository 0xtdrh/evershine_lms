'use client'

/**
 * «أولادي» tab «ملفه» (owner 9/12): school, how the child signs in, and the ID card behind «اعرضه» (S614) — the phone
 * card (components/cards/PhoneCard.tsx, 9/12): full screen, white, swipe between the children.
 */

import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { SchoolPicker } from '@/components/schools/SchoolPicker'
import { PhoneCardViewer } from '@/components/cards/PhoneCard'
import { ChildLogin } from '@/components/portal/ChildLogin'
import { HealthNoteForm } from '@/components/portal/HealthNote'
import { PickupFamily } from '@/components/portal/PickupFamily'
import Link from 'next/link'
import { ChildAlbum } from '@/components/albums/ChildAlbum'
import { Award, Baby, Camera, FileText, IdCard, MessageSquarePlus, School, Wallet, HeartPulse } from 'lucide-react'
import { paperHref } from '@/lib/student-papers/client'
import type { ChildKid } from './ChildCard'

type Paper = { id: string; studentId: string; kind: string; kindAr: string; title: string; createdAt: string }
type Person = { key: string; studentId: string | null; firstName: string; username?: string | null }
const row = 'flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-start text-sm'

export function ProfileTab({ k, kids }: { k: ChildKid; kids: ChildKid[] }) {
  const qc = useQueryClient()
  const [school, setSchool] = useState(false)
  const [card, setCard] = useState(false)
  const [pickup, setPickup] = useState(false)
  const [papersOpen, setPapersOpen] = useState(false)
  const [album, setAlbum] = useState(false)
  const [health, setHealth] = useState(false)
  // the parent home's status line «waiting for you / picked up» opens the pickup list here (?open=pickup)
  useEffect(() => { const o = new URLSearchParams(window.location.search).get('open'); if (o === 'pickup') setPickup(true); if (o === 'papers') setPapersOpen(true); if (o === 'album') setAlbum(true) }, [])
  const { data: fam } = useQuery({ queryKey: ['family'], queryFn: () => fetchApi<{ account: { selfAccount: boolean }; people: Person[] }>('/api/guardian-portal/family'), retry: false })
  const me = fam?.people.find((p) => p.studentId === k.id)
  // NG25: papers the office shows to the family (signed contract, enrolment letter…)
  const { data: allPapers } = useQuery({ queryKey: ['family-papers'], queryFn: () => fetchApi<Paper[]>('/api/guardian-portal/papers'), retry: false })
  const papers = (allPapers ?? []).filter((p) => p.studentId === k.id)
  return (
    <div className="space-y-3">
      <button type="button" onClick={() => setSchool(true)} className={row}>
        <span className="flex min-w-0 items-center gap-2 text-slate-700"><School className="h-4 w-4 shrink-0 text-sky-700" aria-hidden />
          {k.school ? <span className="truncate"><span className="text-slate-500">{L('School:', 'المدرسة:')}</span> <b>{k.school}</b>{k.schoolGrade ? ` · ${k.schoolGrade}` : ''}</span> : L('Which school?', 'في مدرسة إيه؟')}</span>
        <span className="shrink-0 text-xs font-semibold text-sky-700">{k.school ? L('Change', 'غيّر') : L('Choose', 'اختار')}</span>
      </button>
      {papers.length > 0 && (
        <button type="button" onClick={() => setPapersOpen(true)} className={row} data-testid="open-papers">
          <span className="flex items-center gap-2 text-slate-700"><FileText className="h-4 w-4 text-sky-700" aria-hidden />{L('Papers', 'الأوراق')} <span className="rounded-full bg-sky-50 px-2 text-xs font-semibold text-sky-700">{papers.length}</span></span>
          <span className="text-xs font-semibold text-sky-700">{L('Open', 'افتحها')}</span>
        </button>
      )}
      {k.areas.media && (
        <button type="button" onClick={() => setAlbum(true)} className={row} data-testid="open-album">
          <span className="flex items-center gap-2 text-slate-700"><Camera className="h-4 w-4 text-sky-700" aria-hidden />{L('Session photos', 'صور الحصص')}</span>
          <span className="text-xs font-semibold text-sky-700">{L('Open', 'افتح')}</span>
        </button>
      )}
      {k.areas.requests && (
        <button type="button" onClick={() => setHealth(true)} className={row} data-testid="open-health">
          <span className="flex items-center gap-2 text-slate-700"><HeartPulse className="h-4 w-4 text-rose-600" aria-hidden />{L('Allergy / health', 'الحساسية والصحة')}</span>
          <span className="text-xs font-semibold text-sky-700">{L('Edit', 'عدّل')}</span>
        </button>
      )}
      <button type="button" onClick={() => setCard(true)} className={row} data-testid="show-id-card">
        <span className="flex items-center gap-2 text-slate-700"><IdCard className="h-4 w-4 text-sky-700" aria-hidden />{L('ID card', 'الكارنيه')}</span>
        <span className="text-xs font-semibold text-sky-700">{L('Show it', 'اعرضه')}</span>
      </button>
      {k.areas.requests && (
        <button type="button" onClick={() => setPickup(true)} className={row} data-testid="open-pickup">
          <span className="flex items-center gap-2 text-slate-700"><Baby className="h-4 w-4 text-sky-700" aria-hidden />{L(k.girl ? 'Who collects her' : 'Who collects him', k.girl ? 'مين يستلمها' : 'مين يستلمه')}</span>
          <span className="text-xs font-semibold text-sky-700">{L('Edit', 'عدّل')}</span>
        </button>
      )}
      {/* S2061: the child's certificates, the family wallet and «send a request» one tap away from his file */}
      <Link href="/dashboard/certificates" className={row} data-testid="child-certificates">
        <span className="flex items-center gap-2 text-slate-700"><Award className="h-4 w-4 text-sky-700" aria-hidden />{L(`${k.firstName}'s certificates`, `شهادات ${k.firstName}`)}</span>
        <span className="text-xs font-semibold text-sky-700">{L('Open', 'افتح')}</span>
      </Link>
      {k.areas.money && (
        <Link href="/dashboard/fees#wallets" className={row} data-testid="child-wallet">
          <span className="flex items-center gap-2 text-slate-700"><Wallet className="h-4 w-4 text-sky-700" aria-hidden />{L('Wallet', 'المحفظة')}</span>
          <span className="text-xs font-semibold text-sky-700">{L('Open', 'افتح')}</span>
        </Link>
      )}
      <Link href="/dashboard/complaints?new=1" className={row} data-testid="child-request">
        <span className="flex items-center gap-2 text-slate-700"><MessageSquarePlus className="h-4 w-4 text-sky-700" aria-hidden />{L('A question or a problem?', 'عندك سؤال أو مشكلة؟')}</span>
        <span className="text-xs font-semibold text-sky-700">{L('Send it', 'ابعتها')}</span>
      </Link>
      {me?.username && !fam?.account.selfAccount && k.areas.money && k.areas.learning && k.areas.media && k.areas.requests ? <ChildLogin person={me.key} firstName={me.firstName} username={me.username} /> : null}
      <BottomSheet open={school} onClose={() => setSchool(false)} title={L(`${k.firstName}'s school`, `مدرسة ${k.firstName}`)}>
        <SchoolPicker studentId={k.id} current={k.school} grade={k.schoolGrade} staff={false} autoFocus onSaved={() => { qc.invalidateQueries({ queryKey: ['parent-home'] }); setSchool(false) }} />
      </BottomSheet>
      <BottomSheet open={papersOpen} onClose={() => setPapersOpen(false)} title={L(`${k.firstName}'s papers`, `أوراق ${k.firstName}`)}>
        <ul className="space-y-2" data-testid="family-papers">
          {papers.map((p) => (
            <li key={p.id}>
              <a href={paperHref(k.id, p.id)} target="_blank" rel="noopener" className={row} data-testid="family-paper">
                <span className="min-w-0"><span className="block truncate font-semibold text-slate-800">{p.title}</span>
                  <span className="block text-xs text-slate-500">{L(p.kind === 'SIGNED_CONTRACT' ? 'Signed contract' : p.kind === 'ISSUED' ? 'Document' : 'Paper', p.kindAr)} · {new Date(p.createdAt).toLocaleDateString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' })}</span></span>
                <span className="shrink-0 text-xs font-semibold text-sky-700">{L('Open', 'افتح')}</span>
              </a>
            </li>
          ))}
        </ul>
      </BottomSheet>
      <BottomSheet open={album} onClose={() => setAlbum(false)} title={L(`Photos of ${k.firstName}`, `صور ${k.firstName}`)} wide>
        {album && <ChildAlbum studentId={k.id} firstName={k.firstName} />}
      </BottomSheet>
      <BottomSheet open={health} onClose={() => setHealth(false)} title={L(`${k.firstName}: allergy / health`, `${k.firstName}: الحساسية والصحة`)}>
        {health && <HealthNoteForm person={`s:${k.id}`} onSaved={() => setHealth(false)} />}
      </BottomSheet>
      <BottomSheet open={pickup} onClose={() => setPickup(false)} title={L(`Who collects ${k.firstName}`, `مين يستلم ${k.firstName}`)}>
        {pickup && <PickupFamily studentId={k.id} firstName={k.firstName} girl={k.girl} />}
      </BottomSheet>
      {card && <PhoneCardViewer kids={kids.map((c) => ({ id: c.id, firstName: c.firstName, canAct: c.areas.requests }))} start={k.id} onClose={() => setCard(false)} />}
    </div>
  )
}
