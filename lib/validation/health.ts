import { z } from 'zod'

/** S2664: allergy / health condition the family writes. As long as Student.medicalNotes allows. */
export const HEALTH_MAX = 190
export const healthNote = z.string().trim().max(HEALTH_MAX, `Up to ${HEALTH_MAX} letters: write the most important · لحد ${HEALTH_MAX} حرف: اكتب الأهم`).nullish()
