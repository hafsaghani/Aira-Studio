let allProducts = [];
let cart = JSON.parse(localStorage.getItem("aira_cart") || "[]");
let wishlist = JSON.parse(localStorage.getItem("aira_wishlist") || "[]");
let activeCategory = "All";

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateCounts() {
  const totalQty = cart.reduce((sum, i) => sum + i.quantity, 0);
  document.getElementById("cart-count").textContent = totalQty;
  document.getElementById("wishlist-count").textContent = wishlist.length;
}

function productVisual(src, alt) {
  if (src) return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><div class="img-placeholder" style="display:none;">No Photo</div>`;
  return `<div class="img-placeholder">No Photo</div>`;
}

function renderCartDrawer() {
  const box = document.getElementById("cart-items");
  const subEl = document.getElementById("cart-subtotal");
  if (!cart.length) {
    box.innerHTML = `<p style="color:var(--muted); text-align:center; padding:2rem 0;">Your cart is empty.</p>`;
    subEl.textContent = "Rs. 0";
    return;
  }
  let total = 0;
  box.innerHTML = cart
    .map((item, idx) => {
      total += item.price * item.quantity;
      return `
        <div class="cart-item">
          ${productVisual(item.custom_photo_url || item.image, item.name)}
          <div style="flex:1;">
            <strong style="font-size:0.9rem;">${escapeHtml(item.name)}</strong><br/>
            <small style="color:var(--muted);">${escapeHtml(item.variant || "")} ${item.custom_name ? "• " + escapeHtml(item.custom_name) : ""}</small><br/>
            <small>Qty: ${item.quantity} × Rs. ${item.price.toLocaleString()}</small>
          </div>
          <button class="icon-action" onclick="removeFromCart(${idx})">×</button>
        </div>`;
    })
    .join("");
  subEl.textContent = `Rs. ${total.toLocaleString()}`;
}

window.removeFromCart = (idx) => {
  cart.splice(idx, 1);
  localStorage.setItem("aira_cart", JSON.stringify(cart));
  updateCounts();
  renderCartDrawer();
};

function renderWishlistDrawer() {
  const box = document.getElementById("wishlist-items");
  if (!wishlist.length) {
    box.innerHTML = `<p style="color:var(--muted); text-align:center; padding:2rem 0;">No items in wishlist yet.</p>`;
    return;
  }
  box.innerHTML = wishlist
    .map(
      (item) => `
      <div class="cart-item">
        <img src="${escapeHtml(item.image)}" alt="">
        <div style="flex:1;">
          <strong>${escapeHtml(item.name)}</strong><br/>
          <small>Rs. ${item.price.toLocaleString()}</small>
        </div>
        <a href="/product.html?slug=${encodeURIComponent(item.slug)}" class="btn btn-primary" style="padding:0.4rem 0.75rem; font-size:0.8rem;">View</a>
      </div>`
    )
    .join("");
}

function createProductCard(p) {
  const isWished = wishlist.some((w) => w.id === p.id);
  const colors = {"Phone Covers":"#C08081","Hoodies":"#8E5D5D","T-Shirts":"#D9A0A8","Mugs":"#C9A24B","Tote Bags":"#BFA88A","Water Bottles":"#9DB4B0","Gift Hampers":"#A9762F","Gift Items":"#A9762F"};
  const dot = colors[p.category] || "#C9A24B";
  return `
    <div class="product-card">
      <div class="product-img-wrap">
        <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" onclick="location.href='/product.html?slug=${encodeURIComponent(p.slug)}'" />
        <button class="wish-btn" onclick="toggleWish(${p.id})" aria-label="Wishlist">${isWished ? "♥" : "♡"}</button>
      </div>
      <div class="product-body">
        <span class="product-cat"><span class="cat-dot" style="background:${dot}"></span>${escapeHtml(p.category)}</span>
        <a href="/product.html?slug=${encodeURIComponent(p.slug)}" class="product-title">${escapeHtml(p.name)}</a>
        <div class="product-price">Rs. ${p.price.toLocaleString()}</div>
        <div class="product-actions">
          <button class="btn btn-primary" onclick="quickAdd(${p.id})">Add to Cart</button>
          <a href="/product.html?slug=${encodeURIComponent(p.slug)}" class="btn btn-outline">Customize</a>
        </div>
      </div>
    </div>`;
}

window.quickAdd = (id) => {
  const p = allProducts.find((x) => x.id === id);
  if (!p) return;
  cart.push({
    product_id: p.id,
    name: p.name,
    price: p.price,
    image: p.image,
    quantity: 1,
    variant: "Standard",
    custom_name: "",
    custom_photo_url: ""
  });
  localStorage.setItem("aira_cart", JSON.stringify(cart));
  updateCounts();
  renderCartDrawer();
  document.getElementById("cart-drawer").classList.add("open");
};

window.toggleWish = (id) => {
  const p = allProducts.find((x) => x.id === id);
  if (!p) return;
  const idx = wishlist.findIndex((w) => w.id === id);
  if (idx >= 0) wishlist.splice(idx, 1);
  else wishlist.push(p);
  localStorage.setItem("aira_wishlist", JSON.stringify(wishlist));
  updateCounts();
  applyFilters();
  renderWishlistDrawer();
};

function applyFilters() {
  const q = document.getElementById("shop-search").value.toLowerCase().trim();
  const sort = document.getElementById("shop-sort").value;
  const coupleOnly = document.getElementById("shop-couple").checked;

  let list = allProducts.filter((p) => {
    const matchCat = activeCategory === "All" || p.category === activeCategory;
    const matchQ = !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q) || (p.description || "").toLowerCase().includes(q);
    const matchCouple = !coupleOnly || p.is_couple === 1;
    return matchCat && matchQ && matchCouple;
  });

  if (sort === "price-low") list.sort((a, b) => a.price - b.price);
  if (sort === "price-high") list.sort((a, b) => b.price - a.price);
  if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));

  document.getElementById("shop-count").textContent = `${list.length} product${list.length === 1 ? "" : "s"} found`;
  document.getElementById("shop-grid").innerHTML = list.length
    ? list.map(createProductCard).join("")
    : `<p style="color:var(--muted); grid-column:1/-1; text-align:center; padding:2rem 0;">No products match your filters.</p>`;
}

async function init() {
  const [prodRes, cfgRes] = await Promise.all([fetch("/api/products"), fetch("/api/config")]);
  allProducts = await prodRes.json();
  const cfg = await cfgRes.json();
  const wa = document.getElementById("footer-wa");
  if (wa) wa.href = `https://wa.me/${cfg.whatsappNumber}`;
  const ph = document.getElementById("footer-phone");
  if (ph && cfg.storePhone) ph.textContent = "Phone: " + cfg.storePhone;
  const loc = document.getElementById("footer-location");
  if (loc && cfg.storeLocation) loc.textContent = cfg.storeLocation;

  const ig = document.getElementById("footer-ig"); if(ig && cfg.instagramAccount) { ig.href = cfg.instagramAccount; ig.style.display = 'inline'; }
  const tk = document.getElementById("footer-tk"); if(tk && cfg.tiktokAccount) { tk.href = cfg.tiktokAccount; tk.style.display = 'inline'; }
  const fb = document.getElementById("footer-fb"); if(fb && cfg.facebookAccount) { fb.href = cfg.facebookAccount; fb.style.display = 'inline'; }

  // Apply category from URL
  const params = new URLSearchParams(window.location.search);
  const catParam = params.get("category");
  if (catParam) {
    activeCategory = catParam;
    document.querySelectorAll(".chip[data-cat]").forEach((c) => {
      c.classList.toggle("active", c.dataset.cat === activeCategory);
    });
  }

  applyFilters();
}

document.querySelectorAll(".chip[data-cat]").forEach((chip) => {
  chip.addEventListener("click", () => {
    activeCategory = chip.dataset.cat;
    document.querySelectorAll(".chip[data-cat]").forEach((c) => c.classList.toggle("active", c === chip));
    applyFilters();
  });
});

document.getElementById("shop-search").addEventListener("input", applyFilters);
document.getElementById("shop-sort").addEventListener("change", applyFilters);
document.getElementById("shop-couple").addEventListener("change", applyFilters);

// Mobile nav
document.getElementById("mobile-toggle").addEventListener("click", () => {
  document.getElementById("nav-menu").classList.toggle("open");
});

// Drawers
document.getElementById("cart-open").addEventListener("click", () => { renderCartDrawer(); document.getElementById("cart-drawer").classList.add("open"); });
document.getElementById("cart-close").addEventListener("click", () => document.getElementById("cart-drawer").classList.remove("open"));
document.getElementById("wishlist-open").addEventListener("click", () => { renderWishlistDrawer(); document.getElementById("wishlist-drawer").classList.add("open"); });
document.getElementById("wishlist-close").addEventListener("click", () => document.getElementById("wishlist-drawer").classList.remove("open"));
document.querySelectorAll(".drawer-backdrop").forEach((bd) => {
  bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.remove("open"); });
});

updateCounts();
init();
