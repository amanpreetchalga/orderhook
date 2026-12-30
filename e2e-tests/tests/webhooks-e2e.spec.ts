import http from "http";
import crypto from "crypto";
import { test, expect } from "@playwright/test";

const API_KEY = process.env.DEMO_API_KEY ?? "oh_dev_demo_key_123";
const uniqueTag = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

function verifyHmac(secret: string, headerValue: string | undefined, rawBody: string): boolean {
  if (!headerValue) return false;
  const parts = Object.fromEntries(headerValue.split(",").map((p) => p.split("=")));
  if (!parts["t"] || !parts["v1"]) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${parts["t"]}.${rawBody}`)
    .digest("hex");
  const a = Buffer.from(parts["v1"], "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

test.describe("End-to-End Signed Webhooks & Retry Recovery", () => {
  test("delivers HMAC-SHA256 signed order.created event and recovers from a 500 retry", async ({
    request,
  }) => {
    let attempts = 0;
    let capturedSig: string | undefined;
    let capturedBody = "";

    // Spin up a temporary receiver that fails Attempt 1 (500) and succeeds Attempt 2 (200)
    const server = http.createServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        attempts += 1;
        capturedSig = req.headers["x-orderhook-signature"] as string | undefined;
        capturedBody = body;

        if (attempts === 1) {
          res.writeHead(500).end("Simulated transient failure");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true }));
      });
    });

    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address() as { port: number };
    const targetUrl = `http://127.0.0.1:${address.port}/webhook`;

    try {
      // 1. Register ephemeral webhook endpoint
      const regRes = await request.post("/webhooks", {
        headers: { "X-API-Key": API_KEY },
        data: { target_url: targetUrl },
      });
      expect(regRes.status()).toBe(201);
      const { webhook } = await regRes.json();
      expect(webhook.secret).toMatch(/^whsec_/);

      // 2. Confirm GET /webhooks hides the secret
      const listRes = await request.get("/webhooks", {
        headers: { "X-API-Key": API_KEY },
      });
      const listBody = await listRes.json();
      const listed = listBody.webhooks.find((w: any) => w.id === webhook.id);
      expect(listed).toBeDefined();
      expect(listed.secret).toBeUndefined();

      // 3. Seed an item and place an order to trigger the webhook
      const sku = uniqueTag("WH-SKU");
      await request.post("/inventory", {
        headers: { "X-API-Key": API_KEY },
        data: { sku, name: "Webhook Beans", quantity: 5, unit_price_cents: 1000 },
      });

      const orderRes = await request.post("/orders", {
        headers: { "X-API-Key": API_KEY, "Idempotency-Key": uniqueTag("idem-wh") },
        data: { items: [{ sku, quantity: 1 }] },
      });
      expect(orderRes.status()).toBe(201);

      // 4. Poll until retry succeeds (Attempt 1 fails with 500, Attempt 2 succeeds after 1s)
      await expect
        .poll(() => attempts, { timeout: 6000 })
        .toBeGreaterThanOrEqual(2);

      // 5. Cryptographically verify the HMAC-SHA256 signature
      expect(verifyHmac(webhook.secret, capturedSig, capturedBody)).toBe(true);
      const parsedPayload = JSON.parse(capturedBody);
      expect(parsedPayload.event).toBe("order.created");

      // 6. Verify the delivery audit log recorded SUCCESS on attempt 2
      await expect
        .poll(
          async () => {
            const delRes = await request.get("/webhooks/deliveries", {
              headers: { "X-API-Key": API_KEY },
            });
            const delBody = await delRes.json();
            const match = delBody.deliveries.find((d: any) => d.endpoint_id === webhook.id);
            return match ? `${match.status}:${match.attempt_count}` : "MISSING";
          },
          { timeout: 5000 }
        )
        .toBe("SUCCESS:2");
    } finally {
      server.close();
    }
  });
});