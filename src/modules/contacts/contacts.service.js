class ContactsService {
    constructor(authRepository) {
        this.authRepository = authRepository;
    }
    async listContacts(requesterUserId) {
        const users = await this.authRepository.findAll();
        return {
            contacts: users
                .filter((user) => user.id !== requesterUserId)
                .map((user) => ({
                id: user.id,
                userId: user.id,
                name: user.name,
                username: user.username,
                handle: user.username,
                avatar: `https://api.dicebear.com/9.x/fun-emoji/svg?seed=${user.username}`,
            })),
        };
    }
    async listUsers(requesterUserId) {
        const contacts = await this.listContacts(requesterUserId);
        return { users: contacts.contacts };
    }
}

export { ContactsService };
