import { emitGroupMembersUpdated, emitGroupRoleUpdated, emitChatUpdatedForUsers } from "../socket/socket.hub.js";
class GroupsController {
    constructor(groupsService) {
        this.groupsService = groupsService;
        this.listMembers = async (req, res, next) => {
            try {
                const requesterUserId = req.user?.id;
                if (!requesterUserId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.groupsService.listMembers(requesterUserId, req.params.groupId);
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
        this.updateMemberRole = async (req, res, next) => {
            try {
                const requesterUserId = req.user?.id;
                if (!requesterUserId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.groupsService.updateMemberRole(requesterUserId, req.params.groupId, req.params.userId, req.body.role);
                emitGroupRoleUpdated({ groupId: result.groupId, userId: result.userId, role: result.role });
                emitGroupMembersUpdated({ groupId: result.groupId, members: result.members });
                emitChatUpdatedForUsers({ chatId: result.groupId, userIds: result.members.map((member) => member.userId) });
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
        this.addMember = async (req, res, next) => {
            try {
                const requesterUserId = req.user?.id;
                if (!requesterUserId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.groupsService.addMember(requesterUserId, req.params.groupId, req.body);
                emitGroupMembersUpdated({ groupId: result.groupId, members: result.members });
                emitChatUpdatedForUsers({ chatId: result.groupId, userIds: result.members.map((member) => member.userId) });
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
        this.removeMember = async (req, res, next) => {
            try {
                const requesterUserId = req.user?.id;
                if (!requesterUserId) {
                    res.status(401).json({ error: 'Unauthorized' });
                    return;
                }
                const result = await this.groupsService.removeMember(requesterUserId, req.params.groupId, req.params.userId);
                emitGroupMembersUpdated({ groupId: result.groupId, members: result.members });
                const removedUserId = req.params.userId;
                emitChatUpdatedForUsers({
                    chatId: result.groupId,
                    userIds: removedUserId ? [removedUserId, ...result.members.map((member) => member.userId)] : result.members.map((member) => member.userId),
                });
                res.status(200).json(result);
            }
            catch (err) {
                next(err);
            }
        };
    }
}

export { GroupsController };
