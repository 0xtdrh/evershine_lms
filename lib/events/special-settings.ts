/** Events batch 5 — the settings of the special kinds (AppSetting `events.special`). Shape and defaults: ./special-rules.ts. */
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanSpecial, specialSchema } from './special-rules'

const KEY = 'events.special'
export const specialSettings = async () => cleanSpecial(await getSetting(KEY, {}))
export async function saveSpecialSettings(input: unknown, userId: string) {
  const v = specialSchema.parse(input)
  await setSetting(KEY, v, userId)
  return v
}
