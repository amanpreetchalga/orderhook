"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.signWebhookPayload = signWebhookPayload;
exports.dispatchOrderCreatedEvent = dispatchOrderCreatedEvent;
const crypto_1 = __importDefault(require("crypto"));
const pool_1 = require("../db/pool");
const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [0, 1000, 2000]; // Attempt 1: immediate, Attempt 2: +1s, Attempt 3: +2s
const REQUEST_TIMEOUT_MS = 5000;
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function signWebhookPayload(secret, timestamp, rawBody) {
    const hmac = crypto_1.default
        .createHmac("sha256", secret)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex");
    return `t=${timestamp},v1=${hmac}`;
}
async function deliverToEndpoint(endpoint, eventType, payload) {
    // 1. Create a PENDING audit log row first
    const insertResult = await pool_1.pool.query(`INSERT INTO webhook_deliveries (endpoint_id, event_type, payload, status, attempt_count)
     VALUES ($1, $2, $3::jsonb, 'PENDING', 0)
     RETURNING id`, [endpoint.id, eventType, JSON.stringify(payload)]);
    const deliveryId = insertResult.rows[0].id;
    const rawBody = JSON.stringify(payload);
    // 2. Attempt delivery up to MAX_ATTEMPTS times with backoff
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const delayMs = RETRY_DELAYS_MS[attempt - 1] ?? 2000;
        if (delayMs > 0) {
            await sleep(delayMs);
        }
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = signWebhookPayload(endpoint.secret, timestamp, rawBody);
        let httpStatus = null;
        let lastError = null;
        try {
            const response = await fetch(endpoint.target_url, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "X-OrderHook-Event": eventType,
                    "X-OrderHook-Delivery-Id": deliveryId,
                    "X-OrderHook-Timestamp": String(timestamp),
                    "X-OrderHook-Signature": signature,
                },
                body: rawBody,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            });
            httpStatus = response.status;
            if (response.ok) {
                await pool_1.pool.query(`UPDATE webhook_deliveries
           SET status = 'SUCCESS',
               http_status = $1,
               attempt_count = $2,
               next_retry_at = NULL,
               last_error = NULL
           WHERE id = $3`, [httpStatus, attempt, deliveryId]);
                return;
            }
            lastError = `Endpoint responded with HTTP ${httpStatus}`;
        }
        catch (err) {
            lastError = err?.message ?? "Network or timeout error";
        }
        // 3. Record the failed attempt (PENDING if retries remain, FAILED on final attempt)
        const isFinalAttempt = attempt === MAX_ATTEMPTS;
        const nextDelayMs = RETRY_DELAYS_MS[attempt] ?? 2000;
        const nextRetryAt = isFinalAttempt ? null : new Date(Date.now() + nextDelayMs);
        await pool_1.pool.query(`UPDATE webhook_deliveries
       SET status = $1,
           http_status = $2,
           attempt_count = $3,
           next_retry_at = $4,
           last_error = $5
       WHERE id = $6`, [isFinalAttempt ? "FAILED" : "PENDING", httpStatus, attempt, nextRetryAt, lastError, deliveryId]);
    }
}
async function dispatchOrderCreatedEvent(tenantId, order, items) {
    const endpointsResult = await pool_1.pool.query(`SELECT id, target_url, secret
     FROM webhook_endpoints
     WHERE tenant_id = $1 AND is_active = TRUE`, [tenantId]);
    if (endpointsResult.rows.length === 0) {
        return;
    }
    const eventPayload = {
        event: "order.created",
        occurred_at: new Date().toISOString(),
        data: { order, items },
    };
    // Deliver to all active endpoints for this tenant in parallel
    await Promise.allSettled(endpointsResult.rows.map((endpoint) => deliverToEndpoint(endpoint, "order.created", eventPayload)));
}
