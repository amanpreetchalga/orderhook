import { test, expect } from "@playwright/test";

const uniqueSku = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

test.describe("OrderHook Dashboard UI (Real Browser E2E)", () => {
  test("creates a product via UI form and places an order that decrements stock live", async ({
    page,
  }) => {
    const sku = uniqueSku("UI-SKU");

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "OrderHook Merchant Dashboard" })).toBeVisible();

    // 1. Fill out the Add Product form using accessible label locators
    await page.getByLabel("SKU").fill(sku);
    await page.getByLabel("Product Name").fill("Browser Test Matcha");
    await page.getByLabel("Quantity").fill("5");
    await page.getByLabel("Price (cents)").fill("1299");

    // 2. Submit and wait deterministically for POST /inventory (no flaky sleep)
    const [createResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/inventory") && res.request().method() === "POST"
      ),
      page.getByRole("button", { name: "Add Product" }).click(),
    ]);
    expect(createResponse.status()).toBe(201);

    // 3. Verify the new SKU row renders with stock = 5
    const row = page.getByTestId(`row-${sku}`);
    await expect(row).toBeVisible();
    await expect(page.getByTestId(`qty-${sku}`)).toHaveText("5");

    // 4. Click "Order 1" on that row and wait for POST /orders -> 201
    const [orderResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/orders") && res.request().method() === "POST"
      ),
      row.getByRole("button", { name: "Order 1" }).click(),
    ]);
    expect(orderResponse.status()).toBe(201);

    // 5. Verify live UI stock dropped from 5 -> 4 and confirmation banner appears
    await expect(page.getByTestId(`qty-${sku}`)).toHaveText("4");
    await expect(page.getByRole("status")).toContainText(`Order confirmed for 1x ${sku}`);
  });

  test("shows an error banner when loading inventory with an invalid API key", async ({ page }) => {
    await page.goto("/dashboard");

    await page.getByLabel("Tenant API Key").fill("oh_wrong_key_999");

    const [invResponse] = await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes("/inventory") && res.request().method() === "GET"
      ),
      page.getByRole("button", { name: "Load Inventory" }).click(),
    ]);
    expect(invResponse.status()).toBe(401);

    await expect(page.getByRole("status")).toBeVisible();
  });
});