import swaggerUi from "swagger-ui-express";
import { webhooksRouter } from "./routes/webhooks";
import { openApiSpec } from "./docs/openapi";
import { ordersRouter } from "./routes/orders";
import { inventoryRouter } from "./routes/inventory";
import { requireApiKey } from "./middleware/auth";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pino from "pino";
import { env } from "./config/env";
import { checkDbHealth, pool } from "./db/pool";
import path from "path";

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

app.get("/openapi.json", (_req, res) => {
  res.json(openApiSpec);
});
app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));
app.use("/dashboard", express.static(path.join(__dirname, "..", "public")));

// Notice requireApiKey sits BETWEEN the path "/me" and the route handler
app.get("/me", requireApiKey, (req, res) => {
  res.status(200).json({
    tenantId: req.tenantId,
    tenantName: req.tenantName,
  });
});

app.use("/inventory", requireApiKey, inventoryRouter);
app.use("/orders", requireApiKey, ordersRouter);
app.use("/webhooks", requireApiKey, webhooksRouter);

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