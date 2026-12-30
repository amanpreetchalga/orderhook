import { test, expect } from "@playwright/test";

const API_KEY = process.env.DEMO_API_KEY ?? "oh_dev_demo_key_123";
const uniqueSku = (prefix: string) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

test.describe("Authentication & Inventory API", () => {
  test("rejects missing X-API-Key with 401", async ({ request }) => {
    const res = await request.get("/me");
    expect(res.status()).toBe(401);
  });

  test("rejects invalid X-API-Key with 401", async ({ request }) => {
    const res = await request.get("/me", {
      headers: { "X-API-Key": "oh_invalid_key_000" },
    });
    expect(res.status()).toBe(401);
  });

  test("accepts valid X-API-Key on GET /me", async ({ request }) => {
    const res = await request.get("/me", {
      headers: { "X-API-Key": API_KEY },
    });
    expect(res.status()).toBe(200);
  });

  test("rejects negative inventory quantity via Zod with 400", async ({ request }) => {
    const res = await request.post("/inventory", {
      headers: { "X-API-Key": API_KEY },
      data: {
        sku: uniqueSku("BAD"),
        name: "Invalid Stock Item",
        quantity: -5,
        unit_price_cents: 500,
      },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.error).toBe("Validation failed");
    expect(body.details?.quantity).toBeDefined();
  });

  test("creates item (201), lists it (200), and blocks duplicate SKU (409)", async ({ request }) => {
    const sku = uniqueSku("INV");
    const payload = {
      sku,
      name: "QA Test Coffee",
      quantity: 20,
      unit_price_cents: 1250,
    };

    // 1. Create -> 201
    const createRes = await request.post("/inventory", {
      headers: { "X-API-Key": API_KEY },
      data: payload,
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    expect(created.item.sku).toBe(sku);
    expect(created.item.quantity).toBe(20);

    // 2. List -> contains created SKU
    const listRes = await request.get("/inventory", {
      headers: { "X-API-Key": API_KEY },
    });
    expect(listRes.status()).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.items.some((i: any) => i.sku === sku)).toBe(true);

    // 3. Duplicate SKU -> 409 Conflict
    const dupRes = await request.post("/inventory", {
      headers: { "X-API-Key": API_KEY },
      data: payload,
    });
    expect(dupRes.status()).toBe(409);
  });
});