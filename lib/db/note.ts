/**
 * S2723: a line the system adds to a note that is already there. The column takes 191 letters: a note that was full made the whole
 * action fail (a child moved between groups a few times could not be moved again). The new line always fits; the old words are cut.
 */
export const NOTE_MAX = 191
export function addToNote(old: string | null | undefined, line: string, max = NOTE_MAX): string {
  const cut = (s: string, n: number) => (s.length <= n ? s : n < 2 ? '' : `${s.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '')}…`)
  const last = cut(line, max), before = cut(old ?? '', max - last.length - 1)
  return before ? `${before}\n${last}` : last
}
