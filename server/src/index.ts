import http from "http";
import { createApp } from "./app.js";
import { connectDatabase } from "./config/db.js";
import { env } from "./config/env.js";
import { ensureAllIndexes } from "./models/index.js";
import { dataSourceManager } from "./services/dataSourceManager.js";
import { startElexonScheduler } from "./services/elexon.service.js";
import { initSocketGateway } from "./sockets/socketGateway.js";
import { logger } from "./utils/logger.js";

async function bootstrap() {
  await connectDatabase();
  await ensureAllIndexes();
  await dataSourceManager.ensureSourceRegistryInitialized();
  logger.info("MongoDB collections, indexes, and source metadata initialized (zero seed operational records).");

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketGateway(httpServer);

  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, "WindWise Node.js server listening");
    startElexonScheduler();
  });
}

bootstrap().catch((err) => {
  logger.error({ err }, "Failed to start WindWise server");
  process.exit(1);
});
