import strict from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import ws from "ws";
import { app } from "../../app.js";
import { db } from "../../config/in-memory-db.js";
import { signAuthToken } from "../../shared/utils/jwt.js";
import { createHttpServer } from "./socket.gateway.js";
function waitForEvent(socket, event, timeoutMs = 2000) {
    return new Promise((resolve, reject) => {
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
let baseUrl = '';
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
    await new Promise((resolve) => server.listen(0, () => resolve()));
    const port = server.address().port;
    baseUrl = `ws://127.0.0.1:${port}/ws`;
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
    const incomingPromise = waitForEvent(maria, 'message_received');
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
