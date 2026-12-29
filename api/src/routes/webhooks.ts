import crypto from "crypto";
import { Router, Request, Response } from "express";
import { z } from "zod";
import { pool } from "../db/pool";

export const webhooksRouter = Router();

const createWebhookSchema = z.object({
  target_url: z
    .string()
    .trim()
    .url("target_url must be a valid URL")
    .refine(
      (val) => val.startsWith("http://") || val.startsWith("https://"),
      "target_url must start with http:// or https://"
    ),
  secret: z.string().trim().min(16, "Secret must be at least 16 characters").optional(),
});

// 1. POST /webhooks — register a new webhook endpoint for this tenant
webhooksRouter.post("/", async (req: Request, res: Response) => {
  const parsed = createWebhookSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const tenantId = req.tenantId!;
  const { target_url } = parsed.data;
  // Auto-generate a Stripe-style signing secret if the client didn't provide one
  const secret = parsed.data.secret ?? `whsec_${crypto.randomBytes(24).toString("hex")}`;

  try {
    const result = await pool.query(
      `INSERT INTO webhook_endpoints (tenant_id, target_url, secret)
       VALUES ($1, $2, $3)
       RETURNING id, target_url, secret, is_active, created_at`,
      [tenantId, target_url, secret]
    );

    return res.status(201).json({ webhook: result.rows[0] });
  } catch (err) {
    console.error("POST /webhooks error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 2. GET /webhooks — list this tenant's endpoints (secret is intentionally hidden)
webhooksRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.tenantId!;

  try {
    const result = await pool.query(
      `SELECT id, target_url, is_active, created_at
       FROM webhook_endpoints
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [tenantId]
    );

    return res.status(200).json({ webhooks: result.rows });
  } catch (err) {
    console.error("GET /webhooks error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// 3. GET /webhooks/deliveries — inspect recent webhook delivery attempts & errors
webhooksRouter.get("/deliveries", async (req: Request, res: Response) => {
  const tenantId = req.tenantId!;

  try {
    const result = await pool.query(
      `SELECT d.id, d.endpoint_id, e.target_url, d.event_type, d.status,
              d.http_status, d.attempt_count, d.last_error, d.created_at
       FROM webhook_deliveries d
       JOIN webhook_endpoints e ON e.id = d.endpoint_id
       WHERE e.tenant_id = $1
       ORDER BY d.created_at DESC
       LIMIT 50`,
      [tenantId]
    );

    return res.status(200).json({ deliveries: result.rows });
  } catch (err) {
    console.error("GET /webhooks/deliveries error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});