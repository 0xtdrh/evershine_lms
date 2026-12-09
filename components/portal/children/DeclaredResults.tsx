'use client'

/**
 * «أولادي» (9/12): the old «declared results» (template term results), moved out of the page as it was. Shown in «مستواه»
 * only when the child has at least one declared result.
 */

import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Award, ChevronDown, ChevronUp, Download, Loader2, Trophy } from 'lucide-react'
import ResultReportCard, { type ReportCardResult, type ReportCardStudent } from '@/components/academic/ResultReportCard'
import { getDisplayedPosition, type ResultCardConfig } from '@/lib/academic/result-card-config'
import { L } from '@/lib/i18n/client'

type Child = { firstName: string; lastName: string; fatherName?: string; registrationNumber: string; rollNumber: string | null; profilePicture: string | null; campus: { name: string }; batch: { name: string } | null }
type ChildAcademic = {
  student: Child
  activeYear: { name: string } | null
  declaredResults: Array<{
    termResultId: string; examSessionId: string; examSessionLabel: string; sectionLabel: string; shiftName: string | null
    overallPercentage: number; grade: string; classPosition: number | null; manualPosition: number | null; resultCardConfig?: ResultCardConfig
    performanceBatch: string; teacherRemarks: string | null; customFields: Array<{ label: string; value: string }>; declaredAt: string | null
    subjects: Array<Record<string, unknown>>
  }>
}

export function DeclaredResults({ studentId }: { studentId: string }) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null)
  const [expandedSession, setExpandedSession] = useState<string | null>(null)
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const { data: academic } = useQuery({
    queryKey: ['guardian-child-academic', studentId],
    queryFn: () => fetchApi<ChildAcademic>(`/api/guardian-portal/children/${studentId}/academic`),
    enabled: !!studentId, retry: false,
  })
  if (!academic || !(academic.declaredResults ?? []).length) return null
  return (
    <div className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Trophy className="h-4 w-4 text-purple-600" aria-hidden /> {L('Declared results', 'النتايج المعلنة')}</h3>
                  {(() => {
                    const declaredResults = academic.declaredResults ?? []
                    if (declaredResults.length === 0) {
                      return (
                        <p className="flex items-center gap-2 rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                          <Trophy className="w-4 h-4 text-slate-300" />{L('No results announced yet.', 'لسه مفيش نتايج اتعلنت.')}
                        </p>
                      )
                    }

                    const cardStudent: ReportCardStudent = {
                      firstName: academic.student.firstName,
                      lastName: academic.student.lastName,
                      fatherName: academic.student.fatherName,
                      registrationNumber: academic.student.registrationNumber,
                      rollNumber: academic.student.rollNumber,
                      profilePicture: academic.student.profilePicture,
                      campus: academic.student.campus,
                      batch: academic.student.batch,
                    }

                    async function handleDownload(sessionResult: ReportCardResult) {
                      const el = cardRefs.current[sessionResult.termResultId]
                      if (!el) {
                        notify.error(L('Please open the result card first, then try again.', 'افتح كارت النتيجة الأول وجرّب تاني.'))
                        return
                      }
                      setDownloadingId(sessionResult.termResultId)
                      try {
                        await (await import('@/lib/pdf')).downloadPdf({
                          element: el,
                          filename: `${academic.student.firstName}_${sessionResult.examSessionLabel.replace(/\s+/g, '_')}-ReportCard`,
                          orientation: 'portrait',
                          format: 'a4',
                          scale: 3,
                        })
                        notify.success(L('Report card downloaded.', 'الشهادة اتنزّلت.'))
                      } catch (e) {
                        notify.error(e instanceof Error ? e.message : L('Download failed.', 'التنزيل فشل.'))
                      } finally {
                        setDownloadingId(null)
                      }
                    }

                    return declaredResults.map((sessionResult) => {
                      const isExpanded = expandedSession === sessionResult.termResultId
                      const isDownloading = downloadingId === sessionResult.termResultId

                      const batchColorClass =
                        sessionResult.performanceBatch === 'Nova Stars'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : sessionResult.performanceBatch === 'Quaid'
                          ? 'bg-blue-100 text-blue-800 border-blue-200'
                          : sessionResult.performanceBatch === 'Iqbal'
                          ? 'bg-amber-100 text-amber-800 border-amber-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200'

                      return (
                        <div
                          key={sessionResult.termResultId}
                          className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-sm"
                        >
                          <div
                            className="flex flex-wrap items-center justify-between gap-4 p-4 bg-gradient-to-r from-slate-50 to-white cursor-pointer hover:from-slate-100/60 transition-colors border-b"
                            onClick={() => setExpandedSession(isExpanded ? null : sessionResult.termResultId)}
                          >
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-purple-100 flex items-center justify-center flex-shrink-0">
                                <Award className="w-5 h-5 text-purple-600" />
                              </div>
                              <div>
                                <h4 className="font-bold text-slate-900 text-sm sm:text-base">
                                  {sessionResult.examSessionLabel}
                                </h4>
                                <p className="text-xs text-slate-400 mt-0.5">
                                  {sessionResult.sectionLabel}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 ml-auto">
                              <div className="text-right">
                                <span className="text-xl font-black text-slate-900">
                                  {sessionResult.overallPercentage.toFixed(1)}%
                                </span>
                                <div className="flex items-center justify-end gap-1.5 mt-0.5">
                                  <Badge className={`${batchColorClass} text-[10px] font-bold border py-0`}>
                                    {sessionResult.performanceBatch}
                                  </Badge>
                                  {getDisplayedPosition(sessionResult.resultCardConfig, sessionResult.classPosition, sessionResult.manualPosition) !== null && (
                                    <Badge className="bg-slate-900 hover:bg-slate-900 text-white text-[10px] font-bold py-0">
                                      {L('Rank', 'الترتيب')} #{getDisplayedPosition(sessionResult.resultCardConfig, sessionResult.classPosition, sessionResult.manualPosition)}
                                    </Badge>
                                  )}
                                </div>
                              </div>

                              <Button
                                size="sm"
                                variant="outline"
                                className="gap-1.5 border-blue-200 text-blue-700 hover:bg-blue-50 text-xs h-8 font-semibold flex-shrink-0"
                                disabled={isDownloading}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  if (!isExpanded) {
                                    setExpandedSession(sessionResult.termResultId)
                                    setTimeout(() => handleDownload(sessionResult as ReportCardResult), 300)
                                  } else {
                                    handleDownload(sessionResult as ReportCardResult)
                                  }
                                }}
                              >
                                {isDownloading ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Download className="w-3.5 h-3.5" />
                                )}
                                PDF
                              </Button>

                              {isExpanded ? (
                                <ChevronUp className="h-5 w-5 text-slate-400 flex-shrink-0" />
                              ) : (
                                <ChevronDown className="h-5 w-5 text-slate-400 flex-shrink-0" />
                              )}
                            </div>
                          </div>

                          {isExpanded && (
                            <div className="p-4 sm:p-6 bg-slate-50/40">
                              <ResultReportCard
                                ref={(el) => { cardRefs.current[sessionResult.termResultId] = el }}
                                result={sessionResult as ReportCardResult}
                                student={cardStudent}
                                sessionName={academic.activeYear?.name}
                              />
                            </div>
                          )}
                        </div>
                      )
                    })
                  })()}
    </div>
  )
}
