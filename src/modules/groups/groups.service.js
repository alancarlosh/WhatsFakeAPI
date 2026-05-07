import { AppError } from "../../shared/errors/app-error.js";
function toMembers(chat) {
    return chat.participantIds.map((participantId) => ({
        userId: participantId,
        role: chat.memberRoles?.[participantId] ?? 'member',
    }));
}
class GroupsService {
    constructor(chatsRepository, authRepository) {
        this.chatsRepository = chatsRepository;
        this.authRepository = authRepository;
    }
    async getGroupOrThrow(groupId) {
        const chat = await this.chatsRepository.findById(groupId);
        if (!chat || chat.kind !== 'group') {
            throw new AppError('Group not found', 404);
        }
        return chat;
    }
    assertCanManageRoles(actorRole, targetRole, nextRole) {
        if (actorRole === 'owner') {
            return;
        }
        if (actorRole === 'admin') {
            if (targetRole === 'owner' || targetRole === 'admin') {
                throw new AppError('Admin cannot change owner/admin role', 403);
            }
            if (nextRole === 'owner' || nextRole === 'admin') {
                throw new AppError('Admin cannot promote to owner/admin', 403);
            }
            return;
        }
        throw new AppError('Forbidden', 403);
    }
    async updateMemberRole(requesterUserId, groupId, targetUserId, role) {
        const chat = await this.getGroupOrThrow(groupId);
        if (!chat.participantIds.includes(requesterUserId)) {
            throw new AppError('Group not found', 404);
        }
        if (!chat.participantIds.includes(targetUserId)) {
            throw new AppError('Member not found', 404);
        }
        const actorRole = chat.memberRoles?.[requesterUserId] ?? 'member';
        const targetRole = chat.memberRoles?.[targetUserId] ?? 'member';
        this.assertCanManageRoles(actorRole, targetRole, role);
        const updated = await this.chatsRepository.updateGroupMemberRole(groupId, targetUserId, role);
        if (!updated) {
            throw new AppError('Group not found', 404);
        }
        return {
            groupId,
            userId: targetUserId,
            role,
            members: toMembers(updated),
        };
    }
    async addMember(requesterUserId, groupId, payload) {
        const chat = await this.getGroupOrThrow(groupId);
        if (!chat.participantIds.includes(requesterUserId)) {
            throw new AppError('Group not found', 404);
        }
        const targetUserId = payload.targetUserId ?? payload.userId ?? payload.memberId;
        if (!targetUserId) {
            throw new AppError('userId or memberId or targetUserId is required', 400);
        }
        const targetUser = await this.authRepository.findById(targetUserId);
        if (!targetUser) {
            throw new AppError('User not found', 404);
        }
        const actorRole = chat.memberRoles?.[requesterUserId] ?? 'member';
        const nextRole = payload.role ?? 'member';
        if (actorRole === 'readonly' || actorRole === 'member') {
            throw new AppError('Forbidden', 403);
        }
        if (actorRole === 'admin' && (nextRole === 'admin' || nextRole === 'owner')) {
            throw new AppError('Admin cannot assign owner/admin', 403);
        }
        const updated = await this.chatsRepository.addGroupMember(groupId, targetUserId, nextRole);
        if (!updated) {
            throw new AppError('Group not found', 404);
        }
        return {
            groupId,
            userId: targetUserId,
            role: nextRole,
            members: toMembers(updated),
        };
    }
    async listMembers(requesterUserId, groupId) {
        const chat = await this.getGroupOrThrow(groupId);
        if (!chat.participantIds.includes(requesterUserId)) {
            throw new AppError('Group not found', 404);
        }
        const members = await Promise.all(chat.participantIds.map(async (participantId) => {
            const user = await this.authRepository.findById(participantId);
            return {
                userId: participantId,
                name: user?.name ?? participantId,
                username: user?.username ?? participantId,
                role: chat.memberRoles?.[participantId] ?? 'member',
            };
        }));
        return { groupId, members };
    }
    async removeMember(requesterUserId, groupId, targetUserId) {
        const chat = await this.getGroupOrThrow(groupId);
        if (!chat.participantIds.includes(requesterUserId)) {
            throw new AppError('Group not found', 404);
        }
        if (!chat.participantIds.includes(targetUserId)) {
            throw new AppError('Member not found', 404);
        }
        const actorRole = chat.memberRoles?.[requesterUserId] ?? 'member';
        const targetRole = chat.memberRoles?.[targetUserId] ?? 'member';
        if (targetRole === 'owner') {
            throw new AppError('Cannot remove owner', 400);
        }
        if (actorRole === 'readonly' || actorRole === 'member') {
            throw new AppError('Forbidden', 403);
        }
        if (actorRole === 'admin' && targetRole === 'admin') {
            throw new AppError('Admin cannot remove admin', 403);
        }
        const updated = await this.chatsRepository.removeGroupMember(groupId, targetUserId);
        if (!updated) {
            throw new AppError('Group not found', 404);
        }
        return {
            groupId,
            userId: targetUserId,
            members: toMembers(updated),
        };
    }
}

export { GroupsService };
