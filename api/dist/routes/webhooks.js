"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.webhooksRouter = void 0;
const crypto_1 = __importDefault(require("crypto"));
const express_1 = require("express");
const zod_1 = require("zod");
const pool_1 = require("../db/pool");
exports.webhooksRouter = (0, express_1.Router)();
const createWebhookSchema = zod_1.z.object({
    target_url: zod_1.z
        .string()
        .trim()
        .url("target_url must be a valid URL")
        .refine((val) => val.startsWith("http://") || val.startsWith("https://"), "target_url must start with http:// or https://"),
    secret: zod_1.z.string().trim().min(16, "Secret must be at least 16 characters").optional(),
});
// 1. POST /webhooks — register a new webhook endpoint for this tenant
exports.webhooksRouter.post("/", async (req, res) => {
    const parsed = createWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({
            error: "Validation failed",
            details: parsed.error.flatten().fieldErrors,
        });
    }
    const tenantId = req.tenantId;
    const { target_url } = parsed.data;
    // Auto-generate a Stripe-style signing secret if the client didn't provide one
    const secret = parsed.data.secret ?? `whsec_${crypto_1.default.randomBytes(24).toString("hex")}`;
    try {
        const result = await pool_1.pool.query(`INSERT INTO webhook_endpoints (tenant_id, target_url, secret)
       VALUES ($1, $2, $3)
       RETURNING id, target_url, secret, is_active, created_at`, [tenantId, target_url, secret]);
        return res.status(201).json({ webhook: result.rows[0] });
    }
    catch (err) {
        console.error("POST /webhooks error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
});
// 2. GET /webhooks — list this tenant's endpoints (secret is intentionally hidden)
exports.webhooksRouter.get("/", async (req, res) => {
    const tenantId = req.tenantId;
    try {
        const result = await pool_1.pool.query(`SELECT id, target_url, is_active, created_at
       FROM webhook_endpoints
       WHERE tenant_id = $1
       ORDER BY created_at DESC`, [tenantId]);
        return res.status(200).json({ webhooks: result.rows });
    }
    catch (err) {
        console.error("GET /webhooks error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
});
// 3. GET /webhooks/deliveries — inspect recent webhook delivery attempts & errors
exports.webhooksRouter.get("/deliveries", async (req, res) => {
    const tenantId = req.tenantId;
    try {
        const result = await pool_1.pool.query(`SELECT d.id, d.endpoint_id, e.target_url, d.event_type, d.status,
              d.http_status, d.attempt_count, d.last_error, d.created_at
       FROM webhook_deliveries d
       JOIN webhook_endpoints e ON e.id = d.endpoint_id
       WHERE e.tenant_id = $1
       ORDER BY d.created_at DESC
       LIMIT 50`, [tenantId]);
        return res.status(200).json({ deliveries: result.rows });
    }
    catch (err) {
        console.error("GET /webhooks/deliveries error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
});
