/** S1731 — the words of the weekly summary. Pure. */
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
export interface CompanyWeek { families: number; bookings: number; collected: number; complaints: number; overdue: number; losing: number }
interface R { name: string; came: number; paid: number; step: { urgent: boolean; ar: string; en: string } }

export function weeklyText(rows: R[], w: CompanyWeek | null): { en: string; ar: string } {
  const en: string[] = [], ar: string[] = []
  if (w) {
    en.push(`New families: ${w.families} · joined groups: ${w.bookings} · collected: ${w.collected.toLocaleString('en-US')} EGP`)
    ar.push(`عيلات جديدة: ${w.families} · انضموا لجروبات: ${w.bookings} · اتحصّل: ${w.collected.toLocaleString('en-US')} ج.م`)
    // the biggest problems first, only the ones that exist, three at most
    const trouble = [
      { n: w.losing, en: `${w.losing} group(s) may lose`, ar: `${arCount(w.losing, AR_NOUN.group)} ممكن تخسر` },
      { n: w.complaints, en: `${w.complaints} late complaint(s)`, ar: `شكاوى متأخرة: ${w.complaints}` },
      { n: w.overdue, en: `${w.overdue} late invoice(s)`, ar: `فواتير متأخرة: ${w.overdue}` },
    ].filter((x) => x.n > 0).slice(0, 3)
    if (trouble.length) { en.push(`Look at: ${trouble.map((x) => x.en).join(' · ')}`); ar.push(`محتاج نظرة: ${trouble.map((x) => x.ar).join(' · ')}`) }
  }
  if (rows.length) {
    const best = [...rows].sort((a, b) => b.paid - a.paid || b.came - a.came)[0], urgent = rows.filter((r) => r.step.urgent)
    if (best.paid || best.came) { en.push(`Best school: ${best.name} (${best.came} came, ${best.paid} paid)`); ar.push(`أحسن مدرسة: ${best.name} (حضر ${best.came}، دفع ${best.paid})`) }
    if (urgent.length) { en.push(`Schools that need you (${urgent.length}): ${urgent.slice(0, 3).map((r) => `${r.name} — ${r.step.en}`).join('; ')}`); ar.push(`مدارس محتاجاك (${urgent.length}): ${urgent.slice(0, 3).map((r) => `${r.name} — ${r.step.ar}`).join('، ')}`) }
    else { en.push(`Schools: ${rows.length}, nothing urgent`); ar.push(`المدارس: ${rows.length}، ومفيش حاجة مستعجلة`) }
  }
  return { en: en.join('\n').slice(0, 900), ar: ar.join('\n').slice(0, 900) }
}
