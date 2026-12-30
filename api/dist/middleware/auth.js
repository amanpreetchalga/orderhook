"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.requireApiKey = requireApiKey;
const crypto_1 = __importDefault(require("crypto"));
const pool_1 = require("../db/pool");
async function requireApiKey(req, res, next) {
    const apiKey = req.header("x-api-key");
    if (!apiKey) {
        res.status(401).json({ error: "Missing X-API-Key header" });
        return;
    }
    // Hash the incoming key with SHA-256 (matching what Postgres stored)
    const keyHash = crypto_1.default.createHash("sha256").update(apiKey).digest("hex");
    try {
        // Parameterized query ($1) prevents SQL injection
        const result = await pool_1.pool.query("SELECT id, name FROM tenants WHERE api_key_hash = $1", [keyHash]);
        if (result.rows.length === 0) {
            res.status(401).json({ error: "Invalid API key" });
            return;
        }
        // Attach verified tenant info to req, then pass control to the actual route
        req.tenantId = result.rows[0].id;
        req.tenantName = result.rows[0].name;
        next();
    }
    catch (err) {
        res.status(500).json({ error: "Authentication check failed" });
    }
}
