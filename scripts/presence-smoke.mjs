import { strict as assert } from 'node:assert';
import ws from 'ws';
import { app } from '../src/app.js';
import { db } from '../src/config/in-memory-db.js';
import { signAuthToken } from '../src/shared/utils/jwt.js';
import { createHttpServer } from '../src/modules/socket/socket.gateway.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForEventWhere(socket, event, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const buffered = socket.__packets?.find((packet) => packet.event === event && predicate(packet.payload));
    if (buffered) {
      resolve(buffered.payload);
      return;
    }
    const timeout = setTimeout(() => reject(new Error(`Timeout waiting ${event}`)), timeoutMs);
    const handler = (raw) => {
      const packet = JSON.parse(raw.toString());
      if (packet.event !== event) return;
      if (!predicate(packet.payload)) return;
      clearTimeout(timeout);
      socket.off('message', handler);
      resolve(packet.payload);
    };
    socket.on('message', handler);
  });
}

async function connect(baseUrl, user) {
  const token = signAuthToken(user);
  const socket = new ws(`${baseUrl}?token=${token}`);
  socket.__packets = [];
  socket.on('message', (raw) => {
    try {
      socket.__packets.push(JSON.parse(raw.toString()));
    } catch {
      // ignore malformed packet in buffer
    }
  });
  await new Promise((resolve, reject) => {
    socket.once('open', resolve);
    socket.once('error', reject);
  });
  return socket;
}

async function main() {
  db.reset();
  db.users.push(
    { id: 'u1', username: 'alex', name: 'Alex Rivera', password: '1234' },
    { id: 'u2', username: 'maria', name: 'Maria Gomez', password: '1234' }
  );

  const server = createHttpServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const baseUrl = `ws://127.0.0.1:${port}/ws`;

  const sockets = [];

  try {
    const u1 = await connect(baseUrl, { id: 'u1', username: 'alex', name: 'Alex Rivera' });
    sockets.push(u1);
    const snap1 = await waitForEventWhere(u1, 'presence_snapshot', (payload) => Array.isArray(payload));
    assert.equal(snap1.length, 1);
    console.log('STEP1_OK', JSON.stringify({ snapshotSize: snap1.length, snapshot: snap1 }));

    const u1SeesU2Online = waitForEventWhere(
      u1,
      'presence_update',
      (p) => p.userId === 'u2' && p.isOnline === true
    );

    const u2a = await connect(baseUrl, { id: 'u2', username: 'maria', name: 'Maria Gomez' });
    sockets.push(u2a);
    const snap2 = await waitForEventWhere(u2a, 'presence_snapshot', (payload) => Array.isArray(payload));
    assert.equal(snap2.length, 2);
    const updateOnline = await u1SeesU2Online;
    console.log('STEP2_OK', JSON.stringify({ u1Update: updateOnline, u2SnapshotSize: snap2.length, u2Snapshot: snap2 }));

    const u2b = await connect(baseUrl, { id: 'u2', username: 'maria', name: 'Maria Gomez' });
    sockets.push(u2b);
    await waitForEventWhere(u2b, 'presence_snapshot', (payload) => Array.isArray(payload));

    let offlineAfterFirstClose = false;
    const offlineListener = (raw) => {
      const packet = JSON.parse(raw.toString());
      if (packet.event === 'presence_update' && packet.payload?.userId === 'u2' && packet.payload?.isOnline === false) {
        offlineAfterFirstClose = true;
      }
    };
    u1.on('message', offlineListener);
    u2a.close();
    await delay(600);
    u1.off('message', offlineListener);
    assert.equal(offlineAfterFirstClose, false);
    console.log('STEP3_OK', JSON.stringify({ offlineEmittedAfterClosingFirstTab: offlineAfterFirstClose }));

    const u1SeesU2Offline = waitForEventWhere(
      u1,
      'presence_update',
      (p) => p.userId === 'u2' && p.isOnline === false
    );
    u2b.close();
    const updateOffline = await u1SeesU2Offline;
    console.log('STEP4_OK', JSON.stringify({ u1Update: updateOffline }));

    console.log('PRESENCE_SMOKE_OK');
  } finally {
    for (const socket of sockets) {
      if (socket.readyState === ws.OPEN || socket.readyState === ws.CONNECTING) {
        socket.close();
      }
    }
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

main().catch((err) => {
  console.error('PRESENCE_SMOKE_FAIL', err);
  process.exitCode = 1;
});
