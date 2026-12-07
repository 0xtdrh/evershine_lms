/**
 * Reading values from the address (?page=…&status=…) safely (night hunt 7/12, scripts/security/param-probe.ts).
 * A bad link or an old bookmark must never crash a list: a page size of «abc», a status that does not exist or a date of
 * «2026-99-99» is IGNORED (the default is used), never passed to the database.
 */
import { Prisma } from '@prisma/client'

/** A whole number from the address, kept between min and max; anything else → the default. */
export function qInt(v: string | null | undefined, def: number, min = 1, max = Number.MAX_SAFE_INTEGER): number {
  const n = v == null || v === '' ? NaN : Number(v)
  if (!Number.isFinite(n)) return def
  return Math.min(max, Math.max(min, Math.trunc(n)))
}

/** The value only when it is one of the database enum's values (e.g. qEnum('AdmissionStatus', status)); else undefined. */
export function qEnum<T extends string = string>(enumName: string, v: string | null | undefined): T | undefined {
  if (!v) return undefined
  const e = Prisma.dmmf.datamodel.enums.find((x) => x.name === enumName)
  return e?.values.some((x) => x.name === v) ? (v as T) : undefined
}

/** A value for a model field (qFieldEnum('AdmissionRequest', 'status', v)): checked against the field's enum, so a route
 *  need not know the enum's name; a plain text field takes it as it is. */
export function qFieldEnum<T extends string = string>(model: string, field: string, v: string | null | undefined): T | undefined {
  const f = Prisma.dmmf.datamodel.models.find((m) => m.name === model)?.fields.find((x) => x.name === field)
  if (!v || !f) return undefined // an unknown model / field name is a mistake in the route: never pass the value on
  return f.kind === 'enum' ? qEnum<T>(f.type, v) : (v as T)
}

/** A real calendar day «YYYY-MM-DD» (2026-02-30 and 2026-99-99 are refused) → that day at 00:00 UTC; else undefined. */
export function qDay(v: string | null | undefined): Date | undefined {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined
  const d = new Date(`${v}T00:00:00.000Z`)
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? undefined : d
}

/** Any date the browser understands (full ISO times too); an invalid one → undefined. */
export function qDate(v: string | null | undefined): Date | undefined {
  if (!v) return undefined
  const d = new Date(v)
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 1900 || d.getUTCFullYear() > 2200 ? undefined : d
}

/** true only for a real calendar day «YYYY-MM-DD» (the old /^\d{4}-\d{2}-\d{2}$/ let «2026-99-99» through to the database). */
export const isDay = (v: string | null | undefined): v is string => qDay(v) !== undefined
