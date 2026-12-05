'use client'

/**
 * S326 (screens, owner 5/12): «Undo» instead of «are you sure?» for things that are easy to take back (a task, a template, a
 * question…). The row disappears at once and a message offers «تراجع» for a few seconds; only then is the server asked.
 * Leaving the page (or closing it) sends what is waiting straight away, so nothing is lost. Money, people, closing a month
 * and anything final keep the confirmation window (components/ui/confirm-dialog.tsx).
 *   const undo = useUndo()
 *   rows.filter((r) => !undo.hidden(r.id))
 *   undo.run(r.id, L('Task deleted', 'المهمة اتمسحت'), () => del.mutateAsync(r.id))
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

export const UNDO_MS = 6000

export function useUndo(delay = UNDO_MS) {
  const [hiddenIds, setHiddenIds] = useState<ReadonlySet<string>>(new Set())
  const pending = useRef(new Map<string, { timer: number; fire: () => void }>())
  const show = useCallback((id: string, on: boolean) => setHiddenIds((s) => {
    const n = new Set(s)
    if (on) n.add(id)
    else n.delete(id)
    return n
  }), [])

  const run = useCallback((id: string, message: string, action: () => Promise<unknown>) => {
    pending.current.get(id)?.fire() // the same row twice: send the first now
    show(id, true)
    const fire = () => {
      const p = pending.current.get(id)
      if (!p) return
      window.clearTimeout(p.timer)
      pending.current.delete(id)
      action().catch((e: unknown) => {
        show(id, false)
        notify.error(e instanceof Error ? e.message : L('Not done', 'ماتعملش'))
      })
    }
    const timer = window.setTimeout(fire, delay)
    pending.current.set(id, { timer, fire })
    toast(message, {
      duration: delay,
      action: {
        label: L('Undo', 'تراجع'),
        onClick: () => {
          const p = pending.current.get(id)
          if (!p) return
          window.clearTimeout(p.timer)
          pending.current.delete(id)
          show(id, false)
        },
      },
    })
  }, [delay, show])

  // leaving the screen / closing the tab: send what is waiting now (the person already chose it)
  useEffect(() => {
    const map = pending.current
    const flush = () => { for (const p of [...map.values()]) p.fire() }
    window.addEventListener('pagehide', flush)
    return () => { window.removeEventListener('pagehide', flush); flush() }
  }, [])

  return { run, hidden: (id: string) => hiddenIds.has(id) }
}
