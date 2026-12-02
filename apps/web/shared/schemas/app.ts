import { z } from 'zod'

export const appInput = z.strictObject({
  name: z.string().trim().min(1).refine(value => Array.from(value).length <= 100),
})
