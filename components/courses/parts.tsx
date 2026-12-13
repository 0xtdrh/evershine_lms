'use client'

/** Small pieces shared by the tabs of the courses page. */
import type { ReactNode } from 'react'
import { Blocks } from 'lucide-react'

export const field = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm'
export const soft = 'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50'

/** The course picture: its own colour with the programme icon (real photos come from the course page tab). */
export function CourseTile({ color, className = 'h-12 w-12' }: { color: string | null; className?: string }) {
  return <span className={`inline-flex shrink-0 items-center justify-center rounded-xl text-white ${className}`} style={{ backgroundColor: color || '#1d4ed8' }}><Blocks className="h-1/2 w-1/2" aria-hidden /></span>
}

export function Panel({ title, action, children, tone = 'plain', testId }: { title?: ReactNode; action?: ReactNode; children: ReactNode; tone?: 'plain' | 'todo'; testId?: string }) {
  return (
    <section data-testid={testId} className={`rounded-2xl border p-4 ${tone === 'todo' ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-white'}`}>
      {(title || action) && <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-base font-bold text-slate-900">{title}</h3>{action}</div>}
      {children}
    </section>
  )
}

export function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="flex items-start justify-between gap-3 py-1 text-sm"><span className="text-slate-500">{label}</span><span className="text-end font-semibold text-slate-800">{children}</span></div>
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm"><span className="font-semibold text-slate-700">{label}</span>{children}{hint && <span className="block text-xs text-slate-500">{hint}</span>}</label>
}
