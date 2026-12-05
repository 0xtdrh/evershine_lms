'use client'

/**
 * S331 (speed, owner 5/12): the dashboard layout sends the person's role + effective permissions WITH the page.
 * They go into the query cache before any screen renders, so a screen asks for its data at once instead of
 * waiting for the session request and then the permissions request (two round trips on a phone).
 */
import { useState } from 'react'
import queryClient from '@/lib/query-client'
import type { MyPermissions } from '@/lib/me/permissions'

let seededRole: string | null = null
/** the role sent with the page (until the session request answers) */
export const pageRole = () => seededRole

export function PageSeed({ role, perms }: { role: string | null; perms: MyPermissions | null }) {
  useState(() => {
    seededRole = perms ? role : null
    if (role && perms) queryClient.setQueryData(['my-permissions', role], perms)
    return null
  })
  return null
}
