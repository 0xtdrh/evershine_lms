'use client'
/** 2-هـ (S2785): in the dashboard layout. Attendance kept on this phone (no internet) → sent when it is back; a small bar says what waits. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { ApiError, fetchApi } from '@/lib/api-client'
import { afterFailure, allKept, drop, keep, KEPT_EVENT, withoutSeen, type KeptSheet } from '@/lib/attendance/offline'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'

const dmy = (d: string) => d.split('-').reverse().slice(0, 2).join('/')
export function OfflineAttendance() {
  useI18n()
  const uid = useSession().data?.user?.id ?? '', qc = useQueryClient()
  const [rows, setRows] = useState<KeptSheet[]>([])
  const busy = useRef(false)
  const send = useCallback(async (s: KeptSheet, mine = false) => {
    try {
      await fetchApi('/api/enrollment-attendance', { method: 'POST', body: mine ? withoutSeen(s.body) : s.body })
      drop(s, s.body)
      notify.success(L(`The attendance of ${s.label} (${dmy(s.date)}) was sent`, `حضور ${s.label} (${dmy(s.date)}) اتبعت`))
      for (const k of ['enrollment-roster', 'enrollment-roster-teacher', 'home-today-sessions', 'session-report', 'group-lessons']) void qc.invalidateQueries({ queryKey: [k] })
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0, w = afterFailure(st, e instanceof ApiError ? e.code : '')
      if (w !== 'WAIT') keep({ ...s, newer: w === 'NEWER', refused: (e as Error).message })
    }
  }, [qc])
  const flush = useCallback(async () => {
    if (!uid || busy.current || !navigator.onLine) return
    busy.current = true
    try { for (const s of allKept(uid)) if (!s.refused) await send(s) } finally { busy.current = false }
  }, [uid, send])
  useEffect(() => {
    if (!uid) return
    const read = () => setRows(allKept(uid))
    read(); void flush()
    // «online» is not always told (Wi-Fi on, no internet): look again every minute while something waits
    const t = setInterval(() => { if (allKept(uid).some((s) => !s.refused)) void flush() }, 60_000)
    window.addEventListener('online', flush); window.addEventListener(KEPT_EVENT, read)
    return () => { clearInterval(t); window.removeEventListener('online', flush); window.removeEventListener(KEPT_EVENT, read) }
  }, [uid, flush])
  if (!rows.length) return null
  return (
    <div role="status" data-testid="att-kept" className="mb-3 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
      {rows.map((s) => (
        <div key={`${s.classSectionId}${s.date}`} className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 flex-1">{s.refused ? <><b>{L(`Attendance of ${s.label} (${dmy(s.date)}) did not go`, `حضور ${s.label} (${dmy(s.date)}) ماتبعتش`)}</b>: {s.refused}</> : <>📶 {L(`Attendance of ${s.label} (${dmy(s.date)}) is kept on this phone. It is sent by itself when the internet is back.`, `حضور ${s.label} (${dmy(s.date)}) محفوظ على الموبايل، وهيتبعت لوحده لما النت يرجع.`)}</>}</span>
          {s.newer && <Button size="sm" onClick={() => void send(s, true)}>{L('Send mine', 'ابعت بتاعي')}</Button>}
          {s.refused && <Button size="sm" variant="outline" onClick={() => drop(s)}>{s.newer ? L('Keep theirs', 'سيب المسجّل') : L('Delete my copy', 'امسح نسختي')}</Button>}
        </div>
      ))}
    </div>
  )
}
