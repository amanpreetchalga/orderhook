const apiKeyInput = document.getElementById("api-key");
const loadBtn = document.getElementById("load-btn");
const addForm = document.getElementById("add-item-form");
const inventoryBody = document.getElementById("inventory-body");
const statusBanner = document.getElementById("status-banner");

function showStatus(message, isError = false) {
  statusBanner.textContent = message;
  statusBanner.className = isError ? "err" : "ok";
}

function getHeaders(extra = {}) {
  return {
    "Content-Type": "application/json",
    "X-API-Key": apiKeyInput.value.trim(),
    ...extra,
  };
}

async function loadInventory() {
  const res = await fetch("/inventory", { headers: getHeaders() });
  const data = await res.json();

  if (!res.ok) {
    showStatus(data.error || "Failed to load inventory", true);
    inventoryBody.innerHTML = "";
    return;
  }

  inventoryBody.innerHTML = "";
  for (const item of data.items) {
    const tr = document.createElement("tr");
    tr.setAttribute("data-testid", `row-${item.sku}`);
    tr.innerHTML = `
      <td>${item.sku}</td>
      <td>${item.name}</td>
      <td data-testid="qty-${item.sku}">${item.quantity}</td>
      <td>€${(item.unit_price_cents / 100).toFixed(2)}</td>
      <td><button type="button" data-order-sku="${item.sku}">Order 1</button></td>
    `;
    inventoryBody.appendChild(tr);
  }
  showStatus(`Loaded ${data.items.length} inventory item(s).`);
}

addForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    sku: document.getElementById("sku").value.trim(),
    name: document.getElementById("name").value.trim(),
    quantity: Number(document.getElementById("quantity").value),
    unit_price_cents: Number(document.getElementById("price").value),
  };

  const res = await fetch("/inventory", {
    method: "POST",
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });
  const data = await res.json();

  if (!res.ok) {
    showStatus(data.error || "Failed to add product", true);
    return;
  }

  addForm.reset();
  await loadInventory();
  showStatus(`Created ${payload.sku} successfully.`);
});

inventoryBody.addEventListener("click", async (e) => {
  const btn = e.target.closest("button[data-order-sku]");
  if (!btn) return;

  const sku = btn.getAttribute("data-order-sku");
  const idemKey = `ui-order-${sku}-${Date.now()}`;

  const res = await fetch("/orders", {
    method: "POST",
    headers: getHeaders({ "Idempotency-Key": idemKey }),
    body: JSON.stringify({ items: [{ sku, quantity: 1 }] }),
  });
  const data = await res.json();

  if (!res.ok) {
    showStatus(data.error || "Order failed", true);
    return;
  }

  await loadInventory();
  showStatus(`Order confirmed for 1x ${sku} (Order ID: ${data.order.id.slice(0, 8)}...).`);
});

loadBtn.addEventListener("click", loadInventory);