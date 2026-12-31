# Runbook 03: Missing Webhooks (`FAILED` Deliveries & Retry Exhaustion)

## Symptom
A partner reports that orders were created successfully (`201 Created`), but their downstream system never received the `order.created` webhook.

## Diagnostic Steps
1. **Confirm the endpoint is active for the tenant:**
   ```sql
   SELECT id, target_url, is_active, created_at
   FROM webhook_endpoints
   WHERE tenant_id = '<TENANT_UUID>';
   ```
2. **Inspect failed deliveries, HTTP status codes, and error messages:**
   ```sql
   SELECT d.id, e.target_url, d.status, d.http_status, d.attempt_count, d.last_error, d.created_at
   FROM webhook_deliveries d
   JOIN webhook_endpoints e ON e.id = d.endpoint_id
   WHERE e.tenant_id = '<TENANT_UUID>'
     AND d.status = 'FAILED'
   ORDER BY d.created_at DESC
   LIMIT 25;
   ```
3. **Classify the root cause from `http_status` and `last_error`:**
   - **`http_status IS NULL` + `fetch failed` / timeout:** Partner server was unreachable, DNS failed, firewall blocked traffic, or response exceeded OrderHook's 5-second timeout on all 3 attempts.
   - **`http_status` 500 / 502 / 503 / 504:** Partner's own backend threw an error on all 3 attempts.
   - **`http_status` 404 / 405:** Partner registered the wrong path or disabled `POST` on their route.
   - **Zero rows in `webhook_deliveries`:** Either `is_active = FALSE`, no endpoint was registered, or the OrderHook dispatcher threw an internal error (escalate to Backend Engineering with API logs).

## Customer Reply Template
> Hi [Partner Name],
>
> We inspected the webhook delivery log for `[target_url]`. OrderHook attempted delivery **3 times** with backoff for order `[order_id]`, and all 3 attempts failed with `[HTTP status / timeout error]`.
>
> Because `POST /orders` is decoupled from webhook delivery, your orders were still confirmed normally. Once your endpoint responds with `2xx` within 5 seconds, new `order.created` events will resume automatically—and you can always audit delivery status directly via `GET /webhooks/deliveries`.
