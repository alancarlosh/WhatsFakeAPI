import { db } from "../../config/in-memory-db.js";
import { getMongoDb, isMongoEnabled } from "../../config/mongo.js";
class InMemoryAuthRepository {
    async findByUsername(username) {
        if (isMongoEnabled()) {
            const normalized = username.trim().toLowerCase();
            const user = await getMongoDb().collection('users').findOne({ username: normalized });
            return user ? { id: user.id, username: user.username, name: user.name, password: user.password } : null;
        }
        const normalized = username.trim().toLowerCase();
        const user = db.users.find((item) => item.username.toLowerCase() === normalized);
        return user ?? null;
    }
    async findById(id) {
        if (isMongoEnabled()) {
            const user = await getMongoDb().collection('users').findOne({ id });
            return user ? { id: user.id, username: user.username, name: user.name, password: user.password } : null;
        }
        const user = db.users.find((item) => item.id === id);
        return user ?? null;
    }
    async findAll() {
        if (isMongoEnabled()) {
            const users = await getMongoDb().collection('users').find({}, { projection: { _id: 0 } }).toArray();
            return users.map((user) => ({ id: user.id, username: user.username, name: user.name, password: user.password }));
        }
        return db.users.map((user) => ({ ...user }));
    }
    async createLocal(input) {
        if (isMongoEnabled()) {
            const usersCollection = getMongoDb().collection('users');
            const normalizedUsername = input.username.trim().toLowerCase();
            const existing = await usersCollection.findOne({ username: normalizedUsername });
            if (existing) {
                return { id: existing.id, username: existing.username, name: existing.name, password: existing.password };
            }
            const last = await usersCollection
                .find({ id: { $regex: /^u\d+$/ } }, { projection: { id: 1 }, sort: { id: -1 }, limit: 1 })
                .toArray();
            const lastNumeric = last.length > 0 ? Number(String(last[0].id).replace('u', '')) : 0;
            const user = {
                id: `u${(Number.isFinite(lastNumeric) ? lastNumeric : 0) + 1}`,
                username: normalizedUsername,
                name: input.name,
                password: input.password,
            };
            await usersCollection.insertOne(user);
            return user;
        }
        const lastId = db.users
            .map((user) => Number(user.id.replace('u', '')))
            .filter((id) => Number.isFinite(id))
            .sort((a, b) => b - a)[0] ?? 0;
        const user = {
            id: `u${lastId + 1}`,
            username: input.username.trim().toLowerCase(),
            name: input.name,
            password: input.password,
        };
        db.users.push(user);
        return user;
    }
}

export { InMemoryAuthRepository };
