/**
 * S2519 (night 25/12): the screens propose «today» from the clock of the phone. The server's own time comes with every answer
 * (header `date`), so a device that is wrong by more than some minutes is told once. The saved time was always the server's.
 */
export const PHONE_CLOCK_EVENT = 'tn-phone-clock'
export const CLOCK_SLACK_MINUTES = 10

/** Minutes the device is ahead of the server (negative = behind); null = no usable header. */
export function minutesAhead(header: string | null | undefined, now = Date.now()): number | null {
  const at = Date.parse(header ?? '')
  return Number.isNaN(at) ? null : Math.round((now - at) / 60_000)
}

/** The sentence for the person, or null when the clock is good enough. */
export function clockWarning(ahead: number): { en: string; ar: string } | null {
  if (Math.abs(ahead) <= CLOCK_SLACK_MINUTES) return null
  return {
    en: `The clock of this device is ${ahead > 0 ? 'ahead' : 'behind'}. Set date and time to automatic, or the day on the screens may be wrong.`,
    ar: `ساعة الجهاز ده ${ahead > 0 ? 'سابقة' : 'متأخرة'}. خلّي التاريخ والوقت أوتوماتيك، وإلا اليوم اللي بيظهر في الشاشات ممكن يطلع غلط.`,
  }
}

export function noteServerTime(header: string | null | undefined) {
  if (typeof window === 'undefined') return
  const ahead = minutesAhead(header)
  if (ahead !== null && clockWarning(ahead)) window.dispatchEvent(new CustomEvent(PHONE_CLOCK_EVENT, { detail: ahead }))
}
