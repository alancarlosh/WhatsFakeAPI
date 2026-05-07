import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { chatsRouter } from "./modules/chats/chats.routes.js";
import { contactsRouter, usersRouter } from "./modules/contacts/contacts.routes.js";
import { groupsRouter } from "./modules/groups/groups.routes.js";
import { errorHandler } from "./shared/errors/error-handler.js";
import { authenticateHttp } from "./shared/middleware/auth.js";
export const app = express();
app.use(cors({
    origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
    credentials: false,
}));
app.use(express.json());
app.get('/api/v1/health', (_req, res) => {
    res.status(200).json({ ok: true });
});
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/chats', authenticateHttp, chatsRouter);
app.use('/api/v1/groups', authenticateHttp, groupsRouter);
app.use('/api/v1/contacts', authenticateHttp, contactsRouter);
app.use('/api/v1/users', authenticateHttp, usersRouter);
app.use(errorHandler);
