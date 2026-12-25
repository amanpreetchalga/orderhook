import express from "express";
import cors from "cors";
import helmet from "helmet";
import pino from "pino";
import { env } from "./config/env";
import { checkDbHealth, pool } from "./db/pool";

const logger = pino({ name: "orderhook-api" });
const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.get("/health", async (_req, res) => {
  try {
    const dbOk = await checkDbHealth();
    res.status(200).json({
      status: "ok",
      db: dbOk ? "connected" : "degraded",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error({ err }, "Database healthcheck failed");
    res.status(503).json({
      status: "error",
      db: "disconnected",
      timestamp: new Date().toISOString(),
    });
  }
});

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, env: env.NODE_ENV }, "OrderHook API running");
});

process.on("SIGTERM", async () => {
  logger.info("SIGTERM received, shutting down gracefully");
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
});