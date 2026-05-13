import { z } from "zod";
export const groupIdParamSchema = z.object({
    groupId: z.string().min(1, 'groupId is required'),
});
export const groupMemberParamSchema = z.object({
    groupId: z.string().min(1, 'groupId is required'),
    userId: z.string().min(1, 'userId is required'),
});
export const addGroupMemberSchema = z.object({
    userId: z.string().min(1).optional(),
    memberId: z.string().min(1).optional(),
    targetUserId: z.string().min(1).optional(),
    username: z.string().min(1).optional(),
    targetUsername: z.string().min(1).optional(),
    role: z.enum(['owner', 'admin', 'member', 'readonly']).optional(),
}).refine((body) => Boolean(body.userId || body.memberId || body.targetUserId || body.username || body.targetUsername), {
    message: 'userId or memberId or targetUserId or username or targetUsername is required',
});
export const updateGroupRoleSchema = z.object({
    role: z.enum(['owner', 'admin', 'member', 'readonly']),
});
