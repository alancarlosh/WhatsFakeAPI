import { z } from "zod";
export const joinChatSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
});
export const sendMessageSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
    clientId: z.string().min(1, 'clientId is required'),
    text: z.string().min(1, 'text is required').max(4000, 'text too long'),
    sentAt: z.string().datetime(),
});
export const deliveredSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
    messageId: z.string().min(1, 'messageId is required'),
    deliveredAt: z.string().datetime().optional(),
});
export const typingSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
    userId: z.string().min(1, 'userId is required'),
    isTyping: z.boolean(),
});
export const readSchema = z.object({
    chatId: z.string().min(1, 'chatId is required'),
    messageId: z.string().min(1).optional(),
    upToMessageId: z.string().min(1).optional(),
    readAt: z.string().datetime().optional(),
});
