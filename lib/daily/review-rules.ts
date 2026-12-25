/**
 * After a game is published (S1924) and while it is tried on a few children (S1921) — PURE.
 * OPENED = a child opened the game; PLAYED = he finished it. «Left» = opened and never finished that day.
 */
export const MIN_PLAYS = 20
export type GameFlag = 'TOO_HARD' | 'LEFT' | 'TOO_EASY'
export interface GameNumbers { opened: number; played: number; solved: number; avgSeconds: number | null }
export const leftPct = (n: GameNumbers) => (n.opened > 0 ? Math.max(0, Math.round(((n.opened - Math.min(n.played, n.opened)) / n.opened) * 100)) : null)
export const solvedPct = (n: GameNumbers) => (n.played > 0 ? Math.round((n.solved / n.played) * 100) : null)

/** What the numbers of the last 30 days say; nothing is said before 20 children tried (a few unlucky tries prove nothing). */
export function gameFlag(n: GameNumbers): GameFlag | null {
  const left = leftPct(n), solved = solvedPct(n)
  if (n.played >= MIN_PLAYS && solved !== null && solved < 30) return 'TOO_HARD'
  if (n.opened >= MIN_PLAYS && left !== null && left >= 40) return 'LEFT'
  if (n.played >= MIN_PLAYS && solved !== null && solved >= 98) return 'TOO_EASY'
  return null
}
export const FLAG_TEXT: Record<GameFlag, [string, string]> = {
  TOO_HARD: ['Too hard: fewer than 3 in 10 solve it', 'صعبة زيادة: أقل من 3 من كل 10 بيحلّوها'],
  LEFT: ['Many children open it and leave', 'أطفال كتير بيفتحوها ويسيبوها'],
  TOO_EASY: ['Too easy: nearly everyone solves it', 'سهلة زيادة: تقريبًا الكل بيحلّها'],
}
/** S1921 (a switch, off): how many more children must try it before it may be published; 0 = may be published. */
export const trialLeft = (s: { on?: boolean; children?: number }, played: number) => (s.on ? Math.max(0, (s.children ?? 0) - played) : 0)
