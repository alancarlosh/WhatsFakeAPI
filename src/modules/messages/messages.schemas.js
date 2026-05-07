import { z } from "zod";
export const listMessagesQuerySchema = z.object({
    before: z.string().min(1).optional(),
    limit: z.coerce.number().int().positive().max(100).optional(),
});
