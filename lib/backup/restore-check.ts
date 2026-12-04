/**
 * S335 (owner 4/12): the weekly restore test of the newest backup.
 * scripts/restore-test.ps1 (started by start-local once a week) restores the backup into a throw-away MySQL, counts every
 * table against the counts taken with the backup, and writes the result as JSON to the file named by BACKUP_CHECK_FILE.
 * The app only READS that file: the backups page shows it and the Super Admin gets a today task when it is missing,
 * older than 8 days or failed. Where the variable is not set (the hosted site) there is nothing to show.
 */
import { readFile } from 'fs/promises'

export type RestoreCheckState = 'NOT_SET' | 'NONE' | 'OK' | 'OLD' | 'FAILED'
export interface RestoreCheck {
  state: RestoreCheckState
  checkedAt: string | null
  file: string | null
  tables: number
  rows: number
  withManifest: boolean
  broken: string[]
  error: string | null
  ageDays: number | null
}

export const RESTORE_CHECK_MAX_DAYS = 8

/** Pure: the raw file text (or null when there is no file) → what to show. */
export function restoreCheckState(raw: string | null, now: Date, configured = true): RestoreCheck {
  const empty: RestoreCheck = { state: configured ? 'NONE' : 'NOT_SET', checkedAt: null, file: null, tables: 0, rows: 0, withManifest: false, broken: [], error: null, ageDays: null }
  if (!configured || raw == null) return empty
  let j: Record<string, unknown>
  try {
    j = JSON.parse(raw.replace(/^﻿/, '')) as Record<string, unknown>
  } catch {
    return { ...empty, state: 'FAILED', error: 'The check file cannot be read' }
  }
  const checkedAt = typeof j.checkedAt === 'string' && !isNaN(Date.parse(j.checkedAt)) ? j.checkedAt : null
  const ageDays = checkedAt ? Math.max(0, Math.floor((now.getTime() - Date.parse(checkedAt)) / 86_400_000)) : null
  const broken = Array.isArray(j.broken) ? j.broken.map(String).slice(0, 20) : []
  const base = {
    checkedAt,
    file: typeof j.file === 'string' ? j.file : null,
    tables: Number(j.tables) || 0,
    rows: Number(j.rows) || 0,
    withManifest: j.withManifest === true,
    broken,
    error: typeof j.error === 'string' && j.error ? j.error : null,
    ageDays,
  }
  const ok = j.ok === true && base.tables > 0 && broken.length === 0 && !base.error
  const state: RestoreCheckState = !ok ? 'FAILED' : ageDays == null || ageDays > RESTORE_CHECK_MAX_DAYS ? 'OLD' : 'OK'
  return { ...base, state }
}

export async function readRestoreCheck(now = new Date()): Promise<RestoreCheck> {
  const path = process.env.BACKUP_CHECK_FILE
  if (!path) return restoreCheckState(null, now, false)
  const raw = await readFile(path, 'utf8').catch(() => null)
  return restoreCheckState(raw, now)
}

/** Today task: 1 when the check needs the Super Admin's eye (never on a site without the weekly check). */
export async function restoreCheckNeedsLook(): Promise<number> {
  const c = await readRestoreCheck()
  return c.state === 'NONE' || c.state === 'OLD' || c.state === 'FAILED' ? 1 : 0
}
