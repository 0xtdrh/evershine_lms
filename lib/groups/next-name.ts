/**
 * The name of next month's group (final test 14/12, M04): «Builders 1 — Level 2 (1)». The month part of the old name is
 * taken off first; before this the parts piled up («Builders 1 — Level 1 (2) — Level 2 (1)…») until the name was cut.
 */
const MONTH_PART = /(?:\s+—\s+[^—]+\s\(\d+\)(?:\s#\d+)?)+$/

export const groupBaseName = (name: string) => name.trim().replace(MONTH_PART, '').trim() || name.trim()

export const nextMonthName = (name: string, levelName: string, month: number) => `${groupBaseName(name)} — ${levelName.trim()} (${month})`
