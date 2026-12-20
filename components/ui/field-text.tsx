'use client'

import { useEffect, useState } from 'react'
import { browserLang, localizeFieldMessage } from '@/lib/i18n/api-messages'

const ARABIC = /[\u0600-\u06FF]/

/**
 * S1379 (20/12): the sentence under a field, in the language of the screen. The forms' own checks are written in English and
 * were shown as they are; their Arabic is in the big list (lib/i18n/server-messages-ar), loaded only when one is needed.
 */
export function FieldText({ children }: { children?: string | null }) {
  const raw = children ? String(children) : ''
  const now = localizeFieldMessage(raw, browserLang())
  const [late, setLate] = useState<{ raw: string; ar: string } | null>(null)
  useEffect(() => {
    if (!raw || browserLang() !== 'ar' || ARABIC.test(now)) return
    let on = true
    import('@/lib/i18n/server-messages-ar').then(({ serverMessageAr }) => { const ar = serverMessageAr(raw); if (on && ar) setLate({ raw, ar }) }).catch(() => undefined)
    return () => { on = false }
  }, [raw, now])
  return <>{late?.raw === raw ? late.ar : now}</>
}
