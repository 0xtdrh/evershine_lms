import * as React from "react"

import { cn } from "@/lib/utils"
import { L } from "@/lib/i18n/client"

/** S24 (owner list): no amount in the system goes above this (the money APIs refuse more than 10,000,000 too). */
export const NUMBER_INPUT_MAX = 10_000_000

/** A number outside its limits (its own min / max, else 0 … 10,000,000 for money-sized fields) → red frame + a hint, before sending. */
function numberProblem(type: string | undefined, value: unknown, min: unknown, max: unknown): string | null {
  if (type !== "number" || value === undefined || value === null || value === "") return null
  const n = Number(value)
  if (!Number.isFinite(n)) return null
  const hi = max !== undefined && max !== "" ? Number(max) : NUMBER_INPUT_MAX
  const lo = min !== undefined && min !== "" ? Number(min) : null
  if (Number.isFinite(hi) && n > hi) return L(`Too big — ${hi.toLocaleString("en-US")} at most`, `رقم كبير أوي — ${hi.toLocaleString("en-US")} بالكتير`)
  if (lo !== null && Number.isFinite(lo) && n < lo) return L(`Too small — ${lo} at least`, `رقم صغير — ${lo} على الأقل`)
  return null
}

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  const problem = numberProblem(type, props.value, props.min, props.max)
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "h-10 w-full min-w-0 rounded-2xl border border-slate-200 bg-white/95 px-3.5 py-2 text-sm text-slate-800 shadow-sm transition-all duration-200 outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-slate-400 hover:border-indigo-200 focus-visible:border-indigo-400 focus-visible:ring-4 focus-visible:ring-indigo-100 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-slate-100 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        className
      )}
      {...(problem ? { "aria-invalid": true, title: problem } : {})}
      {...props}
    />
  )
}

export { Input }
