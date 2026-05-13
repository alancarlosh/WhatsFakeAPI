import { db } from "../../config/in-memory-db.js";
import { getMongoDb, isMongoEnabled } from "../../config/mongo.js";
class InMemoryChatsRepository {
    async findByUserId(userId) {
        if (isMongoEnabled()) {
            const chats = await getMongoDb().collection('chats').find({ participantIds: userId }, { projection: { _id: 0 } }).toArray();
            return chats;
        }
        return db.chats.filter((chat) => chat.participantIds.includes(userId));
    }
    async findById(chatId) {
        if (isMongoEnabled()) {
            const chat = await getMongoDb().collection('chats').findOne({ id: chatId }, { projection: { _id: 0 } });
            return chat ?? null;
        }
        const chat = db.chats.find((item) => item.id === chatId);
        return chat ?? null;
    }
    async findDirectByParticipantIds(firstUserId, secondUserId) {
        if (isMongoEnabled()) {
            const chats = await getMongoDb()
                .collection('chats')
                .find({
                kind: { $ne: 'group' },
                participantIds: { $all: [firstUserId, secondUserId] },
            }, { projection: { _id: 0 } })
                .toArray();
            return chats.find((chat) => chat.participantIds.length === 2) ?? null;
        }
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
        if (isMongoEnabled()) {
            const now = new Date().toISOString();
            const chat = {
                id: `chat-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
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
            await getMongoDb().collection('chats').insertOne(chat);
            return chat;
        }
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
        if (isMongoEnabled()) {
            const now = new Date().toISOString();
            const participants = Array.from(new Set([ownerUserId, ...input.participantIds]));
            const unreadCountByUser = {};
            const pinnedByUser = {};
            for (const participantId of participants) {
                unreadCountByUser[participantId] = 0;
                pinnedByUser[participantId] = false;
            }
            const chat = {
                id: `chat-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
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
            await getMongoDb().collection('chats').insertOne(chat);
            return chat;
        }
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
        if (isMongoEnabled()) {
            const chats = getMongoDb().collection('chats');
            const chat = await chats.findOne({ id: groupId, kind: 'group' });
            if (!chat) {
                return null;
            }
            const updated = {
                ...chat,
                participantIds: chat.participantIds.includes(userId) ? chat.participantIds : [...chat.participantIds, userId],
                unreadCountByUser: { ...(chat.unreadCountByUser ?? {}), [userId]: chat.unreadCountByUser?.[userId] ?? 0 },
                pinnedByUser: { ...(chat.pinnedByUser ?? {}), [userId]: chat.pinnedByUser?.[userId] ?? false },
                memberRoles: { ...(chat.memberRoles ?? {}), [userId]: role },
            };
            await chats.updateOne({ id: groupId }, { $set: updated });
            delete updated._id;
            return updated;
        }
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
        if (isMongoEnabled()) {
            const chats = getMongoDb().collection('chats');
            const chat = await chats.findOne({ id: groupId, kind: 'group' });
            if (!chat) {
                return null;
            }
            const updated = {
                ...chat,
                participantIds: chat.participantIds.filter((participantId) => participantId !== userId),
                unreadCountByUser: { ...(chat.unreadCountByUser ?? {}) },
                pinnedByUser: { ...(chat.pinnedByUser ?? {}) },
                memberRoles: { ...(chat.memberRoles ?? {}) },
            };
            delete updated.unreadCountByUser[userId];
            delete updated.pinnedByUser[userId];
            delete updated.memberRoles[userId];
            await chats.updateOne({ id: groupId }, { $set: updated });
            delete updated._id;
            return updated;
        }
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
        if (isMongoEnabled()) {
            const chats = getMongoDb().collection('chats');
            const chat = await chats.findOne({ id: groupId, kind: 'group' });
            if (!chat) {
                return null;
            }
            const updated = {
                ...chat,
                memberRoles: { ...(chat.memberRoles ?? {}), [userId]: role },
            };
            await chats.updateOne({ id: groupId }, { $set: updated });
            delete updated._id;
            return updated;
        }
        const chat = db.chats.find((item) => item.id === groupId && item.kind === 'group');
        if (!chat) {
            return null;
        }
        chat.memberRoles = chat.memberRoles ?? {};
        chat.memberRoles[userId] = role;
        return chat;
    }
    async markChatRead(chatId, userId) {
        if (isMongoEnabled()) {
            await getMongoDb().collection('chats').updateOne({ id: chatId }, { $set: { [`unreadCountByUser.${userId}`]: 0 } });
            return;
        }
        const chat = db.chats.find((item) => item.id === chatId);
        if (!chat) {
            return;
        }
        chat.unreadCountByUser[userId] = 0;
    }
}

export { InMemoryChatsRepository };
