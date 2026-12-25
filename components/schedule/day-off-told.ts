'use client'
/** S2509: after a day off is added: which extra sessions moved to which day, and which ones somebody must move by hand. */
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import type { MovedExtra } from '@/lib/holidays/day-off'

export interface DayOffAnswer { added: number; skipped?: number; moved?: MovedExtra[]; left?: MovedExtra[] }
const dmy = (d: string) => d.split('-').reverse().slice(0, 2).join('/')
export function tellMovedExtras(r: DayOffAnswer) {
  if (r.moved?.length) notify.info(L(`Extra sessions moved: ${r.moved.map((m) => `${m.group} → ${dmy(m.to!)} ${m.time}`).join(', ')}`, `حصص إضافية اتنقلت: ${r.moved.map((m) => `${m.group} ← ${dmy(m.to!)} ${m.time}`).join('، ')}`))
  if (r.left?.length) notify.error(L(`Pick another day by hand for the extra session of: ${r.left.map((m) => `${m.group} (${dmy(m.from)})`).join(', ')}`, `اختار يوم بإيدك للحصة الإضافية بتاعة: ${r.left.map((m) => `${m.group} (${dmy(m.from)})`).join('، ')}`))
}
