import strict from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { app } from "../../app.js";
import { db } from "../../config/in-memory-db.js";
import { signAuthToken } from "../../shared/utils/jwt.js";
import { createHttpServer } from "../socket/socket.gateway.js";
let baseUrl = '';
let server = createHttpServer(app);
beforeEach(async () => {
    db.reset();
    server = createHttpServer(app);
    await new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
    });
    const port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
});
afterEach(async () => {
    await new Promise((resolve, reject) => {
        server.close((err) => {
            if (err) {
                reject(err);
                return;
            }
            resolve();
        });
    });
});
test('creates direct chat by targetUserId and reuses existing', async () => {
    const token = signAuthToken({ id: 'u2', username: 'maria', name: 'Maria Gomez' });
    const headers = {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
    };
    const first = await fetch(`${baseUrl}/api/v1/chats/direct`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUserId: 'u3' }),
    });
    strict.ok(first.status === 200 || first.status === 201);
    const firstBody = (await first.json());
    strict.equal(firstBody.ok, true);
    strict.equal(firstBody.created, true);
    strict.match(firstBody.chatId, /^chat-/);
    const second = await fetch(`${baseUrl}/api/v1/chats/direct`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ targetUserId: 'u3' }),
    });
    strict.equal(second.status, 200);
    const secondBody = (await second.json());
    strict.equal(secondBody.ok, true);
    strict.equal(secondBody.created, false);
    strict.equal(secondBody.chatId, firstBody.chatId);
});
