/** Step 2 (owner 5/12): is maintenance on? Public and cheap (the middleware asks it, cached a few seconds). */
import { NextResponse } from 'next/server'
import { getSetting } from '@/lib/settings/app-settings'
import { isActive, OFF, type MaintenanceState } from '@/lib/maintenance/rules'

export const dynamic = 'force-dynamic'

export async function GET() {
  const s = await getSetting<MaintenanceState>('maintenance.settings', OFF).catch(() => OFF)
  const on = isActive(s)
  return NextResponse.json({ on, messageAr: on ? s.messageAr ?? null : null, messageEn: on ? s.messageEn ?? null : null, until: on ? s.until ?? null : null }, { headers: { 'Cache-Control': 'no-store' } })
}
