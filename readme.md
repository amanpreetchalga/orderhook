# OrderHook — Multi-Tenant B2B Order, Inventory & Webhook Platform

[OrderHook CI \& Live QA Report](https://www.google.com/search?q=https%3A%2F%2Fgithub.com%2Famanpreetchalga%2Forderhook%2Factions%2Fworkflows%2Fci.yml)

**Live Automated QA Report (GitHub Pages):** https://amanpreetchalga.github.io/orderhook/

OrderHook is a production-style B2B backend, automated QA suite, and developer support repository built with **Node.js, TypeScript, Express, PostgreSQL 16, Docker, Playwright, and GitHub Actions**.

## What This Repository Demonstrates

| Track | Folder | Highlights |
| :--- | :--- | :--- |
| **QA Automation / SDET** | `e2e-tests/` & `.github/workflows/ci.yml` | Playwright TypeScript API & E2E contract tests running against PostgreSQL 16 in CI, ephemeral in-test HMAC webhook receiver with `500 -> 200` retry verification, and auto-published HTML report on GitHub Pages. |
| **Backend Engineering** | `api/` | Multi-tenant SHA-256 `X-API-Key` auth, parameterized SQL (`pg`), runtime Zod validation, transactional stock deduction with `SELECT ... FOR UPDATE` row locking, `Idempotency-Key` replay protection, HMAC-SHA256 signed webhooks with 3-attempt backoff, OpenAPI 3.0 `/docs`, and multi-stage non-root `Dockerfile`. |
| **B2B Technical Support** | `support-runbooks/` | Ready-to-import Postman collection and 3 incident RCA runbooks with PostgreSQL diagnostic queries and customer-facing escalation templates. |

## API Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | API and PostgreSQL connectivity check (`SELECT 1`) |
| `GET` | `/docs` | Public | Interactive Swagger / OpenAPI 3.0 UI (`/openapi.json` raw spec) |
| `GET` | `/me` | `X-API-Key` | Verify API key and return authenticated tenant |
| `POST` | `/inventory` | `X-API-Key` | Create a SKU with Zod validation (`201` / `400` / `409`) |
| `GET` | `/inventory` | `X-API-Key` | List tenant-isolated inventory items |
| `POST` | `/orders` | `X-API-Key` + `Idempotency-Key` | Atomic stock deduction (`FOR UPDATE`) + idempotent replay (`201` / `200` / `409`) |
| `GET` | `/orders` | `X-API-Key` | List tenant orders |
| `POST` | `/webhooks` | `X-API-Key` | Register callback URL and generate `whsec_` HMAC signing secret |
| `GET` | `/webhooks` | `X-API-Key` | List registered endpoints (secrets hidden) |
| `GET` | `/webhooks/deliveries` | `X-API-Key` | Audit delivery statuses (`PENDING` / `SUCCESS` / `FAILED`), HTTP codes, and retries |

## Quick Start (Local Development)

1. **Start PostgreSQL 16 via Docker Compose:**
   ```bash
   docker compose up -d
   ```
2. **Start the API dev server:**
   ```bash
   cd api
   npm install
   npm run dev
   ```
   Open interactive Swagger docs at `http://localhost:3000/docs` and authorize with `oh_dev_demo_key_123`.
3. **Run the Playwright E2E test suite:**
   ```bash
   cd e2e-tests
   npm install
   npm test
   npm run report
   ```

## Support Runbooks & Postman Collection

- [Postman Collection (orderhook.postman\_collection.json)](https://www.google.com/search?q=support-runbooks%2Forderhook.postman_collection.json)
- [Runbook 01: Partner Webhook 401 Invalid Signature RCA](https://www.google.com/search?q=support-runbooks%2F01-webhook-signature-401-rca.md)
- [Runbook 02: Order 409 Conflict \& Idempotency Triage](https://www.google.com/search?q=support-runbooks%2F02-order-409-and-idempotency-triage.md)
- [Runbook 03: Missing Webhooks (FAILED Deliveries \& Retries)](https://www.google.com/search?q=support-runbooks%2F03-webhook-delivery-failures-and-retries.md)
