import { createServer } from "http";
import { randomUUID } from "crypto";
import WebSocket, { WebSocketServer } from "ws";
import { AppError } from "../../shared/errors/app-error.js";
import { verifyAuthToken } from "../../shared/utils/jwt.js";
import { InMemoryAuthRepository } from "../auth/auth.repository.js";
import { InMemoryChatsRepository } from "../chats/chats.repository.js";
import { InMemoryMessagesRepository } from "../messages/messages.repository.js";
import { MessagesService } from "../messages/messages.service.js";
import { deliveredSchema, joinChatSchema, readSchema, sendMessageSchema, typingSchema } from "./socket.schemas.js";
import { registerSocketHub } from "./socket.hub.js";
const chatsRepository = new InMemoryChatsRepository();
const authRepository = new InMemoryAuthRepository();
const messagesRepository = new InMemoryMessagesRepository();
const messagesService = new MessagesService(messagesRepository, chatsRepository, authRepository);
const connectionsById = new Map();
const socketIdsByUserId = new Map();
const socketIdsByChatId = new Map();
const onlineIdentityByUserId = new Map();
function parseTokenFromRequest(req) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const queryToken = url.searchParams.get('token');
    if (queryToken) {
        return queryToken;
    }
    const header = req.headers.authorization;
    if (typeof header === 'string') {
        const [scheme, token] = header.split(' ');
        if (scheme === 'Bearer' && token) {
            return token;
        }
    }
    return null;
}
function sendEvent(ws, event, payload) {
    if (ws.readyState !== WebSocket.OPEN) {
        return;
    }
    ws.send(JSON.stringify({ event, payload }));
}
function emitSocketError(connection, reason) {
    sendEvent(connection.ws, 'error', { reason });
}
function emitMessageAckSuccess(connection, payload) {
    sendEvent(connection.ws, 'message_ack', {
        ...payload,
        ackAt: new Date().toISOString(),
    });
}
function emitMessageAckFailed(connection, payload) {
    sendEvent(connection.ws, 'message_ack', {
        chatId: payload.chatId,
        clientId: payload.clientId,
        status: 'failed',
        error: payload.error,
        ackAt: new Date().toISOString(),
    });
}
function addPresence(connection) {
    const sockets = socketIdsByUserId.get(connection.user.id) ?? new Set();
    sockets.add(connection.id);
    socketIdsByUserId.set(connection.user.id, sockets);
    onlineIdentityByUserId.set(connection.user.id, connection.user);
}
function removePresence(connection) {
    const sockets = socketIdsByUserId.get(connection.user.id);
    if (!sockets) {
        return false;
    }
    sockets.delete(connection.id);
    if (sockets.size === 0) {
        socketIdsByUserId.delete(connection.user.id);
        onlineIdentityByUserId.delete(connection.user.id);
        return true;
    }
    return false;
}
function joinChatRoom(connection, chatId) {
    connection.joinedChats.add(chatId);
    const room = socketIdsByChatId.get(chatId) ?? new Set();
    room.add(connection.id);
    socketIdsByChatId.set(chatId, room);
}
function leaveAllChatRooms(connection) {
    for (const chatId of connection.joinedChats) {
        const room = socketIdsByChatId.get(chatId);
        if (!room) {
            continue;
        }
        room.delete(connection.id);
        if (room.size === 0) {
            socketIdsByChatId.delete(chatId);
        }
    }
    connection.joinedChats.clear();
}
function emitToUser(userId, event, payload) {
    const socketIds = socketIdsByUserId.get(userId);
    if (!socketIds) {
        return;
    }
    for (const socketId of socketIds) {
        const connection = connectionsById.get(socketId);
        if (!connection) {
            continue;
        }
        sendEvent(connection.ws, event, payload);
    }
}
function emitToChat(chatId, event, payload, excludingUserId) {
    const socketIds = socketIdsByChatId.get(chatId);
    if (!socketIds) {
        return;
    }
    for (const socketId of socketIds) {
        const connection = connectionsById.get(socketId);
        if (!connection) {
            continue;
        }
        if (excludingUserId && connection.user.id === excludingUserId) {
            continue;
        }
        sendEvent(connection.ws, event, payload);
    }
}
async function assertMembershipOrThrow(userId, chatId) {
    const chat = await chatsRepository.findById(chatId);
    if (!chat || !chat.participantIds.includes(userId)) {
        throw new AppError('Chat not found', 404);
    }
    return chat;
}
function buildPresencePayload(user, isOnline) {
    return {
        id: user.id,
        userId: user.id,
        username: user.username,
        name: user.name,
        isOnline,
    };
}
function getPresenceSnapshot() {
    return [...onlineIdentityByUserId.values()].map((user) => buildPresencePayload(user, true));
}
async function buildChatUpdatedPayload(userId, chatId) {
    const chat = await chatsRepository.findById(chatId);
    if (!chat || !chat.participantIds.includes(userId)) {
        return null;
    }
    const lastMessage = await messagesRepository.findLastByChatId(chatId);
    const updatedAt = lastMessage?.sentAt ?? chat.updatedAt;
    const normalizedLastMessage = lastMessage
        ? {
            id: lastMessage.id,
            author: (lastMessage.senderId === userId ? 'me' : 'other'),
            text: lastMessage.text,
            sentAt: lastMessage.sentAt,
            status: lastMessage.senderId === userId ? lastMessage.status : lastMessage.receipts?.readBy?.[userId] ? 'read' : 'delivered',
        }
        : undefined;
    if (chat.kind === 'group') {
        const groupName = chat.name ?? chat.title ?? 'Group';
        return {
            chat: {
                id: chat.id,
                kind: 'group',
                name: groupName,
                unreadCount: chat.unreadCountByUser[userId] ?? 0,
                lastMessage: normalizedLastMessage,
                updatedAt,
            },
        };
    }
    const contactId = chat.participantIds.find((id) => id !== userId);
    const contact = contactId ? await authRepository.findById(contactId) : null;
    return {
        chat: {
            id: chat.id,
            kind: 'direct',
            name: contact?.name ?? 'Unknown',
            avatar: contact ? `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${contact.username}` : undefined,
            unreadCount: chat.unreadCountByUser[userId] ?? 0,
            lastMessage: normalizedLastMessage,
            updatedAt,
        },
    };
}
async function emitChatUpdatedToParticipants(chatId) {
    const chat = await chatsRepository.findById(chatId);
    if (!chat) {
        return;
    }
    await Promise.all(chat.participantIds.map(async (participantId) => {
        const payload = await buildChatUpdatedPayload(participantId, chatId);
        if (payload) {
            emitToUser(participantId, 'chat_updated', payload);
        }
    }));
}
function emitMessageStatusUpdatedToSender(payload) {
    emitToUser(payload.senderId, 'message_status_updated', {
        chatId: payload.chatId,
        messageId: payload.messageId,
        status: payload.status,
        deliveredCount: payload.receipts.deliveredCount,
        readCount: payload.receipts.readCount,
        participantCount: payload.receipts.participantCount,
        allDelivered: payload.receipts.allDelivered,
        allRead: payload.receipts.allRead,
        updatedAt: payload.updatedAt,
    });
}
function emitSystemPresenceMessage(text) {
    for (const connection of connectionsById.values()) {
        sendEvent(connection.ws, 'message_received', {
            chatId: 'system',
            messageId: randomUUID(),
            author: 'other',
            text,
            sentAt: new Date().toISOString(),
            status: 'delivered',
        });
    }
}
function registerHubEmitters() {
    registerSocketHub({
        emitReadToChatExceptUser: (payload, excludingUserId) => {
            emitToChat(payload.chatId, 'read', payload, excludingUserId);
        },
        emitGroupRoleUpdated: (payload) => {
            emitToChat(payload.groupId, 'group_role_updated', payload);
            emitToUser(payload.userId, 'group_role_updated', payload);
        },
        emitGroupMembersUpdated: (payload) => {
            emitToChat(payload.groupId, 'group_members_updated', payload);
            payload.members.forEach((member) => {
                emitToUser(member.userId, 'group_members_updated', payload);
            });
        },
        emitChatUpdatedForUsers: async (payload) => {
            await Promise.all(payload.userIds.map(async (userId) => {
                const chatPayload = await buildChatUpdatedPayload(userId, payload.chatId);
                if (chatPayload) {
                    emitToUser(userId, 'chat_updated', chatPayload);
                }
            }));
        },
    });
}
async function handleClientEvent(connection, packet) {
    const event = packet.event;
    const payload = packet.payload;
    if (event === 'join_chat') {
        const parsed = joinChatSchema.safeParse(payload);
        if (!parsed.success) {
            emitSocketError(connection, parsed.error.errors.map((x) => x.message).join(', '));
            return;
        }
        await assertMembershipOrThrow(connection.user.id, parsed.data.chatId);
        joinChatRoom(connection, parsed.data.chatId);
        return;
    }
    if (event === 'typing') {
        const parsed = typingSchema.safeParse(payload);
        if (!parsed.success) {
            emitSocketError(connection, parsed.error.errors.map((x) => x.message).join(', '));
            return;
        }
        await assertMembershipOrThrow(connection.user.id, parsed.data.chatId);
        emitToChat(parsed.data.chatId, 'typing', {
            chatId: parsed.data.chatId,
            userId: connection.user.id,
            isTyping: parsed.data.isTyping,
        }, connection.user.id);
        return;
    }
    if (event === 'send_message') {
        const parsed = sendMessageSchema.safeParse(payload);
        if (!parsed.success) {
            const reason = parsed.error.errors.map((x) => x.message).join(', ');
            emitSocketError(connection, reason);
            const p = payload;
            if (p?.chatId && p?.clientId) {
                emitMessageAckFailed(connection, { chatId: p.chatId, clientId: p.clientId, error: reason });
            }
            return;
        }
        const chat = await assertMembershipOrThrow(connection.user.id, parsed.data.chatId);
        const requesterRole = chat.memberRoles?.[connection.user.id] ?? 'member';
        if (chat.kind === 'group' && requesterRole === 'readonly') {
            emitMessageAckFailed(connection, {
                chatId: parsed.data.chatId,
                clientId: parsed.data.clientId,
                error: 'Readonly members cannot send messages',
            });
            return;
        }
        const sender = await authRepository.findById(connection.user.id);
        const senderDisplayName = sender?.displayName;
        const senderName = senderDisplayName ?? sender?.name ?? sender?.username ?? connection.user.username;
        const senderUsername = sender?.username ?? connection.user.username;
        const groupSenderMetadata = chat.kind === 'group' ? { senderName, senderUsername } : {};
        const existing = await messagesRepository.findByClientId(parsed.data.chatId, connection.user.id, parsed.data.clientId);
        if (existing) {
            emitMessageAckSuccess(connection, {
                chatId: existing.chatId,
                clientId: parsed.data.clientId,
                messageId: existing.id,
                status: (existing.status ?? 'sent'),
            });
            return;
        }
        const message = await messagesService.createMessage({
            chatId: parsed.data.chatId,
            senderId: connection.user.id,
            clientId: parsed.data.clientId,
            text: parsed.data.text,
            sentAt: parsed.data.sentAt,
        });
        emitToChat(parsed.data.chatId, 'message_received', {
            chatId: message.chatId,
            messageId: message.id,
            clientId: message.clientId,
            author: 'other',
            text: message.text,
            sentAt: message.sentAt,
            status: message.status ?? 'sent',
            ...groupSenderMetadata,
        }, connection.user.id);
        sendEvent(connection.ws, 'message_received', {
            chatId: message.chatId,
            messageId: message.id,
            clientId: message.clientId,
            author: 'me',
            text: message.text,
            sentAt: message.sentAt,
            status: message.status ?? 'sent',
            ...groupSenderMetadata,
        });
        emitMessageAckSuccess(connection, {
            chatId: message.chatId,
            clientId: parsed.data.clientId,
            messageId: message.id,
            status: (message.status ?? 'sent'),
        });
        emitMessageStatusUpdatedToSender({
            chatId: message.chatId,
            messageId: message.id,
            senderId: message.senderId,
            status: (message.status ?? 'sent'),
            receipts: {
                deliveredCount: 0,
                readCount: 0,
                participantCount: Math.max(chat.participantIds.length - 1, 0),
                allDelivered: chat.participantIds.length <= 1,
                allRead: chat.participantIds.length <= 1,
            },
            updatedAt: new Date().toISOString(),
        });
        await emitChatUpdatedToParticipants(parsed.data.chatId);
        return;
    }
    if (event === 'delivered') {
        const parsed = deliveredSchema.safeParse(payload);
        if (!parsed.success) {
            emitSocketError(connection, parsed.error.errors.map((x) => x.message).join(', '));
            return;
        }
        await assertMembershipOrThrow(connection.user.id, parsed.data.chatId);
        const deliveryInfo = await messagesService.markMessageAsDelivered(connection.user.id, parsed.data.chatId, parsed.data.messageId, parsed.data.deliveredAt);
        emitMessageStatusUpdatedToSender({
            chatId: deliveryInfo.chatId,
            messageId: deliveryInfo.messageId,
            senderId: deliveryInfo.senderId,
            status: deliveryInfo.status,
            receipts: deliveryInfo.receipts,
            updatedAt: deliveryInfo.updatedAt,
        });
        return;
    }
    if (event === 'read') {
        const parsed = readSchema.safeParse(payload);
        if (!parsed.success) {
            emitSocketError(connection, parsed.error.errors.map((x) => x.message).join(', '));
            return;
        }
        await assertMembershipOrThrow(connection.user.id, parsed.data.chatId);
        const readInfo = await messagesService.markChatAsRead(connection.user.id, parsed.data.chatId, {
            upToMessageId: parsed.data.upToMessageId ?? parsed.data.messageId,
            readAt: parsed.data.readAt,
        });
        emitToChat(parsed.data.chatId, 'read', {
            chatId: readInfo.chatId,
            messageId: readInfo.messageId,
            readAt: parsed.data.readAt ?? readInfo.readAt,
        }, connection.user.id);
        for (const messageId of readInfo.updatedMessageIds) {
            const message = await messagesRepository.findById(parsed.data.chatId, messageId);
            const chat = await chatsRepository.findById(parsed.data.chatId);
            if (!message || !chat) {
                continue;
            }
            const targetParticipantIds = chat.participantIds.filter((participantId) => participantId !== message.senderId);
            const deliveredCount = targetParticipantIds.filter((participantId) => Boolean(message.receipts?.deliveredBy?.[participantId])).length;
            const readCount = targetParticipantIds.filter((participantId) => Boolean(message.receipts?.readBy?.[participantId])).length;
            const participantCount = targetParticipantIds.length;
            emitMessageStatusUpdatedToSender({
                chatId: parsed.data.chatId,
                messageId: message.id,
                senderId: message.senderId,
                status: (message.status ?? 'sent'),
                receipts: {
                    deliveredCount,
                    readCount,
                    participantCount,
                    allDelivered: participantCount > 0 ? deliveredCount >= participantCount : true,
                    allRead: participantCount > 0 ? readCount >= participantCount : true,
                },
                updatedAt: parsed.data.readAt ?? readInfo.readAt,
            });
        }
        await emitChatUpdatedToParticipants(parsed.data.chatId);
        return;
    }
    emitSocketError(connection, `Unsupported event: ${event}`);
}
function setupWsServer(wss) {
    wss.on('connection', (ws, req) => {
        const token = parseTokenFromRequest(req);
        if (!token) {
            ws.close(1008, 'Unauthorized socket');
            return;
        }
        let user;
        try {
            user = verifyAuthToken(token);
        }
        catch {
            ws.close(1008, 'Invalid token');
            return;
        }
        const connection = {
            id: randomUUID(),
            ws,
            user,
            joinedChats: new Set(),
        };
        connectionsById.set(connection.id, connection);
        addPresence(connection);
        const onlinePayload = buildPresencePayload(user, true);
        for (const peer of connectionsById.values()) {
            if (peer.id === connection.id) {
                continue;
            }
            sendEvent(peer.ws, 'presence_update', onlinePayload);
            sendEvent(peer.ws, 'user_connected', {
                id: user.id,
                userId: user.id,
                username: user.username,
                name: user.name,
            });
        }
        sendEvent(ws, 'connected', { transport: 'websocket' });
        sendEvent(ws, 'presence_snapshot', getPresenceSnapshot());
        emitSystemPresenceMessage(`${user.username} se ha conectado`);
        ws.on('message', async (raw) => {
            try {
                const text = raw.toString();
                const parsed = JSON.parse(text);
                if (!parsed || typeof parsed.event !== 'string') {
                    emitSocketError(connection, 'Invalid packet');
                    return;
                }
                await handleClientEvent(connection, parsed);
            }
            catch (err) {
                const reason = err instanceof Error ? err.message : 'Unable to process socket event';
                emitSocketError(connection, reason);
            }
        });
        ws.on('close', () => {
            sendEvent(ws, 'disconnected', {});
            leaveAllChatRooms(connection);
            connectionsById.delete(connection.id);
            const removedLastSocket = removePresence(connection);
            if (removedLastSocket) {
                const offlinePayload = buildPresencePayload(user, false);
                for (const peer of connectionsById.values()) {
                    sendEvent(peer.ws, 'presence_update', offlinePayload);
                    sendEvent(peer.ws, 'user_disconnected', {
                        id: user.id,
                        userId: user.id,
                        username: user.username,
                        name: user.name,
                    });
                }
                emitSystemPresenceMessage(`${user.username} se ha desconectado`);
            }
        });
    });
}
function createHttpServer(app) {
    const httpServer = createServer(app);
    const wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    registerHubEmitters();
    setupWsServer(wss);
    return httpServer;
}

export { createHttpServer };
