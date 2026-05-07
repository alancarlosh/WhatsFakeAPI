import { env } from "./config/env.js";
import { createHttpServer } from "./modules/socket/socket.gateway.js";
import { app } from "./app.js";
const httpServer = createHttpServer(app);
httpServer.listen(env.PORT, () => {
    // Log mínimo para entorno de desarrollo/curso.
    // eslint-disable-next-line no-console
    console.log(`API running on http://localhost:${env.PORT}`);
});
