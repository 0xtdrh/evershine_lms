'use client'

/**
 * Final test 14/12: the score of an activity was sent once and the screen said «saved» whatever happened — with no net at that
 * moment the child's score was lost. Now it is sent again by itself (3 s, then 10 s); if it still does not arrive, the child sees
 * it and a button sends it again. A refusal (4xx) is shown with its reason and is not repeated.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { fetchApi, ApiError } from '@/lib/api-client'

type State = 'idle' | 'saving' | 'saved' | 'failed' | 'refused'
const WAITS = [3000, 10000]

export function useSaveScore<T>(url: string, onSaved?: (data: T) => void) {
  const [state, setState] = useState<State>('idle')
  const [why, setWhy] = useState('')
  const last = useRef<unknown>(null)
  const turn = useRef(0) // a newer score replaces the one still being retried
  const done = useRef(onSaved)
  useEffect(() => { done.current = onSaved })
  const send = useCallback(async (body: unknown) => {
    const mine = ++turn.current
    last.current = body
    setState('saving')
    for (let i = 0; ; i++) {
      try {
        const data = await fetchApi<T>(url, { method: 'POST', body: JSON.stringify(body) })
        if (mine === turn.current) { setState('saved'); done.current?.(data) }
        return
      } catch (e) {
        if (mine !== turn.current) return
        const status = e instanceof ApiError ? e.status : 0
        if (status >= 400 && status < 500 && status !== 408 && status !== 429) { setWhy((e as Error).message); setState('refused'); return }
        if (i >= WAITS.length) { setState('failed'); return }
        await new Promise((r) => setTimeout(r, WAITS[i]))
        if (mine !== turn.current) return
      }
    }
  }, [url])
  const again = useCallback(() => { if (last.current) void send(last.current) }, [send])
  return { state, why, send, again }
}

export function SaveScoreNote({ s }: { s: { state: State; why: string; again: () => void } }) {
  if (s.state === 'saving') return <span className="text-xs text-slate-500" role="status">{L('Saving your score…', 'بنسجّل درجتك…')}</span>
  if (s.state === 'saved') return <span className="text-xs font-medium text-emerald-700" role="status">{L('Saved', 'اتسجّلت')}</span>
  if (s.state === 'refused') return <span className="text-xs text-amber-700" role="status">{L('Not saved: ', 'ماتسجّلتش: ')}{s.why}</span>
  if (s.state === 'failed') return (
    <span className="inline-flex flex-wrap items-center gap-2 text-xs text-rose-700" role="alert">
      {L('Your score did not reach us (no internet?). Do not close the page.', 'درجتك ماوصلتش (النت فاصل؟). ماتقفلش الصفحة.')}
      <button type="button" className="min-h-9 rounded-lg bg-rose-600 px-3 font-semibold text-white" onClick={s.again}>{L('Send it again', 'ابعتها تاني')}</button>
    </span>
  )
  return null
}
