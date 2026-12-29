import crypto from "crypto";
import { NextFunction, Request, Response } from "express";
import { pool } from "../db/pool";

// Inffo to TypeScript: adding tenantId and tenantName to Express's Request object
declare global {
  namespace Express {
    interface Request {
      tenantId?: string;
      tenantName?: string;
    }
  }
}

export async function requireApiKey(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const apiKey = req.header("x-api-key");

  if (!apiKey) {
    res.status(401).json({ error: "Missing X-API-Key header" });
    return;
  }

  // Hash the incoming key with SHA-256 (matching what Postgres stored)
  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex");

  try {
    // Parameterized query ($1) prevents SQL injection
    const result = await pool.query<{ id: string; name: string }>(
      "SELECT id, name FROM tenants WHERE api_key_hash = $1",
      [keyHash]
    );

    if (result.rows.length === 0) {
      res.status(401).json({ error: "Invalid API key" });
      return;
    }

    // Attach verified tenant info to req, then pass control to the actual route
    req.tenantId = result.rows[0].id;
    req.tenantName = result.rows[0].name;
    next();
  } catch (err) {
    res.status(500).json({ error: "Authentication check failed" });
  }
}