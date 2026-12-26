'use client'
/** 2-هـ (S2513): in the dashboard layout. Keeps what was typed and not saved when the screen leaves by itself, and offers it back. Rules: lib/ui/kept-text.ts */
import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { DATA_WROTE_EVENT } from '@/lib/api-client'
import { keptFor, staleFor, TEXT_KEY, worthKeeping, type KeptText } from '@/lib/ui/kept-text'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'

type Field = HTMLTextAreaElement | HTMLInputElement
const ok = (e: EventTarget | null): e is Field => (e instanceof HTMLTextAreaElement || (e instanceof HTMLInputElement && (e.type === 'text' || e.type === ''))) && !e.closest('[data-private]') && !e.autocomplete.startsWith('one-time')
const labelOf = (e: Field) => (e.getAttribute('aria-label') || e.labels?.[0]?.textContent || e.placeholder || e.name || '').trim().slice(0, 80)

export function KeepText() {
  useI18n()
  const uid = useSession().data?.user?.id ?? '', path = usePathname() ?? ''
  const typed = useRef(new Set<Field>())
  const [kept, setKept] = useState<KeptText | null>(null)
  useEffect(() => {
    if (!uid) return
    const set = typed.current
    const onInput = (e: Event) => { if (e.isTrusted && ok(e.target)) set.add(e.target) }
    const saved = () => {
      // the words offered back were typed again and saved now → nothing to give back
      const now = [...set].map((f) => f.value.trim())
      setKept((k) => { if (!k || !k.fields.every((f) => now.includes(f.text.trim()))) return k; try { localStorage.removeItem(TEXT_KEY) } catch { /* nothing kept */ } return null })
      set.clear()
    } // something was saved: what is on the screen is no longer «not saved»
    const leave = () => {
      const fields = [...set].filter((f) => f.isConnected && worthKeeping(f.value)).map((f) => ({ label: labelOf(f), text: f.value.slice(0, 8000) })).slice(0, 8)
      if (fields.length) try { localStorage.setItem(TEXT_KEY, JSON.stringify({ uid, path: window.location.pathname, at: Date.now(), fields } satisfies KeptText)) } catch { /* full / private window */ }
    }
    document.addEventListener('input', onInput, true); window.addEventListener(DATA_WROTE_EVENT, saved); window.addEventListener('pagehide', leave)
    return () => { document.removeEventListener('input', onInput, true); window.removeEventListener(DATA_WROTE_EVENT, saved); window.removeEventListener('pagehide', leave) }
  }, [uid])
  useEffect(() => {
    typed.current.clear()
    if (!uid) return
    try { const raw = localStorage.getItem(TEXT_KEY); if (staleFor(raw, uid, Date.now())) localStorage.removeItem(TEXT_KEY); setKept(keptFor(raw, uid, path, Date.now())) } catch { setKept(null) }
  }, [uid, path])
  if (!kept) return null
  const done = () => { try { localStorage.removeItem(TEXT_KEY) } catch { /* nothing kept */ } setKept(null) }
  const back = () => {
    // its own empty field on the screen → put it there; no such field open yet → copied, to paste
    const left: string[] = []
    for (const f of kept.fields) {
      const el = [...document.querySelectorAll<Field>('textarea, input')].find((x) => ok(x) && !x.disabled && !x.readOnly && !x.value.trim() && labelOf(x) === f.label && f.label)
      if (!el) { left.push(f.text); continue }
      Object.getOwnPropertyDescriptor(el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value')!.set!.call(el, f.text)
      el.dispatchEvent(new Event('input', { bubbles: true })); typed.current.add(el)
    }
    if (!left.length) { done(); notify.success(L('Your words are back. Do not forget to save.', 'كلامك رجع مكانه. ماتنساش تحفظ.')); return }
    navigator.clipboard?.writeText(left.join('\n\n')).then(() => { done(); notify.success(L('Copied: open the form and paste it.', 'اتنسخ: افتح الفورم والصقه.')) }).catch(() => notify.error(L('Could not copy: select the text above.', 'ماعرفتش أنسخ: علّم على الكلام اللي فوق.')))
  }
  return (
    <div role="status" data-testid="kept-text" className="mb-3 space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
      <p className="font-semibold">{L('You typed this here and it was not saved', 'كتبت الكلام ده هنا وماتحفظش')}</p>
      {kept.fields.map((f, i) => <p key={i} className="line-clamp-3 select-text whitespace-pre-wrap rounded-lg bg-white p-2">{f.label && <b className="block text-xs text-slate-500">{f.label}</b>}{f.text}</p>)}
      <div className="flex gap-2"><Button size="sm" onClick={back}>{L('Put it back', 'رجّعه')}</Button><Button size="sm" variant="outline" onClick={done}>{L('Not needed', 'مش محتاجه')}</Button></div>
    </div>
  )
}
