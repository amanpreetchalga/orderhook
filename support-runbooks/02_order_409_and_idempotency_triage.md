# Runbook 02: Order `409 Conflict` & Network-Retry Idempotency Triage

## Symptom
A partner's POS or e-commerce integration reports either:
- Unexpected `409 Conflict` errors when placing orders, OR
- Fear of double-charging customers after a client-side Wi-Fi/network timeout during `POST /orders`.

## Diagnostic Steps
1. **Check whether the order already succeeded (Idempotency audit):**
   ```sql
   SELECT id, status, total_cents, idempotency_key, created_at
   FROM orders
   WHERE tenant_id = '<TENANT_UUID>'
     AND idempotency_key = '<CLIENT_IDEMPOTENCY_KEY>';
   ```
   - If a row exists, retrying `POST /orders` with the **same** `Idempotency-Key` is 100% safe and returns `200 OK` with `"replayed": true` without deducting stock again.
2. **Audit current inventory stock for `409 Conflict`:**
   ```sql
   SELECT sku, name, quantity, unit_price_cents, updated_at
   FROM inventory_items
   WHERE tenant_id = '<TENANT_UUID>'
     AND sku = '<SKU>';
   ```
   - Because OrderHook uses `SELECT ... FOR UPDATE` row locking inside a PostgreSQL transaction, simultaneous requests cannot oversell below `0`. Any `409 Conflict` rolls back cleanly with zero partial writes.

## Escalation Criteria (Escalate to Backend Engineering Only If)
- `inventory_items.quantity` is negative (indicates a constraint or transaction bypass).
- Two distinct `orders` rows exist with the same `(tenant_id, idempotency_key)`.

## Customer Reply Template
> Hi [Partner Name],
>
> We audited your order logs for key `[idempotency_key]` and SKU `[sku]`:
> - **Stock status:** Current available quantity is `[N]`, so the request for `[requested]` units was cleanly rejected with `409 Conflict` and rolled back (no order was created and no stock was deducted).
> - **Retry safety:** For timed-out requests, safely retry with the exact same `Idempotency-Key` header—OrderHook will return `200 OK` (`replayed: true`) with the original order if it already succeeded.
