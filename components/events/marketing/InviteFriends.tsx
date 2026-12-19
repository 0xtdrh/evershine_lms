'use client'

/** S1273 + S1277: a booked family (or an ambassador) invites its friends — a card with its name and code, a ready message, its own link. */
import { useQuery } from '@tanstack/react-query'
import { Copy, Loader2, MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { familyKit } from '@/lib/events/marketing'
import { agesAr, agesEn, textFor } from '@/lib/events/marketing-rules'
import { KIND_ICON } from '../labels'
import { Designs } from './PostPart'

export function InviteFriends({ eventId, child, onClose }: { eventId: string; child: string | null; onClose: () => void }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const { data: k, error } = useQuery({ queryKey: ['event-share', eventId], queryFn: () => fetchApi<Awaited<ReturnType<typeof familyKit>>>(`/api/guardian-portal/events/share/${eventId}`), retry: false })
  const first = child?.trim().split(/\s+/)[0]
  const url = k ? `${window.location.origin}${k.path}` : ''
  const offer = k?.friendPct ? L(`${k.friendPct}% off for a new friend`, `خصم ${k.friendPct}% للصاحب الجديد`) : null
  const line = first ? L(`${first} invites you! 🎉`, `${first} عازمك! 🎉`) : L('You are invited! 🎉', 'إنت معزوم! 🎉')
  const text = k ? `${line}\n${offer ? `🎁 ${offer}\n` : ''}${textFor(ar ? 'PARENTS' : 'TOURISTS', 'short', { ...k.facts, early: null }, url, { ar: k.headline.ar ?? undefined, en: k.headline.en ?? undefined })}` : ''
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{L('Invite your friends', 'اعزموا أصحابكم')}</DialogTitle></DialogHeader>
        {error && <p className="text-sm text-rose-700">{(error as Error).message}</p>}
        {!k && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
        {k && (
          <div className="space-y-3">
            {offer && <p className="rounded-xl bg-amber-50 p-2 text-center text-sm font-semibold text-amber-900">🎁 {offer}</p>}
            <div className="grid grid-cols-2 gap-2">
              <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white"><MessageCircle className="me-2 h-4 w-4" /> {L('Send on WhatsApp', 'ابعت واتساب')}</a>
              <Button variant="outline" className="min-h-11" onClick={() => navigator.clipboard?.writeText(url).then(() => notify.success(L('Your link is copied', 'اللينك بتاعكم اتنسخ')))}><Copy className="me-2 h-4 w-4" /> {L('Copy my link', 'انسخ اللينك')}</Button>
            </div>
            <Designs name="technova-invitation" rtl={ar} shapes={['STORY', 'SQUARE']} d={{
              kind: k.facts.kind, icon: KIND_ICON[k.facts.kind] ?? '✨', headline: ar ? k.headline.ar || k.facts.titleAr : k.headline.en || k.facts.titleEn, when: ar ? k.facts.whenAr : k.facts.whenEn, place: ar ? k.facts.placeAr : k.facts.placeEn,
              ages: ar ? agesAr(k.facts) : agesEn(k.facts), ribbon: k.facts.seats ? (ar ? k.facts.seats.ar : k.facts.seats.en) : null, call: L('Scan to book', 'امسح واحجز'), link: url, photo: k.photo ? `/api/public/events/${k.slug}/photo/0` : null,
              invite: { line, code: k.code, offer },
            }} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
