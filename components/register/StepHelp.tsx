'use client'

/**
 * Registration د6 (6/12): under each step of the registration —
 * - S435 «common questions»: the help page answers of the REGISTER section (built-in REG<step>_… = this step, staff-added
 *   ones = every step). Staff edit them on the help page.
 * - «help me choose» (families, steps 1–2): the team gets a call task in the CRM (lib/register/follow-engine.ts).
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { answersForStep, type StepArticle as Article } from '@/lib/register/follow'

export function StepHelp({ step, family }: { step: number; family: boolean }) {
  useI18n()
  const { data } = useQuery({ queryKey: ['help'], queryFn: () => fetchApi<{ articles: Article[] }>('/api/help'), staleTime: 10 * 60_000, retry: false })
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const answers = answersForStep(data?.articles ?? [], step)
  const helpMe = async () => {
    setBusy(true)
    try { await fetchApi('/api/register/help-me', { method: 'POST', body: JSON.stringify({ step }) }); setAsked(true) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  if (!answers.length && !(family && step <= 2)) return null
  return (
    <section className="space-y-2">
      {family && step <= 2 && (asked
        ? <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">✅ {L('Got it — the team will call you soon to help you choose.', 'وصلنا — الفريق هيكلّمك قريب يساعدك تختار.')}</p>
        : <button type="button" disabled={busy} onClick={() => void helpMe()} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-900 disabled:opacity-60">🙋 {L('Help me choose — call me', 'ساعدوني أختار — كلّموني')}</button>)}
      {answers.length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <summary className="cursor-pointer font-semibold text-slate-700">❓ {L('Common questions', 'أسئلة شائعة')}</summary>
          <ul className="mt-2 space-y-2">
            {answers.map((a) => (
              <li key={a.id}>
                <details className="rounded-xl bg-slate-50 p-2">
                  <summary className="cursor-pointer font-medium text-slate-800">{L(a.questionEn, a.questionAr)}</summary>
                  <p className="mt-1 text-slate-600">{L(a.answerEn, a.answerAr)}</p>
                </details>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
