import { AppError } from "../../shared/errors/app-error.js";
class MessagesService {
    constructor(messagesRepository, chatsRepository, authRepository) {
        this.messagesRepository = messagesRepository;
        this.chatsRepository = chatsRepository;
        this.authRepository = authRepository;
    }
    buildReceiptsSummary(chat, senderId, message) {
        const targetParticipantIds = chat.participantIds.filter((participantId) => participantId !== senderId);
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
    resolveStatusForViewer(requesterUserId, senderId, status, receipts) {
        if (requesterUserId === senderId) {
            return (status ?? 'sent');
        }
        if (receipts?.readBy?.[requesterUserId]) {
            return 'read';
        }
        if (receipts?.deliveredBy?.[requesterUserId]) {
            return 'delivered';
        }
        return 'delivered';
    }
    async getMessagesByChat(userId, chatId) {
        return this.getMessagesByChatPaginated(userId, chatId, {});
    }
    async getMessagesByChatPaginated(userId, chatId, options) {
        const chat = await this.chatsRepository.findById(chatId);
        if (!chat || !chat.participantIds.includes(userId)) {
            throw new AppError('Chat not found', 404);
        }
        const allMessages = await this.messagesRepository.findByChatId(chatId);
        const limit = Math.max(1, Math.min(options.limit ?? 50, 100));
        const beforeIndex = options.before ? allMessages.findIndex((message) => message.id === options.before) : allMessages.length;
        const upperBound = beforeIndex >= 0 ? beforeIndex : allMessages.length;
        const eligible = allMessages.slice(0, upperBound);
        const messages = eligible.slice(Math.max(eligible.length - limit, 0));
        const hasMore = eligible.length > messages.length;
        const nextCursor = hasMore ? messages[0]?.id ?? null : null;
        const isGroupChat = chat.kind === 'group';
        return {
            messages: await Promise.all(messages.map(async (message) => {
                const receipts = this.buildReceiptsSummary(chat, message.senderId, message);
                const resolvedStatus = this.resolveStatusForViewer(userId, message.senderId, message.status, message.receipts);
                const baseMessage = {
                    id: message.id,
                    messageId: message.id,
                    chatId: message.chatId,
                    author: message.senderId === userId ? 'me' : 'other',
                    text: message.text,
                    sentAt: message.sentAt,
                    status: resolvedStatus,
                    receipts,
                };
                if (!isGroupChat) {
                    return baseMessage;
                }
                const sender = await this.authRepository.findById(message.senderId);
                const displayName = sender?.displayName;
                const senderName = displayName ?? sender?.name ?? sender?.username ?? 'Unknown';
                const senderUsername = sender?.username ?? senderName;
                return {
                    ...baseMessage,
                    senderName,
                    senderUsername,
                    sender: {
                        name: senderName,
                        username: senderUsername,
                    },
                };
            })),
            nextCursor,
        };
    }
    async createMessage(input) {
        if (input.clientId) {
            const duplicated = await this.messagesRepository.findByClientId(input.chatId, input.senderId, input.clientId);
            if (duplicated) {
                return duplicated;
            }
        }
        return this.messagesRepository.create(input);
    }
    async markMessageAsDelivered(userId, chatId, messageId, deliveredAt) {
        const chat = await this.chatsRepository.findById(chatId);
        if (!chat || !chat.participantIds.includes(userId)) {
            throw new AppError('Chat not found', 404);
        }
        const message = await this.messagesRepository.markAsDelivered(chatId, userId, messageId, deliveredAt);
        if (!message) {
            throw new AppError('Message not found', 404);
        }
        const receipts = this.buildReceiptsSummary(chat, message.senderId, message);
        return {
            chatId,
            messageId: message.id,
            senderId: message.senderId,
            status: message.status ?? 'sent',
            updatedAt: deliveredAt ?? new Date().toISOString(),
            receipts,
        };
    }
    async markChatAsRead(userId, chatId, options) {
        const chat = await this.chatsRepository.findById(chatId);
        if (!chat || !chat.participantIds.includes(userId)) {
            throw new AppError('Chat not found', 404);
        }
        const readResult = await this.messagesRepository.markAsReadUpTo(chatId, userId, options?.upToMessageId, options?.readAt);
        const updatedMessages = readResult.updatedMessages;
        await this.chatsRepository.markChatRead(chatId, userId);
        return {
            chatId,
            messageId: readResult.lastReadMessageId,
            readAt: options?.readAt ?? new Date().toISOString(),
            updatedMessages,
            unreadCount: 0,
            updatedMessageIds: readResult.updatedMessageIds,
        };
    }
}

export { MessagesService };
