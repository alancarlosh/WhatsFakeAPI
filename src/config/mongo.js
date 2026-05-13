import { MongoClient } from "mongodb";
import { env } from "./env.js";

let client = null;
let db = null;

export function isMongoEnabled() {
    return env.PERSISTENCE_DRIVER === 'mongo';
}

export async function initMongo() {
    if (!isMongoEnabled()) {
        return;
    }
    if (db) {
        return;
    }
    client = new MongoClient(env.MONGODB_URI);
    await client.connect();
    db = client.db(env.MONGODB_DB_NAME);

    await Promise.all([
        db.collection('users').createIndex({ username: 1 }, { unique: true }),
        db.collection('chats').createIndex({ id: 1 }, { unique: true }),
        db.collection('messages').createIndex({ id: 1 }, { unique: true }),
        db.collection('messages').createIndex({ chatId: 1, senderId: 1, clientId: 1 }, { unique: true, sparse: true }),
    ]);

    // Seed mínimo para entorno académico local.
    const users = db.collection('users');
    const chats = db.collection('chats');
    const messages = db.collection('messages');
    const seedUsers = [
        { id: 'u1', username: 'alex', name: 'Alex Rivera', password: '123456' },
        { id: 'u2', username: 'maria', name: 'Maria Gomez', password: '123456' },
        { id: 'u3', username: 'leo', name: 'Leo Torres', password: '123456' },
    ];
    for (const user of seedUsers) {
        await users.updateOne({ username: user.username }, { $setOnInsert: user }, { upsert: true });
    }

    const now = new Date().toISOString();
    const seedChats = [
        {
            id: 'chat-1',
            kind: 'direct',
            updatedAt: now,
            participantIds: ['u1', 'u2'],
            unreadCountByUser: { u1: 0, u2: 0 },
            pinnedByUser: { u1: false, u2: false },
        },
        {
            id: 'chat-2',
            kind: 'direct',
            updatedAt: now,
            participantIds: ['u1', 'u3'],
            unreadCountByUser: { u1: 0, u3: 0 },
            pinnedByUser: { u1: false, u3: false },
        },
    ];
    for (const chat of seedChats) {
        await chats.updateOne({ id: chat.id }, { $setOnInsert: chat }, { upsert: true });
    }

    const seedMessages = [
        {
            id: 'm-seed-1',
            chatId: 'chat-1',
            senderId: 'u2',
            text: 'Hola Alex, ya probaste el backend?',
            sentAt: now,
            updatedAt: now,
            status: 'sent',
            receipts: { deliveredBy: {}, readBy: {} },
        },
        {
            id: 'm-seed-2',
            chatId: 'chat-2',
            senderId: 'u3',
            text: 'Alex, revisamos el flujo de grupos hoy.',
            sentAt: now,
            updatedAt: now,
            status: 'sent',
            receipts: { deliveredBy: {}, readBy: {} },
        },
    ];
    for (const message of seedMessages) {
        await messages.updateOne({ id: message.id }, { $setOnInsert: message }, { upsert: true });
    }
}

export function getMongoDb() {
    if (!db) {
        throw new Error('MongoDB is not initialized');
    }
    return db;
}

export async function closeMongo() {
    if (client) {
        await client.close();
    }
    client = null;
    db = null;
}
