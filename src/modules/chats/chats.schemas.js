import { z } from "zod";
export const chatIdParamSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
});
export const listChatsQuerySchema = z.object({
    limit: z.coerce.number().int().positive().max(100).optional(),
    cursor: z.string().min(1).optional(),
});
export const createChatSchema = z
    .object({
    contactId: z.string().min(1).optional(),
    userId: z.string().min(1).optional(),
    targetUserId: z.string().min(1).optional(),
    username: z.string().min(1).optional(),
    targetUsername: z.string().min(1).optional(),
})
    .refine((body) => Boolean(body.contactId || body.userId || body.targetUserId || body.username || body.targetUsername), {
    message: 'contactId or userId or targetUserId or username or targetUsername is required',
});
export const createDirectChatSchema = z
    .object({
    targetUserId: z.string().min(1).optional(),
    userId: z.string().min(1).optional(),
    contactId: z.string().min(1).optional(),
    username: z.string().min(1).optional(),
    targetUsername: z.string().min(1).optional(),
})
    .refine((body) => Boolean(body.targetUserId || body.userId || body.contactId || body.username || body.targetUsername), {
    message: 'targetUserId or userId or contactId or username or targetUsername is required',
});
export const createGroupSchema = z
    .object({
    name: z.string().min(1).optional(),
    title: z.string().min(1).optional(),
    memberIds: z.array(z.string().min(1)).optional(),
    participants: z.array(z.string().min(1)).optional(),
})
    .refine((body) => Boolean(body.name || body.title), {
    message: 'name or title is required',
});
export const markChatReadSchema = z.object({
    upToMessageId: z.string().min(1).optional(),
    messageId: z.string().min(1).optional(),
    readAt: z.string().datetime().optional(),
});
