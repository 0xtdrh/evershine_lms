/**
 * S1 (owner 7/12): the money rules (lib/health/money-rules.ts — the same ones the e2e money check and the data-health page
 * use) run every night from the daily job. Any broken rule → one security alert to every Super Admin, naming the rules,
 * so a wrong balance is seen the next morning and not at month close. Never throws (the daily job goes on).
 */
import { prisma } from '@/lib/prisma'
import { runMoneyRules } from '@/lib/health/money-rules'
import { securityAlert } from '@/lib/security/alerts'

export async function nightlyMoneyCheck(): Promise<{ rules: number; broken: number; failed: number }> {
  const results = await runMoneyRules(prisma)
  const broken = results.filter((r) => r.bad > 0)
  const failed = results.filter((r) => r.error)
  if (broken.length) {
    await securityAlert('MONEY_RULES', {
      text: `${broken.length} of ${results.length}: ${broken.map((r) => `${r.en} (${r.bad})`).join(' · ')} — see Data health`,
      textAr: `${broken.length} من ${results.length}: ${broken.map((r) => `${r.ar} (${r.bad})`).join(' · ')} — شوف «صحة البيانات»`,
    })
  }
  return { rules: results.length, broken: broken.length, failed: failed.length }
}
