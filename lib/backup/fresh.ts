/**
 * Night 25/12: a failed nightly backup told the Super Admin, but a backup that never STARTED (the server's timer is off, a wrong
 * secret) told nobody. The last good backup is kept as a setting and «your work today» looks at it whenever a Super Admin opens
 * the system, so it does not depend on the timer that may be the broken part. Only where backups are stored (not a local copy).
 */
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { isCloudinaryConfigured } from '@/lib/cloudinary'

const KEY = 'backup.lastOk'
/** one night missed (the job may start some hours late) */
export const BACKUP_LATE_HOURS = 30

export const isLate = (lastOk: string | null, now: Date) => {
  const at = Date.parse(lastOk ?? '')
  return Number.isNaN(at) || now.getTime() - at > BACKUP_LATE_HOURS * 3_600_000
}
/** Never breaks a backup that worked. */
export const noteBackupOk = (at: Date) => setSetting(KEY, new Date(at).toISOString()).then(() => undefined, (e) => console.error('[BACKUP_NOTE]', e))

export async function backupIsLate(now = new Date()): Promise<number> {
  if (!isCloudinaryConfigured()) return 0
  const last = await getSetting<string | null>(KEY, null)
  if (last === null) { await noteBackupOk(now); return 0 } // the watch starts today
  return isLate(last, now) ? 1 : 0
}
