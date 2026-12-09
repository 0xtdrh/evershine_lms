'use client'

/**
 * S599 (owner 9/12, parent piece 4): where to send the money — each account with a one-tap «copy» for the number,
 * and the account the parent used last comes first and is ticked (remembered on this phone only).
 * Used by the invoice pay sheet (PayInvoiceSheet) and the wallet top-up (ParentWalletCard).
 */
import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { L } from '@/lib/i18n/client'

export interface PayAccount { label: string; accountNumber?: string | null; accountName?: string | null; kind?: string }

const KEY = 'tn_pay_account'
export const accountKey = (a: PayAccount) => `${a.label}|${a.accountNumber ?? ''}`
/** Call when a receipt is sent, so this account comes first next time. */
export function rememberAccount(a: PayAccount | null | undefined) {
  if (!a) return
  try { localStorage.setItem(KEY, accountKey(a)) } catch { /* private mode */ }
}

export function PayAccounts({ accounts, value, onChange }: { accounts: PayAccount[]; value?: string | null; onChange?: (key: string) => void }) {
  const [last, setLast] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  useEffect(() => { try { setLast(localStorage.getItem(KEY)) } catch { /* ignore */ } }, [])
  const list = [...accounts].sort((a, b) => Number(accountKey(b) === last) - Number(accountKey(a) === last))
  useEffect(() => { if (onChange && !value && list[0]) onChange(accountKey(list[0])) }, [last, accounts.length]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!accounts.length) return null

  const copy = async (text: string, k: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(k); setTimeout(() => setCopied(null), 1800) } catch { /* old phone: the number stays selectable */ }
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-slate-600">{L('Send the money to:', 'ابعت الفلوس على:')}</p>
      {list.map((a) => {
        const k = accountKey(a)
        const chosen = value === k
        return (
          <div key={k} role={onChange ? 'button' : undefined} tabIndex={onChange ? 0 : undefined} onClick={() => onChange?.(k)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${chosen ? 'border-indigo-400 bg-indigo-50/60' : 'border-slate-200 bg-white'}`}>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800">{a.label}{k === last && <span className="ms-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-normal text-slate-500">{L('used last time', 'استخدمته آخر مرة')}</span>}</p>
              {a.accountNumber && <p dir="ltr" className="select-all text-start font-mono text-sm text-slate-700">{a.accountNumber}</p>}
              {a.accountName && <p className="text-xs text-slate-500">{a.accountName}</p>}
            </div>
            {a.accountNumber && (
              <button type="button" data-testid="copy-account" onClick={(e) => { e.stopPropagation(); copy(a.accountNumber!, k) }}
                className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 active:bg-slate-50">
                {copied === k ? <><Check className="h-3.5 w-3.5 text-emerald-600" /> {L('Copied', 'اتنسخ')}</> : <><Copy className="h-3.5 w-3.5" /> {L('Copy', 'انسخ')}</>}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
