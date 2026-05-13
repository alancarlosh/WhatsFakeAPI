import { AppError } from "../../shared/errors/app-error.js";
class ChatsService {
    constructor(chatsRepository, authRepository, messagesRepository) {
        this.chatsRepository = chatsRepository;
        this.authRepository = authRepository;
        this.messagesRepository = messagesRepository;
    }
    buildCursor(updatedAt, chatId) {
        return `${updatedAt}|${chatId}`;
    }
    async getChatsForUser(userId, options) {
        const chats = (await this.chatsRepository.findByUserId(userId)).filter((chat) => chat.id !== 'system');
        const result = await Promise.all(chats.map(async (chat) => {
            const lastMessage = await this.messagesRepository.findLastByChatId(chat.id);
            const updatedAt = lastMessage?.sentAt ?? chat.updatedAt ?? new Date(0).toISOString();
            const normalizedLastMessage = lastMessage
                ? {
                    id: lastMessage.id,
                    author: (lastMessage.senderId === userId ? 'me' : 'other'),
                    text: lastMessage.text,
                    sentAt: lastMessage.sentAt,
                    status: lastMessage.senderId === userId
                        ? lastMessage.status
                        : lastMessage.receipts?.readBy?.[userId]
                            ? 'read'
                            : 'delivered',
                }
                : undefined;
            if (chat.kind === 'group') {
                const groupName = chat.name ?? chat.title ?? 'Group';
                const myRole = chat.memberRoles?.[userId] ?? 'member';
                return {
                    id: chat.id,
                    chatId: chat.id,
                    kind: 'group',
                    type: 'group',
                    group: true,
                    myRole,
                    role: myRole,
                    memberRole: myRole,
                    permissions: { role: myRole },
                    membership: { role: myRole },
                    groupName,
                    name: groupName,
                    title: chat.title ?? groupName,
                    unreadCount: chat.unreadCountByUser[userId] ?? 0,
                    unread: chat.unreadCountByUser[userId] ?? 0,
                    pinned: chat.pinnedByUser[userId] ?? false,
                    updatedAt,
                    lastMessage: normalizedLastMessage,
                    latestMessage: normalizedLastMessage,
                    last_message: normalizedLastMessage,
                };
            }
            const contactId = chat.participantIds.find((id) => id !== userId);
            if (!contactId) {
                throw new AppError('Chat has no valid contact', 500);
            }
            const contact = await this.authRepository.findById(contactId);
            return {
                id: chat.id,
                chatId: chat.id,
                kind: 'direct',
                type: 'direct',
                group: false,
                contactName: contact?.name ?? 'Unknown',
                contactHandle: contact?.username ?? 'unknown',
                avatar: `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${contact?.username ?? 'unknown'}`,
                isOnline: false,
                unreadCount: chat.unreadCountByUser[userId] ?? 0,
                unread: chat.unreadCountByUser[userId] ?? 0,
                pinned: chat.pinnedByUser[userId] ?? false,
                updatedAt,
                lastMessage: normalizedLastMessage,
                latestMessage: normalizedLastMessage,
                last_message: normalizedLastMessage,
            };
        }));
        const sorted = result.sort((first, second) => {
            const a = first.updatedAt ?? '';
            const b = second.updatedAt ?? '';
            if (a === b) {
                return (second.id ?? '').localeCompare(first.id ?? '');
            }
            return b.localeCompare(a);
        });
        const cursor = options?.cursor;
        const filteredByCursor = cursor
            ? sorted.filter((chat) => this.buildCursor(chat.updatedAt ?? '', chat.id) < cursor)
            : sorted;
        const limit = Math.max(1, Math.min(options?.limit ?? 30, 100));
        const page = filteredByCursor.slice(0, limit);
        const nextCursor = filteredByCursor.length > page.length && page.length > 0
            ? this.buildCursor(page[page.length - 1].updatedAt ?? '', page[page.length - 1].id)
            : null;
        return { chats: page, nextCursor };
    }
    async assertUserCanAccessChat(userId, chatId) {
        const chat = await this.chatsRepository.findById(chatId);
        if (!chat || !chat.participantIds.includes(userId)) {
            throw new AppError('Chat not found', 404);
        }
    }
    async createDirectChat(requesterUserId, payload) {
        const targetUserId = payload.targetUserId ?? payload.userId ?? payload.contactId;
        const targetUsername = payload.targetUsername ?? payload.username;
        let resolvedTargetUserId = targetUserId;
        if (!resolvedTargetUserId && targetUsername) {
            const userByUsername = await this.authRepository.findByUsername(targetUsername);
            resolvedTargetUserId = userByUsername?.id;
        }
        if (!resolvedTargetUserId) {
            throw new AppError('contactId or userId or targetUserId or username or targetUsername is required', 400);
        }
        if (resolvedTargetUserId === requesterUserId) {
            throw new AppError('Cannot create chat with yourself', 400);
        }
        const targetUser = await this.authRepository.findById(resolvedTargetUserId);
        if (!targetUser) {
            throw new AppError('Target user not found', 404);
        }
        const existingChat = await this.chatsRepository.findDirectByParticipantIds(requesterUserId, resolvedTargetUserId);
        if (existingChat) {
            return {
                created: false,
                chat: { id: existingChat.id },
            };
        }
        const createdChat = await this.chatsRepository.createDirectChat(requesterUserId, resolvedTargetUserId);
        return {
            created: true,
            chat: { id: createdChat.id },
        };
    }
    async createDirectChatByTargetUserId(requesterUserId, payload) {
        const result = await this.createDirectChat(requesterUserId, payload);
        return {
            ok: true,
            chatId: result.chat.id,
            created: result.created,
        };
    }
    async markChatAsRead(requesterUserId, chatId, options) {
        await this.assertUserCanAccessChat(requesterUserId, chatId);
        const readResult = await this.messagesRepository.markAsReadUpTo(chatId, requesterUserId, options?.upToMessageId, options?.readAt);
        await this.chatsRepository.markChatRead(chatId, requesterUserId);
        return {
            chatId,
            readAt: options?.readAt ?? new Date().toISOString(),
            updatedMessages: readResult.updatedMessages,
            unreadCount: 0,
            messageId: readResult.lastReadMessageId,
            updatedMessageIds: readResult.updatedMessageIds,
        };
    }
    async createGroupChat(requesterUserId, payload) {
        const groupName = payload.name ?? payload.title;
        if (!groupName) {
            throw new AppError('name or title is required', 400);
        }
        const rawParticipants = payload.memberIds ?? payload.participants ?? [];
        const resolvedParticipantIds = [];
        for (const candidate of rawParticipants) {
            const value = String(candidate).trim();
            if (!value) {
                continue;
            }
            // Guardrail: prevent chat ids from being stored as members.
            const chatById = await this.chatsRepository.findById(value);
            if (chatById) {
                throw new AppError(`Invalid participant "${value}". Expected user id/username, got chat id`, 400);
            }
            const byId = await this.authRepository.findById(value);
            if (byId) {
                resolvedParticipantIds.push(byId.id);
                continue;
            }
            const byUsername = await this.authRepository.findByUsername(value);
            if (byUsername) {
                resolvedParticipantIds.push(byUsername.id);
                continue;
            }
            throw new AppError(`Participant "${value}" not found`, 404);
        }
        const participantIds = Array.from(new Set(resolvedParticipantIds));
        const chat = await this.chatsRepository.createGroupChat(requesterUserId, {
            name: groupName,
            participantIds,
        });
        return {
            group: {
                id: chat.id,
                chatId: chat.id,
            },
        };
    }
}

export { ChatsService };
