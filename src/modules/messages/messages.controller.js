class MessagesController {
    constructor(messagesService) {
        this.messagesService = messagesService;
        this.listByChat = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                const chatId = req.params.chatId;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const { before, limit } = req.query;
                const result = await this.messagesService.getMessagesByChatPaginated(userId, chatId, {
                    before,
                    limit,
                });
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
    }
}

export { MessagesController };
