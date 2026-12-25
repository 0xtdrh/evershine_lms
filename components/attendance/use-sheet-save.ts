'use client'
/** 2-هـ (S2785): both attendance screens save through this: no internet → the sheet is kept on this phone. Returns null when it was kept. */
import { useSession } from 'next-auth/react'
import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError, fetchApi } from '@/lib/api-client'
import { cairoToday } from '@/lib/dates/cairo'
import { drop, keep } from '@/lib/attendance/offline'
import { L } from '@/lib/i18n/client'

export function useSheetSave() {
  const uid = useSession().data?.user?.id ?? ''
  return async (i: { classSectionId: string; date: string; label: string; seen?: Record<string, string | null>; records: unknown[] }) => {
    const plain = { classSectionId: i.classSectionId, attendanceDate: i.date, records: i.records }
    const hold = () => {
      if (uid && keep({ uid, classSectionId: i.classSectionId, date: i.date, label: i.label, at: Date.now(), body: JSON.stringify({ ...plain, seen: i.seen }) })) return null
      throw new Error(L('No internet, and this phone cannot keep the attendance. Do not close the screen.', 'مفيش نت، والموبايل مش قادر يحفظ الحضور. ماتقفلش الشاشة.'))
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) return hold()
    try {
      const r = await fetchApi<unknown>('/api/enrollment-attendance', { method: 'POST', body: JSON.stringify(plain) })
      if (uid) drop({ uid, classSectionId: i.classSectionId, date: i.date }) // an older kept copy never overwrites what was just saved
      return r ?? true
    } catch (e) { if (e instanceof ApiError && e.status === 0) return hold(); throw e }
  }
}
/** The sheets of today's groups are loaded once while there is internet: the next group opens even if it goes away. */
export function useSheetsAhead(prefix: string, groupIds: string[], url: (id: string, day: string) => string, keyOf: (id: string, day: string) => unknown[]) {
  const qc = useQueryClient(), ids = groupIds.slice(0, 6).join()
  useEffect(() => {
    if (!ids || !navigator.onLine) return
    const day = cairoToday(), t = setTimeout(() => { for (const id of ids.split(',')) void qc.prefetchQuery({ queryKey: [prefix, ...keyOf(id, day)], queryFn: () => fetchApi(url(id, day)), staleTime: 60_000, gcTime: 4 * 3_600_000 }) }, 3000)
    return () => clearTimeout(t)
  }, [ids, prefix, qc]) // eslint-disable-line react-hooks/exhaustive-deps
}
