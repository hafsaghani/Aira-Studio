require("dotenv").config();
const express = require("express");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const multer = require("multer");
const db = require("./db");

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PROD = process.env.NODE_ENV === "production";

// ============================================================================
// Admin Auth & Security Config
// ============================================================================
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || "admin@airastudio.com").trim().toLowerCase();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const ADMIN_SECRET = process.env.ADMIN_SECRET || process.env.JWT_SECRET || crypto.randomBytes(32).toString("hex");
const TOKEN_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const ADMIN_COOKIE_NAME = "aira_admin_session";

const loginAttempts = new Map(); // ip -> { count, resetAt }

function getClientIp(req) {
  return (req.headers["x-forwarded-for"] || req.ip || "unknown").toString().split(",")[0].trim();
}

function checkLoginRateLimit(req, res, next) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = loginAttempts.get(ip);

  if (entry && now < entry.resetAt && entry.count >= 8) {
    const retryAfterSec = Math.ceil((entry.resetAt - now) / 1000);
    res.setHeader("Retry-After", String(retryAfterSec));
    return res.status(429).json({ error: `Too many login attempts. Try again in ${retryAfterSec}s.` });
  }
  next();
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function signAdminToken(email) {
  const payload = Buffer.from(
    JSON.stringify({
      email,
      role: "admin",
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS
    })
  ).toString("base64url");

  const sig = crypto.createHmac("sha256", ADMIN_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;

  const expectedSig = crypto.createHmac("sha256", ADMIN_SECRET).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded || decoded.role !== "admin" || decoded.email !== ADMIN_EMAIL) return null;
    if (typeof decoded.exp !== "number" || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  return header.split(";").reduce((acc, part) => {
    const idx = part.indexOf("=");
    if (idx > -1) {
      acc[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
    return acc;
  }, {});
}

function requireAdmin(req, res, next) {
  if (!ADMIN_PASSWORD) {
    return res.status(500).json({ error: "ADMIN_PASSWORD is not configured in .env." });
  }
  const cookies = parseCookies(req);
  const authHeader = req.headers.authorization || "";
  const bearerToken = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  const token = (req.headers["x-admin-token"] || bearerToken || cookies[ADMIN_COOKIE_NAME] || "")
    .toString()
    .trim();

  const decoded = verifyAdminToken(token);
  if (!decoded) {
    return res.status(401).json({ error: "Unauthorized: Please log in as admin." });
  }
  req.admin = decoded;
  next();
}

function toSlug(text) {
  return String(text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// ============================================================================
// Directories & Middleware
// ============================================================================
const uploadsDir = path.join(process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });

app.disable("x-powered-by");
// Simple Built-in Firewall & Rate Limiter Middleware
const requestCounts = new Map();


app.use((req, res, next) => {
  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
  const now = Date.now();

  // General rate limit: max 120 requests per minute per IP
  let userReq = requestCounts.get(ip);
  if (!userReq || now - userReq.startTime > 60000) {
    userReq = { count: 1, startTime: now };
    requestCounts.set(ip, userReq);
  } else {
    userReq.count++;
    if (userReq.count > 120) {
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }
  }

  // Security Headers Firewall
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  next();
});

// Specific Login Rate Limiter (Max 5 attempts per 15 minutes per IP)
const loginLimiter = (req, res, next) => {
  const ip = req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const entry = loginAttempts.get(ip);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
  } else {
    entry.count += 1;
    if (entry.count > 5) {
      return res.status(429).json({ error: "Too many login attempts. Please try again after 15 minutes." });
    }
  }
  next();
};


app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));
app.use("/uploads", express.static(uploadsDir));

// Logo fallback if /images/aira-logo.png is not yet present
app.get("/images/aira-logo.png", (req, res, next) => {
  const realLogo = path.join(__dirname, "public", "images", "aira-logo.png");
  if (fs.existsSync(realLogo)) return next();

  res.type("image/svg+xml").send(`
    <svg xmlns="http://www.w3.org/2000/svg" width="240" height="64" viewBox="0 0 240 64">
      <rect width="240" height="64" rx="12" fill="#FDFBF7"/>
      <text x="50%" y="38" dominant-baseline="middle" text-anchor="middle"
            font-family="Georgia, serif" font-size="24" letter-spacing="4" fill="#5B3A42">
        AIRA STUDIO
      </text>
      <line x1="55" y1="52" x2="185" y2="52" stroke="#C59D5F" stroke-width="1.5"/>
    </svg>
  `);
});

// Multer setup for safe image uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".png";
    cb(null, `aira-${Date.now()}-${Math.round(Math.random() * 1e6)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 }, // 8MB max
  fileFilter: (req, file, cb) => {
    const allowed = [".png", ".jpg", ".jpeg", ".webp"];
    const ext = path.extname(file.originalname).toLowerCase();
    if (allowed.includes(ext)) return cb(null, true);
    cb(new Error("Only PNG, JPG, JPEG, and WEBP images are allowed."));
  }
});

// ============================================================================
// Admin Auth Endpoints
// ============================================================================
app.post("/api/admin/login", loginLimiter, (req, res) => {
  const ip = getClientIp(req);
  const email = (req.body?.email || "").trim().toLowerCase();
  const password = (req.body?.password || "").toString();

  if (!ADMIN_PASSWORD) {
    return res.status(500).json({ error: "Set ADMIN_PASSWORD in your .env file first." });
  }

  const emailMatch = email === ADMIN_EMAIL;
  const passHash = crypto.createHash("sha256").update(password).digest();
  const expectedHash = crypto.createHash("sha256").update(ADMIN_PASSWORD).digest();
  const passMatch = crypto.timingSafeEqual(passHash, expectedHash);

  if (!emailMatch || !passMatch) {
    recordFailedLogin(ip);
    return res.status(401).json({ error: "Invalid admin email or password." });
  }

  clearLoginAttempts(ip);
  const token = signAdminToken(ADMIN_EMAIL);

  res.cookie(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: IS_PROD,
    maxAge: TOKEN_TTL_SECONDS * 1000
  });

  return res.json({
    success: true,
    token,
    expiresIn: TOKEN_TTL_SECONDS,
    admin: { email: ADMIN_EMAIL }
  });
});

app.post("/api/admin/logout", (req, res) => {
  res.clearCookie(ADMIN_COOKIE_NAME, { httpOnly: true, sameSite: "lax", secure: IS_PROD });
  res.json({ success: true });
});

app.get("/api/admin/me", requireAdmin, (req, res) => {
  res.json({ authenticated: true, email: req.admin.email, exp: req.admin.exp });
});

// ============================================================================
// Public Store Endpoints
// ============================================================================
app.post("/api/upload", upload.single("photo"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "Please select an image file." });
  }
  res.json({ url: `/uploads/${req.file.filename}` });
});

function getAllSettings() {
  const rows = db.prepare("SELECT key, value FROM settings").all();
  const out = {};
  rows.forEach((r) => { out[r.key] = r.value; });
  return out;
}

function toWhatsappDigits(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("0")) d = "92" + d.slice(1);
  return d;
}

app.get("/api/config", async (req, res) => {
  try {
    await db.ready();
    const s = getAllSettings();
    const whatsappNumber = toWhatsappDigits(s.store_phone) || toWhatsappDigits(process.env.WHATSAPP_NUMBER);
    res.json({
      whatsappNumber,
      storePhone: s.store_phone || "",
      storeLocation: s.store_location || "",
      easypaisaName: s.easypaisa_name || "",
      easypaisaAccount: s.easypaisa_account || "",
      jazzcashName: s.jazzcash_name || "",
      jazzcashAccount: s.jazzcash_account || "",
      paymentNote: s.payment_note || "",
      instagramAccount: s.instagram_account || "",
      tiktokAccount: s.tiktok_account || "",
      facebookAccount: s.facebook_account || ""
    });
  } catch (err) {
    console.error(err);
    res.json({ whatsappNumber: toWhatsappDigits(process.env.WHATSAPP_NUMBER) });
  }
});

app.post("/api/track-visit", async (req, res) => {
  try {
    await db.ready();
    db.prepare("INSERT INTO site_stats(key,value) VALUES('visits',1) ON CONFLICT(key) DO UPDATE SET value = value + 1").run();
    const row = db.prepare("SELECT value FROM site_stats WHERE key='visits'").get();
    res.json({ visits: row ? row.value : 0 });
  } catch (err) {
    // Fallback for older sqlite/sql.js behavior
    try {
      const row = db.prepare("SELECT value FROM site_stats WHERE key='visits'").get();
      const next = (row ? Number(row.value) : 0) + 1;
      if (row) db.prepare("UPDATE site_stats SET value=? WHERE key='visits'").run(next);
      else db.prepare("INSERT INTO site_stats(key,value) VALUES('visits',?)").run(next);
      return res.json({ visits: next });
    } catch (e) {
      return res.status(500).json({ error: "Failed to track visit." });
    }
  }
});

app.get("/api/stats/public", async (req, res) => {
  try {
    await db.ready();
    const v = db.prepare("SELECT value FROM site_stats WHERE key='visits'").get();
    const orders = db.prepare("SELECT COUNT(*) as c FROM orders").get();
    const products = db.prepare("SELECT COUNT(*) as c FROM products").get();
    res.json({ visits: v ? v.value : 0, orders: orders ? orders.c : 0, products: products ? products.c : 0 });
  } catch (err) {
    res.status(500).json({ error: "Failed to load stats." });
  }
});

app.get("/api/products", async (req, res) => {
  try {
    await db.ready();
    const { category, search, couple, bestseller } = req.query;
    let query = "SELECT * FROM products WHERE 1=1";
    const params = [];

    if (category && category !== "All") {
      query += " AND category = ?";
      params.push(category);
    }
    if (couple === "1") query += " AND is_couple = 1";
    if (bestseller === "1") query += " AND bestseller = 1";
    if (search) {
      query += " AND (name LIKE ? OR category LIKE ? OR description LIKE ?)";
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    query += " ORDER BY id ASC";
    const products = db.prepare(query).all(...params);
    res.json(products);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load products." });
  }
});

app.get("/api/products/:slug", async (req, res) => {
  try {
    await db.ready();
    const product = db.prepare("SELECT * FROM products WHERE slug = ?").get(req.params.slug);
    if (!product) return res.status(404).json({ error: "Product not found." });
    res.json(product);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load product." });
  }
});

app.get("/api/reviews", async (req, res) => {
  try {
    await db.ready();
    const reviews = db.prepare("SELECT * FROM reviews ORDER BY id DESC").all();
    res.json(reviews);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load reviews." });
  }
});

app.post("/api/reviews", async (req, res) => {
  try {
    await db.ready();
    const { customer_name, city, rating, comment, product_tag, product_id } = req.body;
    if (!customer_name || !comment) {
      return res.status(400).json({ error: "Name and review comment are required." });
    }
    const safeRating = Math.min(5, Math.max(1, parseInt(rating, 10) || 5));
    const avatarColors = ["#F8E1E7", "#FCE9EE", "#FFF2E3", "#F3DFE3", "#F7E9D5"];
    const avatar = avatarColors[Math.floor(Math.random() * avatarColors.length)];
    db.prepare(`
      INSERT INTO reviews (customer_name, city, rating, comment, product_tag, avatar_bg, product_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      String(customer_name).trim().slice(0, 80),
      String(city || "Pakistan").trim().slice(0, 60),
      safeRating,
      String(comment).trim().slice(0, 600),
      String(product_tag || "AIRA Product").trim().slice(0, 80),
      avatar,
      Number(product_id || 0)
    );
    res.status(201).json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to submit review." });
  }
});

app.post("/api/orders", async (req, res) => {
  try {
    await db.ready();
    const { customer_name, phone, city, address, gift_packing, gift_message, items, payment_method, transaction_id, customer_location } = req.body;

    if (!customer_name || !phone || !city || !address || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: "Please fill all delivery details and add at least one item." });
    }

    const allowedPayments = ["EasyPaisa", "JazzCash"];
    const paymentMethod = allowedPayments.includes(payment_method) ? payment_method : "EasyPaisa";
    const txId = String(transaction_id || "").trim().slice(0, 120);
    if (!txId) {
      return res.status(400).json({ error: "Please enter your payment Transaction ID." });
    }

    const GIFT_FEE = gift_packing ? 250 : 0;
    let subtotal = 0;

    const getProduct = db.prepare("SELECT * FROM products WHERE id = ?");
    const verifiedItems = [];

    for (const item of items) {
      const dbProd = getProduct.get(item.product_id);
      if (!dbProd) return res.status(400).json({ error: `Invalid product ID: ${item.product_id}` });
      const qty = Math.min(100, Math.max(1, parseInt(item.quantity, 10) || 1));
      subtotal += dbProd.price * qty;
      verifiedItems.push({
        product_id: dbProd.id,
        product_name: dbProd.name,
        quantity: qty,
        unit_price: dbProd.price,
        variant: String(item.variant || "").slice(0, 120),
        custom_name: String(item.custom_name || "").slice(0, 120),
        custom_photo_url: String(item.custom_photo_url || "").slice(0, 300)
      });
    }

    const totalAmount = subtotal + GIFT_FEE;
    const orderCode = `AIRA-${Math.floor(100000 + Math.random() * 900000)}`;

    db.exec("BEGIN TRANSACTION");
    try {
      const orderInfo = db
        .prepare(`
          INSERT INTO orders (order_code, customer_name, phone, city, address, payment_method, gift_packing, gift_message, total_amount, transaction_id, customer_location, payment_account)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          orderCode,
          customer_name.trim(),
          phone.trim(),
          city.trim(),
          address.trim(),
          paymentMethod,
          gift_packing ? 1 : 0,
          String(gift_message || "").trim().slice(0, 300),
          totalAmount,
          txId,
          String(customer_location || "").trim().slice(0, 250),
          ""
        );

      const insertItem = db.prepare(`
        INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price, variant, custom_name, custom_photo_url)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const vi of verifiedItems) {
        insertItem.run(
          orderInfo.lastInsertRowid,
          vi.product_id,
          vi.product_name,
          vi.quantity,
          vi.unit_price,
          vi.variant,
          vi.custom_name,
          vi.custom_photo_url
        );
      }

      db.exec("COMMIT");

      // Send WhatsApp Notification to Store Owner (WhatsApp API / wa.me link generation or direct console notice)
      const s = getAllSettings();
      const waOwnerNumber = toWhatsappDigits(s && s.store_phone ? s.store_phone : process.env.WHATSAPP_NUMBER);
      const orderNotificationText = `🔔 *NEW ORDER RECEIVED - AIRA STUDIO*\n\n` +
        `📦 *Order Code:* ${orderCode}\n` +
        `👤 *Customer:* ${customer_name.trim()}\n` +
        `📞 *Phone:* ${phone.trim()}\n` +
        `📍 *City:* ${city.trim()}\n` +
        `🏠 *Address:* ${address.trim()}\n` +
        `💳 *Payment:* ${paymentMethod} (TXID: ${txId})\n` +
        `💰 *Total Amount:* Rs. ${totalAmount.toLocaleString()}\n` +
        `🎁 *Gift Packing:* ${gift_packing ? "Yes (Rs. 250)" : "No"}\n` +
        (gift_message ? `💬 *Gift Msg:* ${gift_message}\n` : "") +
        `\n🛒 *Items:*\n` + verifiedItems.map(i => `- ${i.product_name} x${i.quantity} (${i.variant || 'Standard'})`).join("\n");

      console.log("==================================================");
      console.log("NEW ORDER WHATSAPP NOTIFICATION FOR ADMIN:");
      console.log(`To: https://wa.me/${waOwnerNumber}`);
      console.log(orderNotificationText);
      console.log("==================================================");

      res.status(201).json({
        order_code: orderCode,
        total_amount: totalAmount,
        payment_method: paymentMethod,
        whatsapp_notification_url: `https://wa.me/${waOwnerNumber}?text=${encodeURIComponent(orderNotificationText)}`
      });
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to place order." });
  }
});

app.post("/api/contact", async (req, res) => {
  try {
    await db.ready();
    const { name, phone, message } = req.body;
    if (!name || !phone || !message) {
      return res.status(400).json({ error: "All contact fields are required." });
    }
    db.prepare("INSERT INTO contact_messages (name, phone, message) VALUES (?, ?, ?)").run(
      name.trim(),
      phone.trim(),
      message.trim()
    );
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to send message." });
  }
});

// ============================================================================
// Protected Admin Endpoints
// ============================================================================
app.post("/api/products", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const { name, category, price, description, image_url, image, is_couple, bestseller, options_type } = req.body;
    const numericPrice = Number(price);

    if (!name || !category || !Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({ error: "Name, category, and valid price are required." });
    }

    const baseSlug = toSlug(name) || "product";
    const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;
    const imageValue = String(image || image_url || "").trim();
    const optionsType = ["mobile", "size", "mug", "tote", "bottle", "gift"].includes(options_type) ? options_type : "mobile";

    const info = db
      .prepare(`
        INSERT INTO products (name, slug, category, price, description, image, is_couple, bestseller, options_type)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        name.trim(),
        slug,
        category.trim(),
        Math.round(numericPrice),
        String(description || "").trim(),
        imageValue,
        is_couple ? 1 : 0,
        bestseller ? 1 : 0,
        optionsType
      );

    const created = db.prepare("SELECT * FROM products WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to add product." });
  }
});

app.put("/api/products/:id", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const id = Number(req.params.id);
    const existing = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
    if (!existing) return res.status(404).json({ error: "Product not found." });

    const name = req.body.name !== undefined ? String(req.body.name).trim() : existing.name;
    const category = req.body.category !== undefined ? String(req.body.category).trim() : existing.category;
    const price = req.body.price !== undefined ? Number(req.body.price) : existing.price;
    const description =
      req.body.description !== undefined ? String(req.body.description).trim() : existing.description;
    const imageValue =
      req.body.image !== undefined
        ? String(req.body.image).trim()
        : req.body.image_url !== undefined
          ? String(req.body.image_url).trim()
          : existing.image;
    const isCouple = req.body.is_couple !== undefined ? (req.body.is_couple ? 1 : 0) : existing.is_couple;
    const bestseller = req.body.bestseller !== undefined ? (req.body.bestseller ? 1 : 0) : existing.bestseller;
    const optionsType =
      req.body.options_type !== undefined && ["mobile", "size", "mug", "tote", "bottle", "gift"].includes(req.body.options_type)
        ? req.body.options_type
        : existing.options_type || "mobile";

    if (!name || !category || !Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: "Invalid product fields." });
    }

    db.prepare(`
      UPDATE products
      SET name = ?, category = ?, price = ?, description = ?, image = ?, is_couple = ?, bestseller = ?, options_type = ?
      WHERE id = ?
    `).run(name, category, Math.round(price), description, imageValue, isCouple, bestseller, optionsType, id);

    const updated = db.prepare("SELECT * FROM products WHERE id = ?").get(id);
    res.json(updated);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update product." });
  }
});

app.delete("/api/products/:id", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const id = Number(req.params.id);
    const info = db.prepare("DELETE FROM products WHERE id = ?").run(id);
    if (info.changes === 0) return res.status(404).json({ error: "Product not found." });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to delete product." });
  }
});

app.get("/api/orders", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const orders = db.prepare("SELECT * FROM orders ORDER BY created_at DESC").all();
    const getItems = db.prepare("SELECT * FROM order_items WHERE order_id = ?");
    const result = orders.map((order) => ({
      ...order,
      items: getItems.all(order.id)
    }));
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load orders." });
  }
});

app.patch("/api/orders/:id/status", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const { status } = req.body;
    const allowed = ["Pending", "Printing", "Shipped", "Delivered", "Cancelled"];
    if (!allowed.includes(status)) {
      return res.status(400).json({ error: "Invalid status." });
    }
    const info = db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, Number(req.params.id));
    if (info.changes === 0) return res.status(404).json({ error: "Order not found." });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to update order status." });
  }
});

app.get("/api/messages", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const messages = db.prepare("SELECT * FROM contact_messages ORDER BY id DESC").all();
    res.json(messages);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load messages." });
  }
});

app.get("/api/admin/settings", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    res.json(getAllSettings());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load settings." });
  }
});

app.put("/api/admin/settings", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const allowed = [
      "store_phone", "store_location",
      "easypaisa_name", "easypaisa_account",
      "jazzcash_name", "jazzcash_account",
      "payment_note",
      "instagram_account", "tiktok_account", "facebook_account"
    ];
    const upsert = db.prepare("INSERT INTO settings(key,value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value");
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        upsert.run(key, String(req.body[key]).trim().slice(0, 300));
      }
    }
    res.json({ success: true, settings: getAllSettings() });
  } catch (err) {
    // fallback for sql.js upsert issues
    try {
      const allowed = [
        "store_phone", "store_location",
        "easypaisa_name", "easypaisa_account",
        "jazzcash_name", "jazzcash_account",
        "payment_note",
        "instagram_account", "tiktok_account", "facebook_account"
      ];
      for (const key of allowed) {
        if (req.body[key] !== undefined) {
          const val = String(req.body[key]).trim().slice(0, 300);
          const exists = db.prepare("SELECT key FROM settings WHERE key=?").get(key);
          if (exists) db.prepare("UPDATE settings SET value=? WHERE key=?").run(val, key);
          else db.prepare("INSERT INTO settings(key,value) VALUES(?,?)").run(key, val);
        }
      }
      return res.json({ success: true, settings: getAllSettings() });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: "Failed to save settings." });
    }
  }
});

app.get("/api/admin/stats", requireAdmin, async (req, res) => {
  try {
    await db.ready();
    const totalOrders = db.prepare("SELECT COUNT(*) as c FROM orders").get().c || 0;
    const pending = db.prepare("SELECT COUNT(*) as c FROM orders WHERE status='Pending'").get().c || 0;
    const completed = db.prepare("SELECT COUNT(*) as c FROM orders WHERE status='Delivered'").get().c || 0;
    const cancelled = db.prepare("SELECT COUNT(*) as c FROM orders WHERE status='Cancelled'").get().c || 0;
    const revenueRow = db.prepare("SELECT SUM(total_amount) as s FROM orders WHERE status != 'Cancelled'").get();
    const visitsRow = db.prepare("SELECT value FROM site_stats WHERE key='visits'").get();
    const products = db.prepare("SELECT COUNT(*) as c FROM products").get().c || 0;
    const messages = db.prepare("SELECT COUNT(*) as c FROM contact_messages").get().c || 0;
    res.json({
      totalOrders,
      pending,
      completed,
      cancelled,
      revenue: revenueRow && revenueRow.s ? revenueRow.s : 0,
      visits: visitsRow ? visitsRow.value : 0,
      products,
      messages
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to load stats." });
  }
});

// ============================================================================
// Error Handler & Startup
// ============================================================================
app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Request failed." });
});

(async () => {
  await db.ready();
  app.listen(PORT, () => {
    console.log(`AIRA STUDIO (PRO) is live at http://localhost:${PORT}`);
    console.log(`Admin Orders Dashboard: http://localhost:${PORT}/admin.html`);
  });
})();