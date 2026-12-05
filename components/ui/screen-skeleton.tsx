/**
 * S331 (speed, owner 5/12): the shape of a list screen (header → key numbers → filters → rows) shown the moment a
 * screen is opened, instead of a blank page or the home page's shape. Same frame sizes as PageFrame, so nothing
 * jumps when the real screen arrives. Rows = cards on a phone, table lines from md.
 */
export function ScreenSkeleton({ numbers = 4, rows = 6, testId = 'screen-skeleton' }: { numbers?: number; rows?: number; testId?: string }) {
  const bar = 'rounded-md bg-slate-200 motion-safe:animate-pulse'
  return (
    <div data-testid={testId} aria-busy="true" className="mx-auto max-w-7xl space-y-4 p-3.5 sm:p-6">
      <div className="flex items-center gap-3">
        <div className={`h-10 w-10 shrink-0 rounded-xl ${bar}`} />
        <div className="flex-1 space-y-2"><div className={`h-6 w-48 ${bar}`} /><div className={`h-3 w-64 max-w-full ${bar}`} /></div>
        <div className={`hidden h-9 w-28 sm:block ${bar}`} />
      </div>
      {numbers > 0 && (
        <div className={`grid grid-cols-2 gap-2 md:gap-3 ${numbers >= 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
          {Array.from({ length: numbers }).map((_, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3"><div className={`h-3 w-20 ${bar}`} /><div className={`h-6 w-12 ${bar}`} /></div>
          ))}
        </div>
      )}
      <div className="flex gap-2"><div className={`h-9 flex-1 ${bar}`} /><div className={`h-9 w-24 ${bar}`} /></div>
      <div className="space-y-3 md:space-y-0 md:divide-y md:divide-slate-100 md:rounded-xl md:border md:border-slate-200 md:bg-white">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 md:rounded-none md:border-0">
            <div className={`h-9 w-9 shrink-0 rounded-full ${bar}`} />
            <div className="flex-1 space-y-2"><div className={`h-4 w-40 max-w-full ${bar}`} /><div className={`h-3 w-24 ${bar}`} /></div>
            <div className={`hidden h-4 w-20 md:block ${bar}`} /><div className={`hidden h-4 w-16 lg:block ${bar}`} />
          </div>
        ))}
      </div>
    </div>
  )
}
