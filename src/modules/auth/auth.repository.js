import { db } from "../../config/in-memory-db.js";
class InMemoryAuthRepository {
    async findByUsername(username) {
        const normalized = username.trim().toLowerCase();
        const user = db.users.find((item) => item.username.toLowerCase() === normalized);
        return user ?? null;
    }
    async findById(id) {
        const user = db.users.find((item) => item.id === id);
        return user ?? null;
    }
    async findAll() {
        return db.users.map((user) => ({ ...user }));
    }
    async createLocal(input) {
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
