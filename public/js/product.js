const params = new URLSearchParams(window.location.search);
const slug = params.get("slug") || "blush-floral-photo-cover";

let currentProduct = null;
let uploadedPhotoUrl = "";
let whatsappNumber = "923001234567";

const VARIANT_OPTIONS = {
  mobile: [
    "iPhone 15 Pro Max", "iPhone 15 / 15 Pro", "iPhone 14 Pro Max", "iPhone 14 / 13",
    "iPhone 12 / 11", "Samsung Galaxy S24 Ultra", "Samsung A54 / A34",
    "Infinix Note 30 / Hot 40", "Tecno Spark 20 / Camon 20", "Vivo / Oppo (Mention in WhatsApp)"
  ],
  size: ["Small (S)", "Medium (M)", "Large (L)", "Extra Large (XL)"],
  mug: ["Standard 11oz Mug", "Magic Mug", "Travel Mug"],
  tote: ["Standard Tote (14x16 inch)", "Large Tote"],
  bottle: ["500ml", "750ml", "1 Liter"],
  gift: ["Small Hamper", "Medium Hamper", "Large Hamper"]
};

function getOptionsForProduct(p) {
  const cat = (p.category || "").toLowerCase();
  if (cat.includes("hoodie") || cat.includes("t-shirt") || cat.includes("shirt")) return { label: "3. Select Size", opts: VARIANT_OPTIONS.size };
  if (cat.includes("mug")) return { label: "3. Select Mug Type", opts: VARIANT_OPTIONS.mug };
  if (cat.includes("tote")) return { label: "3. Select Tote Option", opts: VARIANT_OPTIONS.tote };
  if (cat.includes("bottle")) return { label: "3. Select Bottle Size", opts: VARIANT_OPTIONS.bottle };
  if (cat.includes("gift")) return { label: "3. Select Hamper Size", opts: VARIANT_OPTIONS.gift };
  return { label: "3. Select Mobile Model / Option", opts: VARIANT_OPTIONS.mobile };
}

function updateCartBadge() {
  const cart = JSON.parse(localStorage.getItem("aira_cart") || "[]");
  const el = document.getElementById("prod-cart-count");
  if (el) el.textContent = cart.reduce((s, i) => s + i.quantity, 0);
}

function updateLiveAndWhatsApp() {
  if (!currentProduct) return;

  const customName = document.getElementById("p-custom-name").value.trim();
  const variant = document.getElementById("p-variant").value;
  const qty = Math.max(1, parseInt(document.getElementById("p-qty").value, 10) || 1);
  const giftChecked = document.getElementById("p-gift-check").checked;
  const giftMsg = document.getElementById("p-gift-msg").value.trim();
  const note = (document.getElementById("p-custom-note")?.value || "").trim();
  const total = currentProduct.price * qty + (giftChecked ? 250 : 0);

  const badge = document.getElementById("p-live-badge");
  if (uploadedPhotoUrl || customName) {
    badge.style.display = "block";
    document.getElementById("p-preview-photo").src = uploadedPhotoUrl || currentProduct.image;
    document.getElementById("p-preview-name").textContent = customName || "Your Custom Print";
  } else {
    badge.style.display = "none";
  }

  const lines = [
    `Assalam-o-Alaikum AIRA STUDIO! I want to order:`,
    `*Product:* ${currentProduct.name}`,
    `*Category:* ${currentProduct.category}`,
    `*Option:* ${variant}`,
    `*Quantity:* ${qty}`,
    customName ? `*Custom Name/Text:* ${customName}` : null,
    note ? `*Custom Instructions:* ${note}` : null,
    uploadedPhotoUrl ? `*Uploaded Photo:* ${window.location.origin}${uploadedPhotoUrl}` : `*Photo:* I will share my photo in chat`,
    giftChecked ? `*Gift Packing:* Yes (+Rs. 250)${giftMsg ? ` | Card: "${giftMsg}"` : ""}` : null,
    `*Payment:* EasyPaisa / JazzCash`,
    `*Total:* Rs. ${total.toLocaleString()}`
  ].filter(Boolean);

  document.getElementById("whatsapp-order-btn").href =
    `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join("\n"))}`;
}

async function loadProduct() {
  const [prodRes, cfgRes] = await Promise.all([
    fetch(`/api/products/${encodeURIComponent(slug)}`),
    fetch("/api/config")
  ]);

  if (!prodRes.ok) {
    document.getElementById("product-container").innerHTML = "<h2>Product not found.</h2>";
    return;
  }

  currentProduct = await prodRes.json();
  const cfg = await cfgRes.json();
  whatsappNumber = cfg.whatsappNumber;

  document.title = `${currentProduct.name} | AIRA STUDIO`;
  document.getElementById("p-category").textContent = currentProduct.category;
  document.getElementById("p-name").textContent = currentProduct.name;
  document.getElementById("p-price").textContent = `Rs. ${Number(currentProduct.price).toLocaleString()}`;
  document.getElementById("p-desc").textContent = currentProduct.description;
  document.getElementById("p-image").src = currentProduct.image;

  const { label, opts } = getOptionsForProduct(currentProduct);
  document.getElementById("p-variant").innerHTML = opts.map((o) => `<option value="${o}">${o}</option>`).join("");
  document.getElementById("p-variant-label").textContent = label;

  updateLiveAndWhatsApp();
}

document.getElementById("p-photo").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const statusEl = document.getElementById("upload-status");
  statusEl.textContent = "Uploading photo...";

  const formData = new FormData();
  formData.append("photo", file);

  try {
    const res = await fetch("/api/upload", { method: "POST", body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    uploadedPhotoUrl = data.url;
    statusEl.textContent = "Photo uploaded and attached to your order.";
    updateLiveAndWhatsApp();
  } catch (err) {
    statusEl.textContent = `Error: ${err.message}`;
  }
});

document.getElementById("p-gift-check").addEventListener("change", (e) => {
  document.getElementById("p-gift-msg-wrap").style.display = e.target.checked ? "block" : "none";
  updateLiveAndWhatsApp();
});

["p-custom-name", "p-variant", "p-qty", "p-gift-msg", "p-custom-note"].forEach((id) => {
  const el = document.getElementById(id);
  if (el) el.addEventListener("input", updateLiveAndWhatsApp);
});

document.getElementById("add-to-cart-btn").addEventListener("click", () => {
  if (!currentProduct) return;
  const cart = JSON.parse(localStorage.getItem("aira_cart") || "[]");
  const note = (document.getElementById("p-custom-note")?.value || "").trim();
  const customName = document.getElementById("p-custom-name").value.trim();
  const combinedName = [customName, note].filter(Boolean).join(" | ").slice(0, 120);
  cart.push({
    product_id: currentProduct.id,
    name: currentProduct.name,
    price: currentProduct.price,
    image: currentProduct.image,
    quantity: Math.max(1, parseInt(document.getElementById("p-qty").value, 10) || 1),
    variant: document.getElementById("p-variant").value,
    custom_name: combinedName,
    custom_photo_url: uploadedPhotoUrl
  });
  localStorage.setItem("aira_cart", JSON.stringify(cart));

  if (document.getElementById("p-gift-check").checked) {
    localStorage.setItem("aira_gift_pending", JSON.stringify({
      gift: true,
      msg: document.getElementById("p-gift-msg").value.trim()
    }));
  }

  updateCartBadge();
  window.location.href = "/checkout.html";
});

updateCartBadge();
loadProduct();
