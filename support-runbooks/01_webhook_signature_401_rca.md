# Runbook 01: Partner Webhook Verification Failing (`401 Invalid Signature`)

## Symptom
A B2B partner reports that their webhook endpoint is receiving `order.created` events from OrderHook, but their HMAC-SHA256 verification fails and returns `HTTP 401`.

## Most Common Root Causes (Check in Order)
1. **Parsed JSON instead of raw body:** The partner parsed the request with `express.json()` and ran `JSON.stringify(req.body)` before computing HMAC. Any whitespace or key-order difference breaks the SHA-256 digest.
2. **Wrong `whsec_` signing secret:** The partner copied an old secret or has trailing whitespace/newlines in their `.env`.
3. **Missing timestamp prefix in signed string:** OrderHook signs `${timestamp}.${rawBody}` (using `t=` from `X-OrderHook-Signature`), not `rawBody` alone.

## Diagnostic Steps
1. Check recent `401` responses for this tenant in PostgreSQL:
   ```sql
   SELECT d.id, e.target_url, d.status, d.http_status, d.attempt_count, d.last_error, d.created_at
   FROM webhook_deliveries d
   JOIN webhook_endpoints e ON e.id = d.endpoint_id
   WHERE e.tenant_id = '<TENANT_UUID>'
     AND d.http_status = 401
   ORDER BY d.created_at DESC
   LIMIT 20;
   ```
2. Verify the partner is reading the `X-OrderHook-Signature` header (`t=<unix_seconds>,v1=<hex_hmac>`) and comparing using constant-time comparison (`crypto.timingSafeEqual`).

## Customer Reply Template
> Hi [Partner Name],
>
> We checked your webhook delivery logs and confirmed OrderHook is delivering `order.created` events to `[target_url]`, which is returning `HTTP 401` on all 3 retry attempts.
>
> In most cases, this happens because the HMAC-SHA256 check is computed on a re-serialized JSON object rather than the **raw request bytes**, or without the `t.` timestamp prefix. Please verify that your handler computes:
> `HMAC_SHA256(secret, "${timestamp}.${rawBody}")`
> against the `v1` value in `X-OrderHook-Signature`.
>
> If you'd like to rotate your signing secret, you can register a fresh endpoint via `POST /webhooks` and we'll validate the next test event together.
