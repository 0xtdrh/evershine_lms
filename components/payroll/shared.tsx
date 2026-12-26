'use client'

/** Small things the payroll tabs share. */
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { addMonths, type Piece } from '@/lib/payroll/rules'

export const thisYm = () => cairoToday().slice(0, 7)
export const lastYm = () => addMonths(thisYm(), -1)
export const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
export const selectClass = 'h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
export const cardClass = 'rounded-2xl border border-slate-200 bg-white p-3'

export interface DealRow { id: string; userId: string; fromDate: string; toDate: string | null; pieces: Piece[]; note: string | null; status: 'PENDING' | 'APPROVED'; by: string; mine: boolean }
export interface DealsData {
  people: { id: string; name: string; role: string; designation: string | null; teacherId: string | null; left: boolean }[]
  deals: DealRow[]
  places: { id: string; name: string; partnerId: string | null }[]
  partners: { id: string; name: string }[]
}
/** Runs a change; says it worked or shows the server's reason. true = it worked. */
export async function send(url: string, method: string, body?: object, done?: string): Promise<boolean> {
  try { await fetchApi(url, { method, ...(body && { body: JSON.stringify(body) }) }); notify.success(done ?? L('Saved', 'اتحفظ')); return true } catch (e) { notify.error((e as Error).message); return false }
}
export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <label className="block space-y-1 text-xs text-slate-600"><span>{label}</span>{children}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</label>
}
