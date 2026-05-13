import { db } from "../../config/in-memory-db.js";
import { getMongoDb, isMongoEnabled } from "../../config/mongo.js";
class InMemoryMessagesRepository {
    computeReceiptSummary(chat, message) {
        const targetParticipantIds = chat.participantIds.filter((participantId) => participantId !== message.senderId);
        const deliveredBy = message.receipts?.deliveredBy ?? {};
        const readBy = message.receipts?.readBy ?? {};
        const deliveredCount = targetParticipantIds.filter((participantId) => Boolean(deliveredBy[participantId])).length;
        const readCount = targetParticipantIds.filter((participantId) => Boolean(readBy[participantId])).length;
        const participantCount = targetParticipantIds.length;
        return {
            deliveredCount,
            readCount,
            participantCount,
            allDelivered: participantCount > 0 ? deliveredCount >= participantCount : true,
            allRead: participantCount > 0 ? readCount >= participantCount : true,
        };
    }
    refreshMessageStatus(chat, message) {
        const receipts = this.computeReceiptSummary(chat, message);
        if (receipts.participantCount === 0) {
            message.status = 'sent';
            return message;
        }
        if (receipts.allRead) {
            message.status = 'read';
            return message;
        }
        if (receipts.allDelivered) {
            message.status = 'delivered';
            return message;
        }
        message.status = 'sent';
        return message;
    }
    async findByChatId(chatId) {
        if (isMongoEnabled()) {
            return await getMongoDb().collection('messages').find({ chatId }, { projection: { _id: 0 }, sort: { sentAt: 1 } }).toArray();
        }
        return db.messages
            .filter((message) => message.chatId === chatId)
            .sort((a, b) => a.sentAt.localeCompare(b.sentAt));
    }
    async findLastByChatId(chatId) {
        const messages = await this.findByChatId(chatId);
        return messages[messages.length - 1] ?? null;
    }
    async findById(chatId, messageId) {
        if (isMongoEnabled()) {
            const message = await getMongoDb().collection('messages').findOne({ chatId, id: messageId }, { projection: { _id: 0 } });
            return message ?? null;
        }
        const message = db.messages.find((item) => item.chatId === chatId && item.id === messageId);
        return message ?? null;
    }
    async findByClientId(chatId, senderId, clientId) {
        if (isMongoEnabled()) {
            const message = await getMongoDb().collection('messages').findOne({ chatId, senderId, clientId }, { projection: { _id: 0 } });
            return message ?? null;
        }
        const message = db.messages.find((item) => {
            return item.chatId === chatId && item.senderId === senderId && item.clientId === clientId;
        });
        return message ?? null;
    }
    async create(input) {
        if (isMongoEnabled()) {
            const messagesCollection = getMongoDb().collection('messages');
            const chatsCollection = getMongoDb().collection('chats');
            const message = {
                id: `m-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
                chatId: input.chatId,
                senderId: input.senderId,
                text: input.text,
                sentAt: input.sentAt,
                updatedAt: input.sentAt,
                status: 'sent',
                clientId: input.clientId,
                receipts: {
                    deliveredBy: {},
                    readBy: {},
                },
            };
            await messagesCollection.insertOne(message);
            const chat = await chatsCollection.findOne({ id: input.chatId }, { projection: { _id: 0 } });
            if (chat) {
                const unreadCountByUser = { ...(chat.unreadCountByUser ?? {}) };
                for (const participantId of chat.participantIds) {
                    if (participantId === input.senderId) {
                        unreadCountByUser[participantId] = unreadCountByUser[participantId] ?? 0;
                    }
                    else {
                        unreadCountByUser[participantId] = (unreadCountByUser[participantId] ?? 0) + 1;
                    }
                }
                await chatsCollection.updateOne({ id: input.chatId }, { $set: { unreadCountByUser, updatedAt: input.sentAt } });
            }
            return message;
        }
        const nextSequence = db.messages.length + 1;
        const message = {
            id: `m-${3000 + nextSequence}`,
            chatId: input.chatId,
            senderId: input.senderId,
            text: input.text,
            sentAt: input.sentAt,
            updatedAt: input.sentAt,
            status: 'sent',
            clientId: input.clientId,
            receipts: {
                deliveredBy: {},
                readBy: {},
            },
        };
        db.messages.push(message);
        const chat = db.chats.find((item) => item.id === input.chatId);
        if (chat) {
            chat.participantIds.forEach((participantId) => {
                if (participantId === input.senderId) {
                    chat.unreadCountByUser[participantId] = chat.unreadCountByUser[participantId] ?? 0;
                    return;
                }
                const currentUnread = chat.unreadCountByUser[participantId] ?? 0;
                chat.unreadCountByUser[participantId] = currentUnread + 1;
            });
            chat.updatedAt = input.sentAt;
        }
        return message;
    }
    async markAsDelivered(chatId, userId, messageId, deliveredAt) {
        if (isMongoEnabled()) {
            const chatsCollection = getMongoDb().collection('chats');
            const messagesCollection = getMongoDb().collection('messages');
            const chat = await chatsCollection.findOne({ id: chatId }, { projection: { _id: 0 } });
            if (!chat) {
                return null;
            }
            const message = await messagesCollection.findOne({ chatId, id: messageId }, { projection: { _id: 0 } });
            if (!message) {
                return null;
            }
            if (message.senderId !== userId) {
                message.receipts = message.receipts ?? { deliveredBy: {}, readBy: {} };
                if (!message.receipts.deliveredBy[userId]) {
                    message.receipts.deliveredBy[userId] = deliveredAt ?? new Date().toISOString();
                }
            }
            this.refreshMessageStatus(chat, message);
            await messagesCollection.updateOne({ chatId, id: messageId }, { $set: message });
            return message;
        }
        const chat = db.chats.find((item) => item.id === chatId);
        if (!chat) {
            return null;
        }
        const message = db.messages.find((item) => item.chatId === chatId && item.id === messageId);
        if (!message) {
            return null;
        }
        if (message.senderId === userId) {
            return this.refreshMessageStatus(chat, message);
        }
        message.receipts = message.receipts ?? { deliveredBy: {}, readBy: {} };
        if (!message.receipts.deliveredBy[userId]) {
            message.receipts.deliveredBy[userId] = deliveredAt ?? new Date().toISOString();
        }
        this.refreshMessageStatus(chat, message);
        return message;
    }
    async markAsReadUpTo(chatId, userId, upToMessageId, readAt) {
        if (isMongoEnabled()) {
            const chatsCollection = getMongoDb().collection('chats');
            const messagesCollection = getMongoDb().collection('messages');
            const chat = await chatsCollection.findOne({ id: chatId }, { projection: { _id: 0 } });
            if (!chat) {
                return { updatedMessages: 0, updatedMessageIds: [] };
            }
            const messages = await this.findByChatId(chatId);
            const targetIndex = upToMessageId ? messages.findIndex((item) => item.id === upToMessageId) : messages.length - 1;
            const maxIndex = targetIndex >= 0 ? targetIndex : messages.length - 1;
            const now = readAt ?? new Date().toISOString();
            let updatedMessages = 0;
            let lastReadMessageId;
            const updatedMessageIds = [];
            for (let index = 0; index <= maxIndex; index += 1) {
                const message = messages[index];
                if (!message || message.senderId === userId) {
                    continue;
                }
                message.receipts = message.receipts ?? { deliveredBy: {}, readBy: {} };
                if (!message.receipts.deliveredBy[userId]) {
                    message.receipts.deliveredBy[userId] = now;
                }
                if (!message.receipts.readBy[userId]) {
                    message.receipts.readBy[userId] = now;
                    message.updatedAt = now;
                    updatedMessages += 1;
                    updatedMessageIds.push(message.id);
                }
                this.refreshMessageStatus(chat, message);
                await messagesCollection.updateOne({ chatId, id: message.id }, { $set: message });
                lastReadMessageId = message.id;
            }
            return { updatedMessages, lastReadMessageId, updatedMessageIds };
        }
        const chat = db.chats.find((item) => item.id === chatId);
        if (!chat) {
            return { updatedMessages: 0, updatedMessageIds: [] };
        }
        const messages = await this.findByChatId(chatId);
        const targetIndex = upToMessageId ? messages.findIndex((item) => item.id === upToMessageId) : messages.length - 1;
        const maxIndex = targetIndex >= 0 ? targetIndex : messages.length - 1;
        const now = readAt ?? new Date().toISOString();
        let updatedMessages = 0;
        let lastReadMessageId;
        const updatedMessageIds = [];
        for (let index = 0; index <= maxIndex; index += 1) {
            const message = messages[index];
            if (!message || message.senderId === userId) {
                continue;
            }
            message.receipts = message.receipts ?? { deliveredBy: {}, readBy: {} };
            if (!message.receipts.deliveredBy[userId]) {
                message.receipts.deliveredBy[userId] = now;
            }
            if (!message.receipts.readBy[userId]) {
                message.receipts.readBy[userId] = now;
                message.updatedAt = now;
                updatedMessages += 1;
                updatedMessageIds.push(message.id);
            }
            this.refreshMessageStatus(chat, message);
            lastReadMessageId = message.id;
        }
        return { updatedMessages, lastReadMessageId, updatedMessageIds };
    }
    async markAsRead(chatId, userId, messageId) {
        const result = await this.markAsReadUpTo(chatId, userId, messageId);
        return result.updatedMessages;
    }
}

export { InMemoryMessagesRepository };
