'use client'
/** 2-ج (S2766): one line per scan: done · nothing to do · refused, with the one next step it may need. */
import { L } from '@/lib/i18n/client'
import type { ScanDir } from '@/lib/inventory/rules'
import { AlertTriangle, CheckCircle2, Loader2, XCircle } from 'lucide-react'

export interface ScanOrder { id: string; qty: number; unitPrice: number | null }
export interface ScanLine { id: number; raw: string; dir: ScanDir; tone: 'busy' | 'good' | 'wait' | 'bad'; name: string; text: string; unknown?: boolean; order?: ScanOrder; /** came back: open it to write what is missing */ unitCode?: string }

const ICON = { busy: <Loader2 className="h-5 w-5 animate-spin text-slate-400" />, good: <CheckCircle2 className="h-5 w-5 text-emerald-600" />, wait: <AlertTriangle className="h-5 w-5 text-amber-500" />, bad: <XCircle className="h-5 w-5 text-red-600" /> }

export function ScanLines({ lines, manage, onNew, onOpen, onArrived, onJustAdd }: { lines: ScanLine[]; manage: boolean; onNew: (raw: string) => void; onOpen: (code: string) => void; onArrived: (l: ScanLine, o: ScanOrder) => void; onJustAdd: (l: ScanLine) => void }) {
  const link = 'min-h-9 rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-800'
  return (
    <ul className="space-y-1.5" aria-live="polite">
      {lines.map((l) => (
        <li key={l.id} className="flex items-start gap-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
          <span className="mt-0.5 shrink-0">{ICON[l.tone]}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-slate-900">{l.name}</p>
            {l.text && <p className="text-xs text-slate-600">{l.text}</p>}
            {(l.unitCode || (manage && (l.unknown || l.order))) && (
              <p className="mt-1 flex flex-wrap gap-1.5">
                {l.unitCode && <button type="button" className={link} onClick={() => onOpen(l.unitCode!)}>{L('Something missing?', 'ناقص حاجة؟')}</button>}
                {l.unknown && manage && <button type="button" className={link} onClick={() => onNew(l.raw)}>{L('Add it as a new item', 'ضيفه صنف جديد')}</button>}
                {l.order && manage && <button type="button" className={link} onClick={() => onArrived(l, l.order!)}>{L('Yes, it arrived', 'أيوه، وصل')}</button>}
                {l.order && manage && <button type="button" className={link} onClick={() => onJustAdd(l)}>{L('No, just add it', 'لأ، ضيفه بس')}</button>}
              </p>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
