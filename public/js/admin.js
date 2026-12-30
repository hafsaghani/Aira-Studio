const TOKEN_KEY = "aira_admin_token";
let productsCache = [];

function getToken() {
  return sessionStorage.getItem(TOKEN_KEY) || "";
}

function setToken(token) {
  if (token) sessionStorage.setItem(TOKEN_KEY, token);
  else sessionStorage.removeItem(TOKEN_KEY);
}

async function adminFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = getToken();
  if (token) headers["x-admin-token"] = token;
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401 || res.status === 403) {
    setToken("");
    showLogin();
    throw new Error("Session expired. Please log in again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function showLogin() {
  document.getElementById("loginCard").style.display = "block";
  document.getElementById("dashboard").style.display = "none";
  document.getElementById("logoutBtn").style.display = "none";
}

async function showDashboard() {
  document.getElementById("loginCard").style.display = "none";
  document.getElementById("dashboard").style.display = "block";
  document.getElementById("logoutBtn").style.display = "inline-block";
  await Promise.all([loadProducts(), loadOrders(), loadMessages(), loadSettings(), loadAdminStats()]);
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Tabs
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.dataset.tab;
    ["products", "orders", "messages", "settings"].forEach((t) => {
      const el = document.getElementById(`tab-${t}`);
      if (!el) return;
      el.style.display = t === tab ? (t === "products" ? "grid" : "block") : "none";
    });
  });
});

// Login Form Handler & Toggle Password
document.addEventListener("DOMContentLoaded", () => {
  const toggleBtn = document.getElementById("togglePassword");
  const passInput = document.getElementById("loginPassword");
  if (toggleBtn && passInput) {
    toggleBtn.addEventListener("click", () => {
      const isPass = passInput.type === "password";
      passInput.type = isPass ? "text" : "password";
      toggleBtn.textContent = isPass ? "🙈" : "👁️";
    });
  }

  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("loginError");
      if (errEl) errEl.textContent = "";

      const emailEl = document.getElementById("loginEmail");
      const passEl = document.getElementById("loginPassword");
      const email = emailEl ? emailEl.value.trim() : "";
      const password = passEl ? passEl.value : "";

      try {
        const res = await fetch("/api/admin/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Login failed.");
        setToken(data.token);
        await showDashboard();
      } catch (err) {
        if (errEl) errEl.textContent = err.message;
      }
    });
  }
});
document.getElementById("logoutBtn").addEventListener("click", () => {
  setToken("");
  showLogin();
});

async function loadProducts() {
  productsCache = await adminFetch("/api/products");
  const tbody = document.getElementById("productsBody");
  if (!tbody) return;
  tbody.innerHTML = productsCache
    .map(
      (p) => `
      <tr>
        <td><img src="${escapeHtml(p.image)}" class="thumb" alt="" /></td>
        <td>
          <strong>${escapeHtml(p.name)}</strong>
          ${p.bestseller ? '<span class="pill">Bestseller</span>' : ''}
          ${p.is_couple ? '<span class="pill">Couple</span>' : ''}
        </td>
        <td>${escapeHtml(p.category)}</td>
        <td>Rs. ${Number(p.price).toLocaleString()}</td>
        <td>
          <div class="row-actions">
            <button class="btn small secondary" onclick="editProduct(${p.id})">Edit</button>
            <button class="btn small danger" onclick="deleteProduct(${p.id})">Delete</button>
          </div>
        </td>
      </tr>
    `
    )
    .join("");
}

window.editProduct = function(id) {
  const p = productsCache.find(x => x.id === id);
  if (!p) return;
  document.getElementById("editProductId").value = p.id;
  document.getElementById("formTitle").textContent = "Edit Product";
  document.getElementById("prodName").value = p.name || "";
  document.getElementById("prodCategory").value = p.category || "Phone Covers";
  document.getElementById("prodOptionsType").value = p.options_type || "mobile";
  document.getElementById("prodPrice").value = p.price || "";
  document.getElementById("prodImageUrl").value = p.image || "";
  document.getElementById("prodDesc").value = p.description || "";
  document.getElementById("prodCouple").checked = !!p.is_couple;
  document.getElementById("prodBestseller").checked = !!p.bestseller;
  document.getElementById("saveProductBtn").textContent = "Update Product";
  document.getElementById("cancelEditBtn").style.display = "inline-block";
  window.scrollTo({ top: 0, behavior: 'smooth' });
};

function resetProductForm() {
  document.getElementById("productForm").reset();
  document.getElementById("editProductId").value = "";
  document.getElementById("formTitle").textContent = "Add New Product";
  document.getElementById("saveProductBtn").textContent = "Save Product";
  document.getElementById("cancelEditBtn").style.display = "none";
}

const cancelEditBtn = document.getElementById("cancelEditBtn");
if (cancelEditBtn) {
  cancelEditBtn.addEventListener("click", resetProductForm);
}

const productForm = document.getElementById("productForm");
if (productForm) {
  productForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const msgEl = document.getElementById("productMsg");
    if (msgEl) {
      msgEl.style.color = "#b91c1c";
      msgEl.textContent = "";
    }

    try {
      let imageUrl = document.getElementById("prodImageUrl").value.trim();
      const fileInput = document.getElementById("prodImageFile");

      if (fileInput && fileInput.files && fileInput.files[0]) {
        const fd = new FormData();
        fd.append("photo", fileInput.files[0]);
        const upRes = await fetch("/api/upload", { method: "POST", body: fd });
        const upData = await upRes.json();
        if (!upRes.ok) throw new Error(upData.error || "Image upload failed.");
        imageUrl = upData.url;
      }

      const payload = {
        name: document.getElementById("prodName").value.trim(),
        category: document.getElementById("prodCategory").value,
        options_type: document.getElementById("prodOptionsType").value,
        price: Number(document.getElementById("prodPrice").value),
        description: document.getElementById("prodDesc").value.trim(),
        image: imageUrl || "/api/art/cover-floral",
        is_couple: document.getElementById("prodCouple").checked,
        bestseller: document.getElementById("prodBestseller").checked
      };

      const editId = document.getElementById("editProductId").value;
      if (editId) {
        await adminFetch(`/api/products/${editId}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        if (msgEl) {
          msgEl.style.color = "#15803d";
          msgEl.textContent = "Product updated!";
        }
      } else {
        await adminFetch("/api/products", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        if (msgEl) {
          msgEl.style.color = "#15803d";
          msgEl.textContent = "Product added!";
        }
      }

      resetProductForm();
      await loadProducts();
      await loadAdminStats();
    } catch (err) {
      if (msgEl) msgEl.textContent = err.message;
    }
  });
}

window.deleteProduct = async function (id) {
  if (!confirm("Kya aap waqai yeh product delete karna chahte hain?")) return;
  try {
    await adminFetch(`/api/products/${id}`, { method: "DELETE" });
    await loadProducts();
  } catch (err) {
    alert(err.message);
  }
};

// Orders
async function loadOrders() {
  const orders = await adminFetch("/api/orders");
  const tbody = document.getElementById("ordersBody");
  const stat = document.getElementById("statOrders");
  if (stat) stat.textContent = orders.length;
  const statuses = ["Pending", "Printing", "Shipped", "Delivered", "Cancelled"];

  tbody.innerHTML = orders
    .map((o) => {
      const itemsHtml = (o.items || [])
        .map(
          (i) => `
          <div style="margin-bottom:6px;">
            <strong>${escapeHtml(i.product_name)}</strong> x${i.quantity}
            ${i.variant ? `<br/><small>${escapeHtml(i.variant)}</small>` : ""}
            ${i.custom_name ? `<br/><small>Note: <em>${escapeHtml(i.custom_name)}</em></small>` : ""}
            ${i.custom_photo_url ? `<br/><a href="${escapeHtml(i.custom_photo_url)}" target="_blank">View Photo</a>` : ""}
          </div>
        `
        )
        .join("");

      const opts = statuses
        .map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`)
        .join("");

      return `
        <tr>
          <td><strong>${escapeHtml(o.order_code)}</strong><br/><small style="color:#666;">${escapeHtml(o.created_at || "")}</small></td>
          <td>
            <strong>${escapeHtml(o.customer_name)}</strong><br/>
            <small>${escapeHtml(o.phone)}</small><br/>
            <small>${escapeHtml(o.city)}</small><br/>
            <small style="color:#666;">${escapeHtml(o.address || "")}</small>
            ${o.customer_location ? `<br/><small style="color:#666;">Location: ${escapeHtml(o.customer_location)}</small>` : ""}
          </td>
          <td>${itemsHtml}</td>
          <td>
            <div><strong>${escapeHtml(o.payment_method || "-")}</strong></div>
            <small>TX: ${escapeHtml(o.transaction_id || "-")}</small>
          </td>
          <td>Rs. ${Number(o.total_amount).toLocaleString()}</td>
          <td><select onchange="updateOrderStatus(${o.id}, this.value)">${opts}</select></td>
        </tr>
      `;
    })
    .join("");
}

window.updateOrderStatus = async function (id, status) {
  try {
    await adminFetch(`/api/orders/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
  } catch (err) {
    alert(err.message);
  }
};

// Messages
async function loadMessages() {
  const msgs = await adminFetch("/api/messages");
  const tbody = document.getElementById("messagesBody");
  const stat = document.getElementById("statMessages");
  if (stat) stat.textContent = msgs.length;
  tbody.innerHTML = msgs
    .map(
      (m) => `
      <tr>
        <td>${escapeHtml(m.name)}</td>
        <td>${escapeHtml(m.phone)}</td>
        <td>${escapeHtml(m.message)}</td>
      </tr>
    `
    )
    .join("");
}


async function loadAdminStats() {
  try {
    const stats = await adminFetch('/api/admin/stats');
    const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    set('statVisits', Number(stats.visits || 0).toLocaleString());
    set('statOrders', Number(stats.totalOrders || 0).toLocaleString());
    set('statPending', Number(stats.pending || 0).toLocaleString());
    set('statCompleted', Number(stats.completed || 0).toLocaleString());
    set('statCancelled', Number(stats.cancelled || 0).toLocaleString());
    set('statRevenue', 'Rs. ' + Number(stats.revenue || 0).toLocaleString());
  } catch (e) { console.error(e); }
}

async function loadSettings() {
  try {
    const s = await adminFetch('/api/admin/settings');
    const setv = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setv('setStorePhone', s.store_phone);
    setv('setStoreLocation', s.store_location);
    setv('setEasypaisaName', s.easypaisa_name);
    setv('setEasypaisaAccount', s.easypaisa_account);
    setv('setJazzcashName', s.jazzcash_name);
    setv('setJazzcashAccount', s.jazzcash_account);
    setv('setPaymentNote', s.payment_note);
    setv('setInstagramAccount', s.instagram_account);
    setv('setTiktokAccount', s.tiktok_account);
    setv('setFacebookAccount', s.facebook_account);
  } catch (e) { console.error(e); }
}

const settingsForm = document.getElementById('settingsForm');
if (settingsForm) {
  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = document.getElementById('settingsMsg');
    msg.style.color = '#15803d';
    msg.textContent = 'Saving...';
    try {
      await adminFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          store_phone: document.getElementById('setStorePhone').value,
          store_location: document.getElementById('setStoreLocation').value,
          easypaisa_name: document.getElementById('setEasypaisaName').value,
          easypaisa_account: document.getElementById('setEasypaisaAccount').value,
          jazzcash_name: document.getElementById('setJazzcashName').value,
          jazzcash_account: document.getElementById('setJazzcashAccount').value,
          payment_note: document.getElementById('setPaymentNote').value,
          instagram_account: document.getElementById('setInstagramAccount').value,
          tiktok_account: document.getElementById('setTiktokAccount').value,
          facebook_account: document.getElementById('setFacebookAccount').value
        })
      });
      msg.textContent = 'Settings saved successfully.';
      loadAdminStats();
    } catch (err) {
      msg.style.color = '#b91c1c';
      msg.textContent = err.message;
    }
  });
}

// Init
(async () => {
  if (!getToken()) return showLogin();
  try {
    await adminFetch("/api/admin/me");
    await showDashboard();
  } catch {
    showLogin();
  }
})();