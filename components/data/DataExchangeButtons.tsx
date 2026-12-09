'use client'

/**
 * Phase 6: the Excel / PDF / Import buttons of one table — on its screen and in the Import & Export centre.
 * Shown only when the person has the right (4-level permissions: data_export / data_import + the table's own).
 * `filters` (branch, dates, group, status) are passed to the export as they are.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { L, useI18n } from '@/lib/i18n/client'
import { datasetByKey, type DatasetKey } from '@/lib/data-exchange/registry'
import { downloadFrom, filterQuery } from '@/lib/data-exchange/client'
import { ImportWizard } from './ImportWizard'
import { FileDown, FileSpreadsheet, Loader2, MoreHorizontal, Printer, Upload } from 'lucide-react'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

export function useDataRights() {
  return useQuery({ queryKey: ['data-rights'], queryFn: () => fetchApi<{ key: DatasetKey; export: boolean; import: boolean }[]>('/api/data'), staleTime: 5 * 60_000, retry: false })
}

export function DataExchangeButtons({ dataset, filters = {}, size = 'sm' }: { dataset: DatasetKey; filters?: Record<string, string | null | undefined>; size?: 'sm' | 'xs' }) {
  const ar = useI18n().locale === 'ar'
  const { data } = useDataRights()
  const [busy, setBusy] = useState(false)
  const [importing, setImporting] = useState(false)
  const d = datasetByKey(dataset)
  const rights = data?.find((x) => x.key === dataset)
  if (!d || !rights || (!rights.export && !rights.import)) return null
  const q = filterQuery({ ...filters, lang: ar ? 'ar' : 'en' })
  const cls = size === 'xs' ? 'h-7 gap-1 px-2 text-xs' : 'h-8 gap-1.5'
  const excel = async () => {
    setBusy(true)
    try { await downloadFrom(`/api/data/${dataset}/export?format=xlsx&${q}`, `${dataset}.xlsx`) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const pdf = () => window.open(`/reports/data/${dataset}?${q}`, '_blank', 'noopener')
  return (
    <>
    {/* S484: on a phone the export buttons sit in one «⋯» menu instead of a row of their own */}
    <span className="sm:hidden">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="outline" className="h-8 w-8 p-0" aria-label={L('Export / import', 'تصدير / استيراد')} data-testid="data-more">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {rights.export && <DropdownMenuItem onClick={excel} disabled={busy}><FileSpreadsheet className="h-4 w-4 text-emerald-600" />{L('Export to Excel', 'تصدير Excel')}</DropdownMenuItem>}
          {rights.export && <DropdownMenuItem onClick={pdf}><Printer className="h-4 w-4 text-rose-600" />{L('Print / PDF', 'طباعة / PDF')}</DropdownMenuItem>}
          {rights.import && <DropdownMenuItem onClick={() => setImporting(true)}><Upload className="h-4 w-4 text-indigo-600" />{L('Import', 'استيراد')}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
    <span className="hidden flex-wrap items-center gap-1.5 sm:inline-flex">
      {rights.export && (
        <>
          <Button size="sm" variant="outline" className={cls} onClick={excel} disabled={busy} title={L('Export to Excel', 'تصدير Excel')}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4 text-emerald-600" />}Excel
          </Button>
          <Button size="sm" variant="outline" className={cls} onClick={pdf} title={L('Print / save as PDF', 'طباعة / حفظ PDF')}>
            <Printer className="h-4 w-4 text-rose-600" />PDF
          </Button>
        </>
      )}
      {rights.import && (
        <>
          <Button size="sm" variant="outline" className={cls} onClick={() => setImporting(true)}><Upload className="h-4 w-4 text-indigo-600" />{L('Import', 'استيراد')}</Button>
        </>
      )}
      {!rights.export && !rights.import && <FileDown className="hidden" />}
    </span>
    {rights.import && <ImportWizard d={d} open={importing} onClose={() => setImporting(false)} />}
    </>
  )
}
