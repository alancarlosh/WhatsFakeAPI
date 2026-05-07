import { db } from "../../config/in-memory-db.js";
class InMemoryChatsRepository {
    async findByUserId(userId) {
        return db.chats.filter((chat) => chat.participantIds.includes(userId));
    }
    async findById(chatId) {
        const chat = db.chats.find((item) => item.id === chatId);
        return chat ?? null;
    }
    async findDirectByParticipantIds(firstUserId, secondUserId) {
        const chat = db.chats.find((item) => {
            if (item.kind === 'group') {
                return false;
            }
            if (item.participantIds.length !== 2) {
                return false;
            }
            const sortedParticipants = [...item.participantIds].sort();
            const sortedInput = [firstUserId, secondUserId].sort();
            return (sortedParticipants[0] === sortedInput[0] && sortedParticipants[1] === sortedInput[1]);
        });
        return chat ?? null;
    }
    async createDirectChat(firstUserId, secondUserId) {
        const now = new Date().toISOString();
        const chat = {
            id: `chat-${db.chats.length + 1}`,
            kind: 'direct',
            updatedAt: now,
            participantIds: [firstUserId, secondUserId],
            unreadCountByUser: {
                [firstUserId]: 0,
                [secondUserId]: 0,
            },
            pinnedByUser: {
                [firstUserId]: false,
                [secondUserId]: false,
            },
        };
        db.chats.push(chat);
        return chat;
    }
    async createGroupChat(ownerUserId, input) {
        const now = new Date().toISOString();
        const participants = Array.from(new Set([ownerUserId, ...input.participantIds]));
        const unreadCountByUser = {};
        const pinnedByUser = {};
        for (const participantId of participants) {
            unreadCountByUser[participantId] = 0;
            pinnedByUser[participantId] = false;
        }
        const chat = {
            id: `chat-${db.chats.length + 1}`,
            kind: 'group',
            name: input.name,
            title: input.name,
            updatedAt: now,
            participantIds: participants,
            memberRoles: participants.reduce((acc, participantId) => {
                acc[participantId] = participantId === ownerUserId ? 'owner' : 'member';
                return acc;
            }, {}),
            unreadCountByUser,
            pinnedByUser,
        };
        db.chats.push(chat);
        return chat;
    }
    async addGroupMember(groupId, userId, role) {
        const chat = db.chats.find((item) => item.id === groupId && item.kind === 'group');
        if (!chat) {
            return null;
        }
        if (!chat.participantIds.includes(userId)) {
            chat.participantIds.push(userId);
        }
        chat.unreadCountByUser[userId] = chat.unreadCountByUser[userId] ?? 0;
        chat.pinnedByUser[userId] = chat.pinnedByUser[userId] ?? false;
        chat.memberRoles = chat.memberRoles ?? {};
        chat.memberRoles[userId] = role;
        return chat;
    }
    async removeGroupMember(groupId, userId) {
        const chat = db.chats.find((item) => item.id === groupId && item.kind === 'group');
        if (!chat) {
            return null;
        }
        chat.participantIds = chat.participantIds.filter((participantId) => participantId !== userId);
        delete chat.unreadCountByUser[userId];
        delete chat.pinnedByUser[userId];
        if (chat.memberRoles) {
            delete chat.memberRoles[userId];
        }
        return chat;
    }
    async updateGroupMemberRole(groupId, userId, role) {
        const chat = db.chats.find((item) => item.id === groupId && item.kind === 'group');
        if (!chat) {
            return null;
        }
        chat.memberRoles = chat.memberRoles ?? {};
        chat.memberRoles[userId] = role;
        return chat;
    }
    async markChatRead(chatId, userId) {
        const chat = db.chats.find((item) => item.id === chatId);
        if (!chat) {
            return;
        }
        chat.unreadCountByUser[userId] = 0;
    }
}

export { InMemoryChatsRepository };
