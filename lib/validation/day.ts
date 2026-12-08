import { z } from 'zod'

/** «YYYY-MM-DD» that is a real calendar day (2020-13-45 / 2026-02-31 are refused). */
export function isRealDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00.000Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v
}

/**
 * hunt 8/12 (owner 7/12): one check for every «YYYY-MM-DD» field — a day that does not exist used to pass the shape
 * check and fail later with «error 500»; now it answers 400 with a clear message.
 */
export const realDay = (message = 'Not a real date · التاريخ ده مش موجود') => z.string().refine(isRealDay, message)
