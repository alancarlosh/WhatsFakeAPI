import strict from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import ws from "ws";
import { app } from "../../app.js";
import { db } from "../../config/in-memory-db.js";
import { signAuthToken } from "../../shared/utils/jwt.js";
import { createHttpServer } from "./socket.gateway.js";
function waitForEvent(socket, event, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
        const buffered = socket.__packets?.find((packet) => packet.event === event);
        if (buffered) {
            resolve(buffered.payload);
            return;
        }
        const timeout = setTimeout(() => reject(new Error(`Timeout waiting event: ${event}`)), timeoutMs);
        const handler = (raw) => {
            const packet = JSON.parse(raw.toString());
            if (packet.event !== event) {
                return;
            }
            clearTimeout(timeout);
            socket.off('message', handler);
            resolve(packet.payload);
        };
        socket.on('message', handler);
    });
}
function waitForEventWhere(socket, event, predicate, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
        const buffered = socket.__packets?.find((packet) => packet.event === event && predicate(packet.payload));
        if (buffered) {
            resolve(buffered.payload);
            return;
        }
        const timeout = setTimeout(() => reject(new Error(`Timeout waiting event: ${event}`)), timeoutMs);
        const handler = (raw) => {
            const packet = JSON.parse(raw.toString());
            if (packet.event !== event) {
                return;
            }
            const payload = packet.payload;
            if (!predicate(payload)) {
                return;
            }
            clearTimeout(timeout);
            socket.off('message', handler);
            resolve(payload);
        };
        socket.on('message', handler);
    });
}
let baseUrl = '';
let baseHttpUrl = '';
let server = createHttpServer(app);
const sockets = [];
beforeEach(async () => {
    db.reset();
    db.users.push({ id: 'u1', username: 'alex', name: 'Alex Rivera', password: '1234' }, { id: 'u2', username: 'maria', name: 'Maria Gomez', password: '1234' });
    db.chats.push({
        id: 'chat-1',
        kind: 'direct',
        participantIds: ['u1', 'u2'],
        unreadCountByUser: { u1: 0, u2: 0 },
        pinnedByUser: { u1: false, u2: false },
    });
    server = createHttpServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const port = server.address().port;
    baseUrl = `ws://127.0.0.1:${port}/ws`;
    baseHttpUrl = `http://127.0.0.1:${port}`;
});
afterEach(async () => {
    for (const socket of sockets.splice(0)) {
        socket.close();
    }
    await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
    });
});
function connectAs(user) {
    const token = signAuthToken(user);
    const socket = new ws(`${baseUrl}?token=${token}`);
    socket.__packets = [];
    socket.on('message', (raw) => {
        try {
            const packet = JSON.parse(raw.toString());
            socket.__packets.push(packet);
        }
        catch {
            // Ignore malformed packets in test buffer.
        }
    });
    sockets.push(socket);
    return new Promise((resolve, reject) => {
        socket.once('open', () => resolve(socket));
        socket.once('error', reject);
    });
}
test('authenticates websocket connection and emits connected event', async () => {
    const alex = await connectAs({ id: 'u1', username: 'alex', name: 'Alex Rivera' });
    const connected = await waitForEvent(alex, 'connected');
    strict.equal(connected.transport, 'websocket');
});
test('sends message between users in same chat', async () => {
    const alex = await connectAs({ id: 'u1', username: 'alex', name: 'Alex Rivera' });
    const maria = await connectAs({ id: 'u2', username: 'maria', name: 'Maria Gomez' });
    alex.send(JSON.stringify({ event: 'join_chat', payload: { chatId: 'chat-1' } }));
    maria.send(JSON.stringify({ event: 'join_chat', payload: { chatId: 'chat-1' } }));
    const incomingPromise = waitForEventWhere(maria, 'message_received', (payload) => payload.chatId === 'chat-1');
    alex.send(JSON.stringify({
        event: 'send_message',
        payload: {
            chatId: 'chat-1',
            clientId: 'client-1',
            text: 'Hola Maria',
            sentAt: new Date().toISOString(),
        },
    }));
    const incoming = await incomingPromise;
    strict.equal(incoming.chatId, 'chat-1');
    strict.equal(incoming.text, 'Hola Maria');
});
test('presence snapshot/update works for connect, disconnect and multi-tab', async () => {
    const u1 = await connectAs({ id: 'u1', username: 'alex', name: 'Alex Rivera' });
    const u1Snapshot = await waitForEvent(u1, 'presence_snapshot');
    strict.equal(Array.isArray(u1Snapshot), true);
    strict.equal(u1Snapshot.length, 1);
    strict.equal(u1Snapshot[0].userId, 'u1');
    strict.equal(u1Snapshot[0].isOnline, true);
    const u1OnlineU2Promise = waitForEventWhere(u1, 'presence_update', (payload) => payload.userId === 'u2' && payload.isOnline === true);
    const u2a = await connectAs({ id: 'u2', username: 'maria', name: 'Maria Gomez' });
    const u2aSnapshot = await waitForEvent(u2a, 'presence_snapshot');
    strict.equal(Array.isArray(u2aSnapshot), true);
    strict.equal(u2aSnapshot.length, 2);
    const u1SawU2Online = await u1OnlineU2Promise;
    strict.equal(u1SawU2Online.username, 'maria');
    const u2b = await connectAs({ id: 'u2', username: 'maria', name: 'Maria Gomez' });
    await waitForEvent(u2b, 'presence_snapshot');
    const u1OfflineAfterFirstClose = waitForEventWhere(u1, 'presence_update', (payload) => payload.userId === 'u2' && payload.isOnline === false, 500);
    u2a.close();
    await strict.rejects(u1OfflineAfterFirstClose, /Timeout waiting event: presence_update/);
    const u1OfflineAfterSecondClose = waitForEventWhere(u1, 'presence_update', (payload) => payload.userId === 'u2' && payload.isOnline === false);
    u2b.close();
    const u1SawU2Offline = await u1OfflineAfterSecondClose;
    strict.equal(u1SawU2Offline.userId, 'u2');
    strict.equal(u1SawU2Offline.isOnline, false);
});
test('privacy: non participant does not receive direct messages and cannot read direct chat via REST', async () => {
    const u1Auth = { id: 'u1', username: 'alex', name: 'Alex Rivera' };
    const u2Auth = { id: 'u2', username: 'maria', name: 'Maria Gomez' };
    const u3Auth = { id: 'u3', username: 'mario', name: 'Mario Lopez' };
    db.users.push({ id: 'u3', username: 'mario', name: 'Mario Lopez', password: '1234' });
    const u1Token = signAuthToken(u1Auth);
    const createDirectResponse = await fetch(`${baseHttpUrl}/api/v1/chats/direct`, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${u1Token}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ targetUserId: 'u2' }),
    });
    strict.ok(createDirectResponse.status === 200 || createDirectResponse.status === 201);
    const createdDirect = await createDirectResponse.json();
    const directChatId = createdDirect.chatId ?? createdDirect.id ?? createdDirect.chat?.id;
    strict.equal(typeof directChatId, 'string');
    const u1 = await connectAs(u1Auth);
    const u2 = await connectAs(u2Auth);
    const u3 = await connectAs(u3Auth);
    u1.send(JSON.stringify({ event: 'join_chat', payload: { chatId: directChatId } }));
    u2.send(JSON.stringify({ event: 'join_chat', payload: { chatId: directChatId } }));
    const u2Incoming = waitForEventWhere(u2, 'message_received', (payload) => payload.chatId === directChatId);
    const u3ShouldNotReceive = waitForEventWhere(u3, 'message_received', (payload) => payload.chatId === directChatId, 700);
    u1.send(JSON.stringify({
        event: 'send_message',
        payload: {
            chatId: directChatId,
            clientId: 'privacy-client-1',
            text: 'Mensaje privado U1-U2',
            sentAt: new Date().toISOString(),
        },
    }));
    const deliveredToU2 = await u2Incoming;
    strict.equal(deliveredToU2.chatId, directChatId);
    strict.equal(deliveredToU2.text, 'Mensaje privado U1-U2');
    await strict.rejects(u3ShouldNotReceive, /Timeout waiting event: message_received/);
    const u3Token = signAuthToken(u3Auth);
    const u3ChatsResponse = await fetch(`${baseHttpUrl}/api/v1/chats`, {
        headers: { Authorization: `Bearer ${u3Token}` },
    });
    strict.equal(u3ChatsResponse.status, 200);
    const u3ChatsBody = await u3ChatsResponse.json();
    const u3Chats = Array.isArray(u3ChatsBody) ? u3ChatsBody : (u3ChatsBody.chats ?? u3ChatsBody.data ?? []);
    strict.equal(u3Chats.some((chat) => (chat.id ?? chat.chatId) === directChatId), false);
    const u3MessagesResponse = await fetch(`${baseHttpUrl}/api/v1/chats/${directChatId}/messages`, {
        headers: { Authorization: `Bearer ${u3Token}` },
    });
    strict.ok(u3MessagesResponse.status === 403 || u3MessagesResponse.status === 404);
});
