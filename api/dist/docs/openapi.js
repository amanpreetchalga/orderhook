"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openApiSpec = void 0;
exports.openApiSpec = {
    openapi: "3.0.3",
    info: {
        title: "OrderHook B2B API",
        version: "0.1.0",
        description: "Multi-tenant B2B Order, Inventory, and Webhook Integration API. Click 'Authorize' and enter your X-API-Key to test protected endpoints.",
    },
    servers: [{ url: "http://localhost:3000", description: "Local dev server" }],
    components: {
        securitySchemes: {
            ApiKeyAuth: {
                type: "apiKey",
                in: "header",
                name: "X-API-Key",
            },
        },
    },
    paths: {
        "/health": {
            get: {
                summary: "Health & database connectivity check",
                responses: {
                    "200": { description: "API and PostgreSQL are healthy" },
                    "500": { description: "Database unreachable" },
                },
            },
        },
        "/me": {
            get: {
                summary: "Verify API key and return current tenant",
                security: [{ ApiKeyAuth: [] }],
                responses: {
                    "200": { description: "Authenticated tenant details" },
                    "401": { description: "Missing or invalid X-API-Key" },
                },
            },
        },
        "/inventory": {
            get: {
                summary: "List inventory items for the authenticated tenant",
                security: [{ ApiKeyAuth: [] }],
                responses: {
                    "200": { description: "List of inventory items" },
                    "401": { description: "Unauthorized" },
                },
            },
            post: {
                summary: "Create a new inventory item",
                security: [{ ApiKeyAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["sku", "name", "quantity", "unit_price_cents"],
                                properties: {
                                    sku: { type: "string", example: "SKU-003" },
                                    name: { type: "string", example: "Oat Milk 1L" },
                                    quantity: { type: "integer", minimum: 0, example: 25 },
                                    unit_price_cents: { type: "integer", minimum: 0, example: 299 },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": { description: "Inventory item created" },
                    "400": { description: "Zod validation failed" },
                    "409": { description: "Duplicate SKU for this tenant" },
                },
            },
        },
        "/orders": {
            get: {
                summary: "List orders for the authenticated tenant",
                security: [{ ApiKeyAuth: [] }],
                responses: {
                    "200": { description: "List of orders" },
                    "401": { description: "Unauthorized" },
                },
            },
            post: {
                summary: "Create an order (transactional stock deduction + idempotency)",
                security: [{ ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "Idempotency-Key",
                        in: "header",
                        required: true,
                        schema: { type: "string", example: "order-swagger-001" },
                        description: "Unique client-generated key to prevent duplicate orders on retry",
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["items"],
                                properties: {
                                    items: {
                                        type: "array",
                                        items: {
                                            type: "object",
                                            required: ["sku", "quantity"],
                                            properties: {
                                                sku: { type: "string", example: "SKU-001" },
                                                quantity: { type: "integer", minimum: 1, example: 1 },
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": { description: "Order created and stock deducted" },
                    "200": { description: "Idempotent replay of existing order" },
                    "400": { description: "Missing Idempotency-Key or invalid payload" },
                    "404": { description: "SKU not found" },
                    "409": { description: "Insufficient stock" },
                },
            },
        },
        "/webhooks": {
            get: {
                summary: "List registered webhook endpoints (secrets hidden)",
                security: [{ ApiKeyAuth: [] }],
                responses: {
                    "200": { description: "List of webhook endpoints" },
                    "401": { description: "Unauthorized" },
                },
            },
            post: {
                summary: "Register a webhook endpoint and generate an HMAC signing secret",
                security: [{ ApiKeyAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: {
                                type: "object",
                                required: ["target_url"],
                                properties: {
                                    target_url: { type: "string", example: "http://localhost:4000/webhook" },
                                },
                            },
                        },
                    },
                },
                responses: {
                    "201": { description: "Webhook endpoint created (secret returned once)" },
                    "400": { description: "Invalid URL" },
                },
            },
        },
        "/webhooks/deliveries": {
            get: {
                summary: "List recent webhook delivery attempts, HTTP statuses, and errors",
                security: [{ ApiKeyAuth: [] }],
                responses: {
                    "200": { description: "Delivery audit log" },
                    "401": { description: "Unauthorized" },
                },
            },
        },
    },
};
