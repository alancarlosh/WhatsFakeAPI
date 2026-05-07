const seedData = {
    users: [],
    chats: [],
    messages: [],
};
class InMemoryDatabase {
    constructor(seed) {
        this.seed = seed;
        this.users = [];
        this.chats = [];
        this.messages = [];
        this.reset();
    }
    reset() {
        const seed = this.seed;
        this.users = seed.users.map((x) => ({ ...x }));
        this.chats = seed.chats.map((x) => ({
            ...x,
            participantIds: [...x.participantIds],
            memberRoles: x.memberRoles ? { ...x.memberRoles } : undefined,
            unreadCountByUser: { ...x.unreadCountByUser },
            pinnedByUser: { ...x.pinnedByUser },
        }));
        this.messages = seed.messages.map((x) => ({
            ...x,
            receipts: x.receipts
                ? {
                    deliveredBy: { ...x.receipts.deliveredBy },
                    readBy: { ...x.receipts.readBy },
                }
                : undefined,
        }));
    }
}
export const db = new InMemoryDatabase(seedData);
