'use client'

/**
 * Settings centre (5-C, 2026-10-17): every TechNova setting, one card each, grouped, with search (English or Arabic).
 * The list lives in lib/settings/registry.ts; only the cards the person may open are shown (4-level permissions).
 * S1014: the rules in one line on top; 947: «Initial setup» hides once the company works (a payment or a student in a group).
 */

import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { CardCentre } from '@/components/centers/CardCentre'
import { RulesInOneLine } from '@/components/settings/RulesInOneLine'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { SETTING_CARDS, SETTINGS_GROUPS } from '@/lib/settings/registry'
import type { RuleLine } from '@/lib/settings/rules-summary'
import { Settings2 } from 'lucide-react'

export default function SettingsCenterPage() {
  const { can } = useMyPermissions()
  const admin = can('platform_settings', 'update')
  const { data } = useQuery({
    queryKey: ['rules-summary'], enabled: admin, staleTime: 60_000,
    queryFn: () => fetchApi<{ lines: RuleLine[]; started: boolean }>('/api/settings/rules-summary'),
  })
  return (
    <CardCentre icon={Settings2} title={['Settings centre', 'مركز الإعدادات']} subtitle={['Every TechNova setting in one place.', 'كل إعدادات TechNova في مكان واحد.']}
      searchHint={['Find a setting…', 'دوّر على إعداد…']} groups={SETTINGS_GROUPS} cards={SETTING_CARDS}
      top={data?.lines?.length ? <RulesInOneLine lines={data.lines} /> : null} hidden={data?.started ? ['setup'] : undefined} />
  )
}
