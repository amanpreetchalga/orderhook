import { test, expect } from "@playwright/test";

const API_KEY = process.env.DEMO_API_KEY ?? "oh_dev_demo_key_123";
const uniqueTag = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

test.describe("Transactional Orders & Idempotency", () => {
  test("rejects POST /orders without Idempotency-Key header (400)", async ({ request }) => {
    const res = await request.post("/orders", {
      headers: { "X-API-Key": API_KEY },
      data: { items: [{ sku: "SKU-001", quantity: 1 }] },
    });
    expect(res.status()).toBe(400);
  });

  test("deducts stock atomically, replays Idempotency-Key safely, and rolls back on low stock", async ({
    request,
  }) => {
    const sku = uniqueTag("ORD-SKU");
    const idemKey = uniqueTag("idem");

    // Seed a fresh product with quantity = 10, price = 1500 cents
    const seedRes = await request.post("/inventory", {
      headers: { "X-API-Key": API_KEY },
      data: { sku, name: "Transactional Tea", quantity: 10, unit_price_cents: 1500 },
    });
    expect(seedRes.status()).toBe(201);

    // 1. Place order for 3 units -> 201 Created, total = 4500 cents
    const orderRes = await request.post("/orders", {
      headers: { "X-API-Key": API_KEY, "Idempotency-Key": idemKey },
      data: { items: [{ sku, quantity: 3 }] },
    });
    expect(orderRes.status()).toBe(201);
    const orderBody = await orderRes.json();
    expect(orderBody.replayed).toBe(false);
    expect(orderBody.order.total_cents).toBe(4500);

    // 2. Replay exact same Idempotency-Key -> 200 OK, replayed: true, same order ID
    const replayRes = await request.post("/orders", {
      headers: { "X-API-Key": API_KEY, "Idempotency-Key": idemKey },
      data: { items: [{ sku, quantity: 3 }] },
    });
    expect(replayRes.status()).toBe(200);
    const replayBody = await replayRes.json();
    expect(replayBody.replayed).toBe(true);
    expect(replayBody.order.id).toBe(orderBody.order.id);

    // 3. Try ordering 99 units (only 7 left) -> 409 Conflict
    const overRes = await request.post("/orders", {
      headers: { "X-API-Key": API_KEY, "Idempotency-Key": uniqueTag("idem-over") },
      data: { items: [{ sku, quantity: 99 }] },
    });
    expect(overRes.status()).toBe(409);

    // 4. Verify stock is STILL 7 (not 4 from replay, and untouched by 409 rollback)
    const invRes = await request.get("/inventory", {
      headers: { "X-API-Key": API_KEY },
    });
    const invBody = await invRes.json();
    const item = invBody.items.find((i: any) => i.sku === sku);
    expect(item.quantity).toBe(7);
  });
});