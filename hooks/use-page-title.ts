'use client'

/**
 * S50 (owner 28/11): a page may give itself a more exact name than its menu item (e.g. «جواز يوسف» instead of «جوازي»
 * when staff open a student's passport). The dashboard layout uses it for the browser tab and the last breadcrumb.
 */

import { useEffect } from 'react'

export const PAGE_TITLE_EVENT = 'tn-page-title'

export function usePageTitle(title: string | null | undefined) {
  useEffect(() => {
    if (!title) return
    window.dispatchEvent(new CustomEvent(PAGE_TITLE_EVENT, { detail: title }))
    return () => { window.dispatchEvent(new CustomEvent(PAGE_TITLE_EVENT, { detail: null })) }
  }, [title])
}
