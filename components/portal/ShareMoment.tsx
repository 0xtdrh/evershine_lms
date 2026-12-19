'use client'

/**
 * S1291: «Send it to a friend» — a small WhatsApp button under a nice moment (certificate, stamp, project, month card). Shown
 * only to a signed-in parent (the referral API answers parents only); the message carries the family's referral link.
 */
import { useQuery } from '@tanstack/react-query'
import { MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { momentText, type Moment } from '@/lib/referrals/moments'

export function ShareMoment({ moment, child, what, className = '' }: { moment: Moment; child: string; what?: string | null; className?: string }) {
  const { locale } = useI18n()
  const { data, isError } = useQuery({ queryKey: ['my-referral'], queryFn: () => fetchApi<{ code: string | null }>('/api/referrals/mine'), retry: false, staleTime: 300_000 })
  if (isError || !data) return null
  const text = momentText(moment, { child, what, code: data.code, origin: typeof window !== 'undefined' ? window.location.origin : '' }, locale === 'ar')
  return (
    <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" data-testid="share-moment"
      className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 text-sm font-semibold text-emerald-700 ${className}`}>
      <MessageCircle className="h-4 w-4" />{L('Send it to a friend', 'ابعتها لصاحبك')}
    </a>
  )
}
