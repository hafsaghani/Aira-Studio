let allProducts = [];
let cart = JSON.parse(localStorage.getItem("aira_cart") || "[]");
let wishlist = JSON.parse(localStorage.getItem("aira_wishlist") || "[]");

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateCounts() {
  const totalQty = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartEl = document.getElementById("cart-count");
  const wishEl = document.getElementById("wishlist-count");
  if (cartEl) cartEl.textContent = totalQty;
  if (wishEl) wishEl.textContent = wishlist.length;
}

function renderCartDrawer() {
  const box = document.getElementById("cart-items");
  const subEl = document.getElementById("cart-subtotal");
  if (!box || !subEl) return;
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
          ${productVisual(item.custom_photo_url || item.image, item.name, "")}
          <div style="flex:1;">
            <strong style="font-size:0.9rem;">${escapeHtml(item.name)}</strong><br/>
            <small style="color:var(--muted);">${escapeHtml(item.variant || "")} ${item.custom_name ? "• " + escapeHtml(item.custom_name) : ""}</small><br/>
            <small>Qty: ${item.quantity} × Rs. ${item.price.toLocaleString()}</small>
          </div>
          <button class="icon-action" onclick="removeFromCart(${idx})" aria-label="Remove">×</button>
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
  if (!box) return;
  if (!wishlist.length) {
    box.innerHTML = `<p style="color:var(--muted); text-align:center; padding:2rem 0;">No items in wishlist yet.</p>`;
    return;
  }
  box.innerHTML = wishlist
    .map(
      (item) => `
      <div class="cart-item">
        ${productVisual(item.image, item.name, "")}
        <div style="flex:1;">
          <strong>${escapeHtml(item.name)}</strong><br/>
          <small>Rs. ${item.price.toLocaleString()}</small>
        </div>
        <a href="/product.html?slug=${encodeURIComponent(item.slug)}" class="btn btn-primary" style="padding:0.4rem 0.75rem; font-size:0.8rem;">View</a>
      </div>`
    )
    .join("");
}

function productVisual(src, alt, onclick) {
  if (src) return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" ${onclick ? `onclick="${onclick}"` : ""} onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" /><div class="img-placeholder" style="display:none;">No Photo</div>`;
  return `<div class="img-placeholder">No Photo</div>`;
}

function createProductCard(p) {
  const isWished = wishlist.some((w) => w.id === p.id);
  const CATEGORY_COLORS = {"Phone Covers":"#C08081","Hoodies":"#8E5D5D","T-Shirts":"#D9A0A8","Mugs":"#C9A24B","Tote Bags":"#BFA88A","Water Bottles":"#9DB4B0","Gift Hampers":"#A9762F","Gift Items":"#A9762F"};
  const dot = CATEGORY_COLORS[p.category] || "#C9A24B";
  return `
    <div class="product-card">
      <div class="product-img-wrap" ${p.image ? `onclick="location.href='/product.html?slug=${encodeURIComponent(p.slug)}'"` : ""}>
        ${productVisual(p.image, p.name, "")}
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
  const drawer = document.getElementById("cart-drawer");
  if (drawer) drawer.classList.add("open");
};

window.toggleWish = (id) => {
  const p = allProducts.find((x) => x.id === id);
  if (!p) return;
  const idx = wishlist.findIndex((w) => w.id === id);
  if (idx >= 0) wishlist.splice(idx, 1);
  else wishlist.push(p);
  localStorage.setItem("aira_wishlist", JSON.stringify(wishlist));
  updateCounts();
  renderProducts(allProducts);
  renderWishlistDrawer();
};

function renderProducts(list) {
  const grid = document.getElementById("bestsellers-grid");
  if (!grid) return;
  grid.innerHTML = list.length
    ? list.map(createProductCard).join("")
    : `<p style="text-align:center; grid-column:1/-1; color:var(--muted);">No matching products found.</p>`;
}

async function loadStats() {
  try {
    // track visit once per session
    if (!sessionStorage.getItem("aira_visit_tracked")) {
      await fetch("/api/track-visit", { method: "POST" });
      sessionStorage.setItem("aira_visit_tracked", "1");
    }
    const res = await fetch("/api/stats/public");
    const stats = await res.json();
    const v = document.getElementById("stat-visits");
    const p = document.getElementById("stat-products");
    const o = document.getElementById("stat-orders");
    if (v) v.textContent = Number(stats.visits || 0).toLocaleString();
    if (p) p.textContent = Number(stats.products || 0).toLocaleString();
    if (o) o.textContent = Number(stats.orders || 0).toLocaleString();
  } catch (e) {
    // ignore
  }
}

async function initStore() {
  const [prodRes, revRes, cfgRes] = await Promise.all([
    fetch("/api/products"),
    fetch("/api/reviews"),
    fetch("/api/config")
  ]);

  allProducts = await prodRes.json();
  const reviews = await revRes.json();
  const cfg = await cfgRes.json();

  const wa = document.getElementById("footer-wa");
  if (wa && cfg.whatsappNumber) wa.href = `https://wa.me/${cfg.whatsappNumber}`;
  const ph = document.getElementById("footer-phone");
  if (ph && cfg.storePhone) ph.textContent = "Phone: " + cfg.storePhone;
  const loc = document.getElementById("footer-location");
  if (loc && cfg.storeLocation) loc.textContent = cfg.storeLocation;

  const ig = document.getElementById("footer-ig"); if(ig && cfg.instagramAccount) { ig.href = cfg.instagramAccount; ig.style.display = 'inline'; }
  const tk = document.getElementById("footer-tk"); if(tk && cfg.tiktokAccount) { tk.href = cfg.tiktokAccount; tk.style.display = 'inline'; }
  const fb = document.getElementById("footer-fb"); if(fb && cfg.facebookAccount) { fb.href = cfg.facebookAccount; fb.style.display = 'inline'; }

  const bestsellers = allProducts.filter((p) => p.bestseller === 1);
  renderProducts(bestsellers.length ? bestsellers : allProducts);

  const coupleGrid = document.getElementById("couple-grid");
  if (coupleGrid) {
    const coupleItems = allProducts.filter((p) => p.is_couple === 1);
    coupleGrid.innerHTML = coupleItems.map(createProductCard).join("") || `<p style="color:var(--muted); grid-column:1/-1; text-align:center;">No couple items yet.</p>`;
  }

  const reviewsGrid = document.getElementById("reviews-grid");
  if (reviewsGrid) {
    reviewsGrid.innerHTML = reviews.length
      ? reviews
      .map(
        (r) => `
      <div class="review-card">
        <div class="review-top">
          <div class="review-avatar" style="background:${escapeHtml(r.avatar_bg || "#F8E1E7")};">${escapeHtml((r.customer_name || "C")[0])}</div>
          <div>
            <strong>${escapeHtml(r.customer_name)}</strong>
            <div style="font-size:0.8rem; color:var(--muted);">${escapeHtml(r.city || "Pakistan")} • ${escapeHtml(r.product_tag || "Product")}</div>
            <div class="stars">${"★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}${"☆".repeat(Math.max(0, 5 - Math.max(1, Math.min(5, Number(r.rating) || 5))))}</div>
          </div>
        </div>
        <p style="font-size:0.95rem;">"${escapeHtml(r.comment)}"</p>
      </div>`
      )
      .join("")
      : `<p style="color:var(--muted); text-align:center; grid-column:1/-1;">No reviews yet. Be the first to share your feedback.</p>`;
  }

  loadStats();
}

// Category filters & search (for elements that still use data-filter on home)
document.querySelectorAll("[data-filter]").forEach((el) => {
  el.addEventListener("click", () => {
    const cat = el.getAttribute("data-filter");
    const heading = document.getElementById("catalog-heading");
    if (heading) heading.textContent = cat;
    renderProducts(allProducts.filter((p) => p.category === cat));
    const best = document.getElementById("bestsellers");
    if (best) best.scrollIntoView({ behavior: "smooth" });
  });
});

const showAllBtn = document.getElementById("show-all-btn");
if (showAllBtn) {
  showAllBtn.addEventListener("click", () => {
    const heading = document.getElementById("catalog-heading");
    if (heading) heading.textContent = "All Custom Products";
    renderProducts(allProducts);
  });
}

const searchToggle = document.getElementById("search-toggle");
if (searchToggle) {
  searchToggle.addEventListener("click", () => {
    const wrap = document.getElementById("search-wrap");
    if (wrap) wrap.classList.toggle("open");
    const input = document.getElementById("search-input");
    if (input) input.focus();
  });
}

const searchInput = document.getElementById("search-input");
if (searchInput) {
  searchInput.addEventListener("input", (e) => {
    const q = e.target.value.toLowerCase().trim();
    const filtered = allProducts.filter(
      (p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q)
    );
    const heading = document.getElementById("catalog-heading");
    if (heading) heading.textContent = q ? `Search: "${q}"` : "Our Bestsellers";
    renderProducts(filtered);
    if (q) {
      const best = document.getElementById("bestsellers");
      if (best) best.scrollIntoView({ behavior: "smooth" });
    }
  });
}

// Live Studio Preview
const studioPhoto = document.getElementById("studio-photo-input");
if (studioPhoto) {
  studioPhoto.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = document.getElementById("preview-photo-img");
      const empty = document.getElementById("preview-empty");
      if (img) { img.src = ev.target.result; img.style.display = "block"; }
      if (empty) empty.style.display = "none";
    };
    reader.readAsDataURL(file);
  });
}

const studioName = document.getElementById("studio-name-input");
if (studioName) {
  studioName.addEventListener("input", (e) => {
    const val = e.target.value.trim() || "Your Name";
    const n = document.getElementById("preview-name");
    if (n) n.textContent = val;
  });
}

// Drawers & Mobile Nav
const mobileToggle = document.getElementById("mobile-toggle");
if (mobileToggle) mobileToggle.addEventListener("click", () => document.getElementById("nav-menu").classList.toggle("open"));
const cartOpen = document.getElementById("cart-open");
if (cartOpen) cartOpen.addEventListener("click", () => { renderCartDrawer(); document.getElementById("cart-drawer").classList.add("open"); });
const cartClose = document.getElementById("cart-close");
if (cartClose) cartClose.addEventListener("click", () => document.getElementById("cart-drawer").classList.remove("open"));
const wishOpen = document.getElementById("wishlist-open");
if (wishOpen) wishOpen.addEventListener("click", () => { renderWishlistDrawer(); document.getElementById("wishlist-drawer").classList.add("open"); });
const wishClose = document.getElementById("wishlist-close");
if (wishClose) wishClose.addEventListener("click", () => document.getElementById("wishlist-drawer").classList.remove("open"));
document.querySelectorAll(".drawer-backdrop").forEach((bd) => {
  bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.remove("open"); });
});

// Contact form
const contactForm = document.getElementById("contact-form");
if (contactForm) {
  contactForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById("contact-status");
    const res = await fetch("/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: document.getElementById("c-name").value,
        phone: document.getElementById("c-phone").value,
        message: document.getElementById("c-msg").value
      })
    });
    if (res.ok) {
      if (statusEl) statusEl.textContent = "Thank you! Your message has been received. We'll reach out shortly.";
      e.target.reset();
    }
  });
}

// Review form
const reviewForm = document.getElementById("review-form");
if (reviewForm) {
  reviewForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById("review-status");
    statusEl.textContent = "Submitting...";
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_name: document.getElementById("r-name").value,
          city: document.getElementById("r-city").value,
          rating: Number(document.getElementById("r-rating").value),
          product_tag: document.getElementById("r-product").value,
          comment: document.getElementById("r-comment").value
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to submit review.");
      statusEl.textContent = "Thank you! Your review has been submitted.";
      reviewForm.reset();
      // reload reviews
      const revRes = await fetch("/api/reviews");
      const reviews = await revRes.json();
      const reviewsGrid = document.getElementById("reviews-grid");
      if (reviewsGrid) {
        reviewsGrid.innerHTML = reviews.map((r) => `
          <div class="review-card">
            <div class="review-top">
              <div class="review-avatar" style="background:${escapeHtml(r.avatar_bg || "#F8E1E7")};">${escapeHtml((r.customer_name || "C")[0])}</div>
              <div>
                <strong>${escapeHtml(r.customer_name)}</strong>
                <div style="font-size:0.8rem; color:var(--muted);">${escapeHtml(r.city || "Pakistan")} • ${escapeHtml(r.product_tag || "Product")}</div>
                <div class="stars">${"★".repeat(Math.max(1, Math.min(5, Number(r.rating) || 5)))}${"☆".repeat(Math.max(0, 5 - Math.max(1, Math.min(5, Number(r.rating) || 5))))}</div>
              </div>
            </div>
            <p style="font-size:0.95rem;">"${escapeHtml(r.comment)}"</p>
          </div>`).join("") || `<p style="color:var(--muted); text-align:center; grid-column:1/-1;">No reviews yet.</p>`;
      }
    } catch (err) {
      statusEl.style.color = "#b91c1c";
      statusEl.textContent = err.message;
    }
  });
}

updateCounts();
initStore();
