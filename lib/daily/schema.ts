/** N1: the body of a game from the maker tool (shared by POST /api/daily/games and PATCH /api/daily/games/[id]). */
import { z } from 'zod'
export const gameBody = z.object({
  template: z.string().max(12), titleAr: z.string().trim().min(1).max(120), titleEn: z.string().trim().max(120).default(''), data: z.unknown(),
  skill: z.string().max(20), ageMin: z.number().int(), ageMax: z.number().int(), difficulty: z.number().int(),
  /** S1917: a picture and a recorded voice of the task, from the library */
  imageId: z.string().max(40).regex(/^[a-z0-9]+$/i).nullish(), voiceId: z.string().max(40).regex(/^[a-z0-9]+$/i).nullish(),
})
