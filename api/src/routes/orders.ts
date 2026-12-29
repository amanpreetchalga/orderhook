import { Router, Request, Response } from "express";
import { z } from "zod";
import { pool } from "../db/pool";
import { dispatchOrderCreatedEvent } from "../services/webhookDispatcher";

export const ordersRouter = Router();

// Validate the incoming order payload
const createOrderSchema = z.object({
  items: z
    .array(
      z.object({
        sku: z.string().trim().min(1, "SKU is required"),
        quantity: z.number().int("Quantity must be a whole number").positive("Quantity must be at least 1"),
      })
    )
    .min(1, "Order must contain at least one item"),
});

// POST /orders — atomic stock deduction + idempotency protection
ordersRouter.post("/", async (req: Request, res: Response) => {
  const idempotencyKey = req.header("Idempotency-Key")?.trim();
  if (!idempotencyKey) {
    return res.status(400).json({ error: "Missing required Idempotency-Key header" });
  }

  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }

  const tenantId = req.tenantId!;
  const { items } = parsed.data;

  // Transactions MUST use one dedicated client from the pool (not pool.query)
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // 1. Idempotency check: did this tenant already send this exact key?
    const existing = await client.query(
      `SELECT id, status, total_cents, idempotency_key, created_at
       FROM orders
       WHERE tenant_id = $1 AND idempotency_key = $2`,
      [tenantId, idempotencyKey]
    );

    if (existing.rows.length > 0) {
      await client.query("ROLLBACK");
      return res.status(200).json({ order: existing.rows[0], replayed: true });
    }

    // 2. Lock & verify stock for every requested SKU, calculate total on the server
    let totalCents = 0;
    const resolvedItems: Array<{
      inventoryItemId: string;
      sku: string;
      quantity: number;
      unitPriceCents: number;
    }> = [];

    for (const item of items) {
      const invResult = await client.query(
        `SELECT id, sku, quantity, unit_price_cents
         FROM inventory_items
         WHERE tenant_id = $1 AND sku = $2
         FOR UPDATE`,
        [tenantId, item.sku]
      );

      if (invResult.rows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: `SKU '${item.sku}' not found` });
      }

      const inv = invResult.rows[0];
      if (inv.quantity < item.quantity) {
        await client.query("ROLLBACK");
        return res.status(409).json({
          error: `Insufficient stock for SKU '${item.sku}' (available: ${inv.quantity}, requested: ${item.quantity})`,
        });
      }

      totalCents += inv.unit_price_cents * item.quantity;
      resolvedItems.push({
        inventoryItemId: inv.id,
        sku: inv.sku,
        quantity: item.quantity,
        unitPriceCents: inv.unit_price_cents,
      });
    }

    // 3. Create the order header row
    const orderResult = await client.query(
      `INSERT INTO orders (tenant_id, idempotency_key, status, total_cents)
       VALUES ($1, $2, 'CONFIRMED', $3)
       RETURNING id, status, total_cents, idempotency_key, created_at`,
      [tenantId, idempotencyKey, totalCents]
    );
    const order = orderResult.rows[0];

    // 4. Insert each line item and deduct stock
    for (const line of resolvedItems) {
      await client.query(
        `INSERT INTO order_items (order_id, inventory_item_id, quantity, unit_price_cents)
         VALUES ($1, $2, $3, $4)`,
        [order.id, line.inventoryItemId, line.quantity, line.unitPriceCents]
      );

      await client.query(
        `UPDATE inventory_items
         SET quantity = quantity - $1, updated_at = NOW()
         WHERE id = $2`,
        [line.quantity, line.inventoryItemId]
      );
    }

    await client.query("COMMIT");

    // Fire-and-forget: never make the customer wait for a slow/down webhook receiver
    void dispatchOrderCreatedEvent(tenantId, order, resolvedItems).catch((err) => {
      console.error("Webhook dispatch error:", err);
    });
    
    return res.status(201).json({ order, items: resolvedItems, replayed: false });
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("POST /orders error:", err);
    return res.status(500).json({ error: "Internal server error" });
  } finally {
    // Always hand the connection back to the pool, even if an error occurred
    client.release();
  }
});

// GET /orders — list only the authenticated tenant's orders
ordersRouter.get("/", async (req: Request, res: Response) => {
  const tenantId = req.tenantId!;

  try {
    const result = await pool.query(
      `SELECT id, status, total_cents, idempotency_key, created_at
       FROM orders
       WHERE tenant_id = $1
       ORDER BY created_at DESC`,
      [tenantId]
    );

    return res.status(200).json({ orders: result.rows });
  } catch (err) {
    console.error("GET /orders error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});