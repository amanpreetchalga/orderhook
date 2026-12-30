"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inventoryRouter = void 0;
const express_1 = require("express");
const zod_1 = require("zod");
const pool_1 = require("../db/pool");
exports.inventoryRouter = (0, express_1.Router)();
// 1. Define the exact shape of a valid incoming product
const createInventorySchema = zod_1.z.object({
    sku: zod_1.z.string().trim().min(1, "SKU is required").max(64),
    name: zod_1.z.string().trim().min(1, "Name is required").max(200),
    quantity: zod_1.z.number().int("Stock must be a whole number").nonnegative("Stock cannot be negative"),
    unit_price_cents: zod_1.z.number().int("Price must be in whole cents").nonnegative("Price cannot be negative"),
});
// 2. POST /inventory — create a new inventory item for the authenticated tenant
exports.inventoryRouter.post("/", async (req, res) => {
    const parsed = createInventorySchema.safeParse(req.body);
    if (!parsed.success) {
        return res.status(400).json({
            error: "Validation failed",
            details: parsed.error.flatten().fieldErrors,
        });
    }
    const { sku, name, quantity, unit_price_cents } = parsed.data;
    const tenantId = req.tenantId;
    try {
        const result = await pool_1.pool.query(`INSERT INTO inventory_items (tenant_id, sku, name, quantity, unit_price_cents)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, sku, name, quantity, unit_price_cents, updated_at`, [tenantId, sku, name, quantity, unit_price_cents]);
        return res.status(201).json({ item: result.rows[0] });
    }
    catch (err) {
        // Postgres error code 23505 = unique constraint violation (duplicate SKU for this tenant)
        if (err?.code === "23505") {
            return res.status(409).json({ error: `SKU '${sku}' already exists for this tenant` });
        }
        console.error("POST /inventory error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
});
// 3. GET /inventory — list only the authenticated tenant's inventory items
exports.inventoryRouter.get("/", async (req, res) => {
    const tenantId = req.tenantId;
    try {
        const result = await pool_1.pool.query(`SELECT id, sku, name, quantity, unit_price_cents, updated_at
       FROM inventory_items
       WHERE tenant_id = $1
       ORDER BY updated_at DESC`, [tenantId]);
        return res.status(200).json({ items: result.rows });
    }
    catch (err) {
        console.error("GET /inventory error:", err);
        return res.status(500).json({ error: "Internal server error" });
    }
});
