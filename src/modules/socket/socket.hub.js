let hub = null;
function registerSocketHub(socketHub) {
    hub = socketHub;
}
function emitReadToChatExceptUser(payload, excludingUserId) {
    hub?.emitReadToChatExceptUser(payload, excludingUserId);
}
function emitGroupRoleUpdated(payload) {
    hub?.emitGroupRoleUpdated(payload);
}
function emitGroupMembersUpdated(payload) {
    hub?.emitGroupMembersUpdated(payload);
}
function emitChatUpdatedForUsers(payload) {
    hub?.emitChatUpdatedForUsers(payload);
}

export { registerSocketHub, emitReadToChatExceptUser, emitGroupRoleUpdated, emitGroupMembersUpdated, emitChatUpdatedForUsers };
