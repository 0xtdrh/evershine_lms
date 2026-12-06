/**
 * SUMMER TIME in SQL (owner 6/12): MySQL `CONVERT_TZ(col, '+00:00', 'Africa/Cairo')` needs time-zone tables that the
 * hosts do not load, so the offset is chosen per row from the summer-time periods (lib/dates/cairo.ts). Text only (the
 * periods are our own dates, never user input). Use `cairoSqlLocal('p.paymentDate')` instead of
 * `CONVERT_TZ(p.paymentDate, '+00:00', '+02:00')`.
 */
import { cairoSummerPeriods } from './cairo'

const lit = (d: Date) => `'${d.toISOString().slice(0, 19).replace('T', ' ')}'`
let cache: { key: string; periods: string } | null = null

function summerCondition(col: string): string {
  const key = String(new Date().getUTCFullYear())
  if (!cache || cache.key !== key) {
    cache = { key, periods: cairoSummerPeriods().map(([a, b]) => `(%C >= ${lit(a)} AND %C < ${lit(b)})`).join(' OR ') }
  }
  return cache.periods ? cache.periods.split('%C').join(col) : 'FALSE'
}

/** The Cairo local time of a UTC DATETIME column, as SQL text. */
export function cairoSqlLocal(col: string): string {
  return `CONVERT_TZ(${col}, '+00:00', IF(${summerCondition(col)}, '+03:00', '+02:00'))`
}

/** The Cairo month «YYYY-MM» of a UTC DATETIME column, as SQL text. */
export const cairoSqlMonth = (col: string) => `DATE_FORMAT(${cairoSqlLocal(col)}, '%Y-%m')`
