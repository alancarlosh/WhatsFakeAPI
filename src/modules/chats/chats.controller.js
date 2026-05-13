import { emitReadToChatExceptUser } from "../socket/socket.hub.js";
class ChatsController {
    constructor(chatsService) {
        this.chatsService = chatsService;
        this.listChats = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const { limit, cursor } = req.query;
                const result = await this.chatsService.getChatsForUser(userId, { limit, cursor });
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
        this.createChat = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.chatsService.createDirectChat(userId, req.body);
                res.status(200).json({
                    chatId: result.chat.id,
                    id: result.chat.id,
                    chat: result.chat,
                    created: result.created,
                });
            }
            catch (err) {
                next(err);
            }
        };
        this.createDirectChat = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const payload = req.body;
                const result = await this.chatsService.createDirectChatByTargetUserId(userId, payload);
                res.status(200).json({
                    chatId: result.chatId,
                    id: result.chatId,
                    chat: { id: result.chatId },
                    created: result.created,
                    ok: true,
                });
            }
            catch (err) {
                next(err);
            }
        };
        this.markAsRead = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                const chatId = req.params.chatId;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const { upToMessageId, messageId, readAt } = req.body;
                const result = await this.chatsService.markChatAsRead(userId, chatId, {
                    upToMessageId: upToMessageId ?? messageId,
                    readAt,
                });
                emitReadToChatExceptUser({
                    chatId: result.chatId,
                    messageId: result.messageId,
                    readAt: result.readAt,
                }, userId);
                res.status(200).json({ chatId: result.chatId, unreadCount: result.unreadCount, readAt: result.readAt });
            }
            catch (err) {
                next(err);
            }
        };
        this.createGroup = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.chatsService.createGroupChat(userId, req.body);
                res.status(201).json(result);
            }
            catch (err) {
                next(err);
            }
        };
    }
}

export { ChatsController };
