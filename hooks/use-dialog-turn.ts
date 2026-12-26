'use client'
/**
 * S706 (owner 11/12): the windows that open by themselves (agreements → group rules → spotlight → birthday) show ONE AT A
 * TIME, in that order. Each one marks itself with `data-turn="<rank>"`; a window waits while a window with a lower rank
 * (or any other open dialog / sheet) is on the screen. Pure DOM check every second — no shared state to keep in sync.
 */
import { useEffect, useState } from 'react'

// S851 (owner): + late fees, the parents' questionnaire and the first-visit tour — a new account no longer gets 3 windows on top of each other
export const TURN = { AGREEMENTS: 1, GROUP_RULES: 2, SPOTLIGHT: 3, FEES: 4, FEEDBACK: 5, TOUR: 6, BIRTHDAY: 7, SCREEN_TOUR: 8 } as const

/** true when nothing that should come first is open (this window may show now). */
export function useDialogTurn(rank: number, active = true): boolean {
  const [free, setFree] = useState(false)
  useEffect(() => {
    if (!active) return
    const check = () => {
      const ranked = [...document.querySelectorAll<HTMLElement>('[data-turn]')].some((el) => Number(el.dataset.turn) < rank)
      // any other dialog / sheet a person opened (not one of ours) also comes first
      const other = !!document.querySelector('[data-slot="dialog-content"], [role="dialog"]:not([data-turn]):not([data-spotlight])')
      setFree(!ranked && !other)
    }
    check()
    const t = setInterval(check, 1000)
    return () => clearInterval(t)
  }, [rank, active])
  return free
}
