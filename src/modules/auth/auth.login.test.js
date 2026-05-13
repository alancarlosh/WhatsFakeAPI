import strict from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { app } from "../../app.js";
import { db } from "../../config/in-memory-db.js";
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
test('login returns bearer token and real user identity without cookies', async () => {
    const response = await fetch(`${baseUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'maria', password: '123456' }),
    });
    strict.equal(response.status, 200);
    const body = (await response.json());
    strict.match(body.token, /\S+/);
    strict.equal(body.user.id, 'u2');
    strict.equal(body.user.username, 'maria');
    strict.equal(body.user.name, 'Maria Gomez');
    strict.equal(response.headers.get('set-cookie'), null);
});
