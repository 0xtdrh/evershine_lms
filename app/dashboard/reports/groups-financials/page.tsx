'use client'

import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { CardDescription } from '@/components/ui/card'
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from '@/components/ui/table'
import { Loader2 } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'

interface BranchTotal {
  campusId: string
  campusName: string
  expected: number
  collected: number
  outstanding: number
  teacherPay: number | null
  profit: number | null
  groupCount: number
}

interface Summary {
  branches: BranchTotal[]
  company: { expected: number; collected: number; outstanding: number; teacherPay: number | null; profit: number | null; groupCount: number }
}

export default function GroupsFinancialsSummaryPage() {
  useI18n() // re-render on a language switch
  const { data, isLoading } = useQuery<Summary>({
    queryKey: ['groups-financials-summary'],
    queryFn: () => fetchApi('/api/reports/groups-financials-summary'),
  })

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Groups Financial Summary', 'ملخص ماليات الجروبات')}</h1>
        <CardDescription>{L("Every branch's totals, and the company-wide total.", 'إجمالي كل فرع، وإجمالي الشركة كلها.')}</CardDescription>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-slate-400" /></div>
      ) : data ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: L('Groups', 'الجروبات'), value: data.company.groupCount, cls: 'bg-slate-50 text-slate-800' },
              { label: L('Expected', 'المتوقع'), value: data.company.expected, cls: 'bg-slate-50 text-slate-800' },
              { label: L('Collected', 'المحصّل'), value: data.company.collected, cls: 'bg-emerald-50 text-emerald-700' },
              { label: L('Instructor pay', 'أجر المدرب'), value: data.company.teacherPay, cls: 'bg-slate-50 text-slate-800' },
              { label: L('Profit', 'الربح'), value: data.company.profit, cls: 'bg-indigo-50 text-indigo-700' },
            ].filter((c): c is typeof c & { value: number } => c.value != null).map((c) => (
              <div key={c.label} className={`rounded-xl p-3 text-center ${c.cls}`}>
                <p className="text-xs opacity-70">{c.label}</p>
                <p className="text-lg font-bold">{c.value.toLocaleString('en-US')}</p>
              </div>
            ))}
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{L('Branch', 'الفرع')}</TableHead>
                <TableHead className="text-center">{L('Groups', 'الجروبات')}</TableHead>
                <TableHead className="text-center">{L('Expected', 'المتوقع')}</TableHead>
                <TableHead className="text-center">{L('Collected', 'المحصّل')}</TableHead>
                <TableHead className="text-center">{L('Outstanding', 'المتبقي')}</TableHead>
                {data.company.teacherPay != null && <TableHead className="text-center">{L('Instructor pay', 'أجر المدرب')}</TableHead>}
                {data.company.profit != null && <TableHead className="text-center">{L('Profit', 'الربح')}</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.branches.map((b) => (
                <TableRow key={b.campusId}>
                  <TableCell className="font-medium text-slate-800">{b.campusName}</TableCell>
                  <TableCell className="text-center">{b.groupCount}</TableCell>
                  <TableCell className="text-center">{b.expected.toLocaleString('en-US')}</TableCell>
                  <TableCell className="text-center">{b.collected.toLocaleString('en-US')}</TableCell>
                  <TableCell className="text-center">{b.outstanding.toLocaleString('en-US')}</TableCell>
                  {b.teacherPay != null && <TableCell className="text-center">{b.teacherPay.toLocaleString('en-US')}</TableCell>}
                  {b.profit != null && <TableCell className="text-center font-medium text-indigo-700">{b.profit.toLocaleString('en-US')}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </>
      ) : null}
    </div>
  )
}
