import http from "http";
import crypto from "crypto";

const PORT = 4000;
const SECRET = process.env.WEBHOOK_SECRET ?? "";

function verifySignature(secret: string, headerValue: string | undefined, rawBody: string): boolean {
  if (!secret || !headerValue) return false;

  // Header format: t=<timestamp>,v1=<hex_hmac>
  const parts = Object.fromEntries(headerValue.split(",").map((p) => p.split("=")));
  const timestamp = parts["t"];
  const receivedSig = parts["v1"];
  if (!timestamp || !receivedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  const a = Buffer.from(receivedSig, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length) return false;

  // Constant-time comparison prevents timing attacks
  return crypto.timingSafeEqual(a, b);
}

const server = http.createServer((req, res) => {
  if (req.method !== "POST" || req.url !== "/webhook") {
    res.writeHead(404).end("Not found");
    return;
  }

  let rawBody = "";
  req.on("data", (chunk) => {
    rawBody += chunk;
  });

  req.on("end", () => {
    const sigHeader = req.headers["x-orderhook-signature"] as string | undefined;
    const eventType = req.headers["x-orderhook-event"] as string | undefined;

    if (!verifySignature(SECRET, sigHeader, rawBody)) {
      console.error("[REJECTED] Invalid or missing HMAC signature!");
      res.writeHead(401).end("Invalid signature");
      return;
    }

    console.log(`\n[VERIFIED] Received ${eventType} with valid HMAC-SHA256 signature:`);
    console.log(JSON.stringify(JSON.parse(rawBody), null, 2));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ received: true }));
  });
});

server.listen(PORT, () => {
  console.log(`Mock partner webhook receiver listening on http://localhost:${PORT}/webhook`);
  if (!SECRET) {
    console.warn("WARNING: WEBHOOK_SECRET is empty—all signatures will fail until you set it.");
  }
});