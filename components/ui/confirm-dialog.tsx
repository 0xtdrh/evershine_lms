'use client'

/**
 * C15 (final test, 23/11): ONE confirmation window for the whole system, instead of the browser's window.confirm().
 * The app's built-in browser (and installed mobile apps) block window.confirm, so buttons that asked first did nothing,
 * and on a phone it looked foreign. Use:  if (!(await ask(L('Delete?', 'تمسح؟')))) return
 *
 * Phone: a sheet from the bottom (buttons within thumb reach, 44 px). Desktop: a small centred window.
 * Enter = yes, Escape / tap outside = no. Mounted once in app/layout.tsx (<ConfirmHost />).
 * Words like delete / remove / cancel / stop make the yes button red. Never throws; without the host it falls back to window.confirm.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { toast } from 'sonner'

export interface AskOptions { yes?: string; no?: string; danger?: boolean; title?: string }
/** askText: a box to write in (placeholder, a starting value, at least `min` letters before «yes» works, a number box) */
export interface AskTextOptions extends AskOptions { placeholder?: string; value?: string; min?: number; number?: boolean }
interface Pending { message: string; opts: AskTextOptions; text?: boolean; resolve: (ok: boolean, text?: string) => void }

let current: Pending | null = null
let mounted = 0
const listeners = new Set<() => void>()
const emit = () => { for (const l of listeners) l() }

const DANGER = /delete|remove|cancel|stop|deactivat|suspend|withdraw|unlink|archive|reset|exclude|take .* out|امسح|تمسح|تشيل|شيل|تلغي|الغي|إلغاء|توقف|توقّف|تقفل|تسحب|تستبعد|نهائي/i

/** Asks a yes / no question in the system window. Resolves true for yes. */
export function ask(message: string, opts: AskOptions = {}): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false)
  if (!mounted) return Promise.resolve(window.confirm(message)) // safety net only (host not on the page)
  if (current) current.resolve(false) // one question at a time: a new one answers the old one with "no"
  return new Promise<boolean>((resolve) => {
    current = { message, opts, resolve }
    toast.dismiss() // S881 (12/12): on a phone the last message (bottom) covered the «yes» button of the question sheet
    emit()
  })
}

/**
 * night hunt 7/12: the same window with a box to write in — instead of the browser's window.prompt(), which the app's
 * built-in browser and installed phone apps block (the button then did nothing). Resolves the text, or null for «no».
 */
export function askText(message: string, opts: AskTextOptions = {}): Promise<string | null> {
  if (typeof window === 'undefined') return Promise.resolve(null)
  if (!mounted) return Promise.resolve(window.prompt(message, opts.value ?? ''))
  if (current) current.resolve(false)
  return new Promise<string | null>((resolve) => {
    current = { message, opts, text: true, resolve: (ok, text) => resolve(ok ? (text ?? '').trim() : null) }
    toast.dismiss() // S881: the same for a question with a text box
    emit()
  })
}

function answer(ok: boolean, text?: string) {
  const p = current
  current = null
  emit()
  p?.resolve(ok, text)
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

export function ConfirmHost() {
  const p = useSyncExternalStore(subscribe, () => current, () => null)
  const yesRef = useRef<HTMLButtonElement>(null)
  const boxRef = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const short = !!p?.text && text.trim().length < (p.opts.min ?? 0)

  useEffect(() => { mounted++; return () => { mounted--; if (current) answer(false) } }, [])
  useEffect(() => {
    if (!p) return
    setText(p.opts.value ?? '')
    // S13 (owner): a red (dangerous) question gives a short buzz on a phone that supports it (Android; iPhone ignores it)
    if ((p.opts.danger ?? DANGER.test(p.message)) && typeof navigator !== 'undefined' && 'vibrate' in navigator) { try { navigator.vibrate(40) } catch { /* ignore */ } }
    if (p.text) setTimeout(() => boxRef.current?.focus(), 30)
    else yesRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); answer(false) }
      if (e.key === 'Enter' && !(e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); yesRef.current?.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [p])

  if (!p) return null
  const ar = typeof document !== 'undefined' && document.documentElement.lang === 'ar'
  const danger = p.opts.danger ?? DANGER.test(p.message)
  const yes = p.opts.yes ?? (ar ? 'أيوه، أكّد' : 'Yes, go ahead')
  const no = p.opts.no ?? (ar ? 'لأ، رجوع' : 'No, go back')
  return (
    <div
      // S955 retest (15/12): an open window (Radix modal) turns clicks off on the rest of the page (body pointer-events: none),
      // so a question asked over it let the click fall through to the window's buttons — this layer takes its own clicks
      className="pointer-events-auto fixed inset-0 z-[200] flex items-end justify-center bg-slate-900/50 p-0 backdrop-blur-[2px] animate-in fade-in duration-150 sm:items-center sm:p-4 print:hidden"
      style={{ pointerEvents: 'auto' }}
      data-tn-ask=""
      dir={ar ? 'rtl' : 'ltr'}
      onMouseDown={(e) => { if (e.target === e.currentTarget) answer(false) }}
    >
      <div
        role="alertdialog" aria-modal="true" aria-labelledby="tn-confirm-msg"
        className="w-full max-w-md rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl animate-in slide-in-from-bottom-6 duration-200 sm:rounded-2xl sm:pb-5 sm:zoom-in-95 sm:slide-in-from-bottom-0"
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
        {p.opts.title && <p className="mb-1 text-base font-bold text-slate-900">{p.opts.title}</p>}
        <p id="tn-confirm-msg" className="whitespace-pre-line text-[15px] leading-relaxed text-slate-700">{p.message}</p>
        {p.text && (
          <input
            ref={boxRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={p.opts.placeholder}
            type={p.opts.number ? 'number' : 'text'} inputMode={p.opts.number ? 'numeric' : undefined} aria-labelledby="tn-confirm-msg"
            className="mt-3 h-11 w-full rounded-xl border border-slate-300 px-3 text-[15px] focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={() => answer(false)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98]">{no}</button>
          <button
            ref={yesRef} type="button" disabled={short} onClick={() => { if (!short) answer(true, text) }}
            className={`min-h-11 rounded-xl px-4 text-sm font-bold text-white shadow active:scale-[0.98] disabled:opacity-50 ${danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-indigo-600 hover:bg-indigo-700'}`}
          >{yes}</button>
        </div>
      </div>
    </div>
  )
}
