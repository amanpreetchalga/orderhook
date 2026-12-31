"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const swagger_ui_express_1 = __importDefault(require("swagger-ui-express"));
const webhooks_1 = require("./routes/webhooks");
const openapi_1 = require("./docs/openapi");
const orders_1 = require("./routes/orders");
const inventory_1 = require("./routes/inventory");
const auth_1 = require("./middleware/auth");
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const pino_1 = __importDefault(require("pino"));
const env_1 = require("./config/env");
const pool_1 = require("./db/pool");
const path_1 = __importDefault(require("path"));
const logger = (0, pino_1.default)({ name: "orderhook-api" });
const app = (0, express_1.default)();
app.use((0, helmet_1.default)());
app.use((0, cors_1.default)());
app.use(express_1.default.json());
app.get("/health", async (_req, res) => {
    try {
        const dbOk = await (0, pool_1.checkDbHealth)();
        res.status(200).json({
            status: "ok",
            db: dbOk ? "connected" : "degraded",
            timestamp: new Date().toISOString(),
        });
    }
    catch (err) {
        logger.error({ err }, "Database healthcheck failed");
        res.status(503).json({
            status: "error",
            db: "disconnected",
            timestamp: new Date().toISOString(),
        });
    }
});
app.get("/openapi.json", (_req, res) => {
    res.json(openapi_1.openApiSpec);
});
app.use("/docs", swagger_ui_express_1.default.serve, swagger_ui_express_1.default.setup(openapi_1.openApiSpec));
app.use("/dashboard", express_1.default.static(path_1.default.join(__dirname, "..", "public")));
// Notice requireApiKey sits BETWEEN the path "/me" and the route handler
app.get("/me", auth_1.requireApiKey, (req, res) => {
    res.status(200).json({
        tenantId: req.tenantId,
        tenantName: req.tenantName,
    });
});
app.use("/inventory", auth_1.requireApiKey, inventory_1.inventoryRouter);
app.use("/orders", auth_1.requireApiKey, orders_1.ordersRouter);
app.use("/webhooks", auth_1.requireApiKey, webhooks_1.webhooksRouter);
const server = app.listen(env_1.env.PORT, () => {
    logger.info({ port: env_1.env.PORT, env: env_1.env.NODE_ENV }, "OrderHook API running");
});
process.on("SIGTERM", async () => {
    logger.info("SIGTERM received, shutting down gracefully");
    server.close(async () => {
        await pool_1.pool.end();
        process.exit(0);
    });
});
