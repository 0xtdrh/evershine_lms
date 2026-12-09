'use client'

/**
 * 2026-10-19 the digital ID card in the portal (student: own card on the learning page). 9/12: the phone card
 * (PhoneCard.tsx) instead of the printed one shrunk; «اعرضه كبير» opens it full screen. Hidden when switched off.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { PhoneCard, PhoneCardViewer, type PhoneCardData } from './PhoneCard'

export function PortalIdCard({ studentId }: { studentId?: string }) {
  useI18n()
  const [big, setBig] = useState(false)
  const { data } = useQuery({
    queryKey: ['portal-id-card', studentId ?? 'me'],
    queryFn: () => fetchApi<PhoneCardData | null>(`/api/cards/portal${studentId ? `?studentId=${studentId}` : ''}`),
    staleTime: 60_000,
  })
  if (!data) return null
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-slate-900">{L('ID card', 'الكارنيه')}</h3>
        <button type="button" onClick={() => setBig(true)} className="min-h-10 rounded-lg px-2 text-sm font-semibold text-sky-700" data-testid="id-card-big">{L('Show it big', 'اعرضه كبير')}</button>
      </div>
      <div className="mx-auto max-w-sm"><PhoneCard c={data} origin={origin} live={false} /></div>
      {big && <PhoneCardViewer kids={null} onClose={() => setBig(false)} />}
    </section>
  )
}
