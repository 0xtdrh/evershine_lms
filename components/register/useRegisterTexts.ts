'use client'
/** 6-1-ب: the editable registration sentences (+ {hours}), in the screen's language. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { DEFAULT_REGISTER_SETTINGS, fillText, type RegisterSettings, type TextKey } from '@/lib/register/settings'

export function useRegisterTexts() {
  const { data } = useQuery({ queryKey: ['register-settings'], queryFn: () => fetchApi<RegisterSettings>('/api/public/register/settings'), staleTime: 300_000, retry: false })
  const s = data ?? DEFAULT_REGISTER_SETTINGS
  return { hours: s.holdWorkingHours, t: (k: TextKey) => fillText(L(s.texts[k].en, s.texts[k].ar), s.holdWorkingHours) }
}
