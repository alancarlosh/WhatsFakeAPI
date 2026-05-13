import { env } from "./config/env.js";
import { createHttpServer } from "./modules/socket/socket.gateway.js";
import { app } from "./app.js";
import { initMongo, isMongoEnabled } from "./config/mongo.js";
const httpServer = createHttpServer(app);
if (isMongoEnabled()) {
    await initMongo();
    // eslint-disable-next-line no-console
    console.log('MongoDB connected');
}
httpServer.listen(env.PORT, () => {
    // Log mínimo para entorno de desarrollo/curso.
    // eslint-disable-next-line no-console
    console.log(`API running on http://localhost:${env.PORT}`);
});
