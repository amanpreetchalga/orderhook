"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pool = void 0;
exports.checkDbHealth = checkDbHealth;
const pg_1 = require("pg");
const env_1 = require("../config/env");
exports.pool = new pg_1.Pool({
    connectionString: env_1.env.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30000,
});
async function checkDbHealth() {
    const result = await exports.pool.query("SELECT 1 AS ok");
    return result.rows[0]?.ok === 1;
}
