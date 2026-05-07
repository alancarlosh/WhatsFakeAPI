class ContactsController {
    constructor(contactsService) {
        this.contactsService = contactsService;
        this.listContacts = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.contactsService.listContacts(userId);
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
        this.listUsers = async (req, res, next) => {
            try {
                const userId = req.user?.id;
                if (!userId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.contactsService.listUsers(userId);
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
    }
}

export { ContactsController };
