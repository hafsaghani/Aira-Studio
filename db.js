const fs = require("fs");
const path = require("path");
const initSqlJs = require("sql.js");

const dbPath = path.join(__dirname, "aira_studio.db");
let sqlDb = null;
let readyPromise = null;
let pendingSave = false;

function saveDb() {
  if (!sqlDb) return;
  try {
    const data = sqlDb.export();
    fs.writeFileSync(dbPath, Buffer.from(data));
    pendingSave = false;
  } catch (err) {
    if (/busy|locked|transaction/i.test(err.message || "")) {
      // Active transaction: skip export now; COMMIT/ROLLBACK will flush via db.exec()
      pendingSave = true;
      return;
    }
    throw err;
  }
}

function normalizeParams(params) {
  if (params.length === 1 && params[0] && typeof params[0] === "object" && !Array.isArray(params[0])) {
    const mapped = {};
    for (const [k, v] of Object.entries(params[0])) {
      mapped[k.startsWith("@") || k.startsWith(":") || k.startsWith("$") ? k : `@${k}`] = v;
    }
    return mapped;
  }
  return params;
}

async function init() {
  if (sqlDb) return sqlDb;
  if (readyPromise) return readyPromise;

  readyPromise = (async () => {
    const SQL = await initSqlJs();
    // Safe reading with fallback if DB file is corrupted
    if (fs.existsSync(dbPath)) {
      try {
        const fileBuffer = fs.readFileSync(dbPath);
        sqlDb = new SQL.Database(fileBuffer);
      } catch (e) {
        console.warn("Database file corrupted or unreadable, re-initializing new DB.", e);
        sqlDb = new SQL.Database();
      }
    } else {
      sqlDb = new SQL.Database();
    }

    sqlDb.run(`
      CREATE TABLE IF NOT EXISTS products (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slug TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        price INTEGER NOT NULL,
        description TEXT NOT NULL,
        image TEXT NOT NULL,
        bestseller INTEGER DEFAULT 0,
        is_couple INTEGER DEFAULT 0,
        options_type TEXT NOT NULL DEFAULT 'mobile'
      );

      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_code TEXT UNIQUE NOT NULL,
        customer_name TEXT NOT NULL,
        phone TEXT NOT NULL,
        city TEXT NOT NULL,
        address TEXT NOT NULL,
        payment_method TEXT DEFAULT 'EasyPaisa',
        gift_packing INTEGER DEFAULT 0,
        gift_message TEXT DEFAULT '',
        total_amount INTEGER NOT NULL,
        status TEXT DEFAULT 'Pending',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        order_id INTEGER NOT NULL,
        product_id INTEGER NOT NULL,
        product_name TEXT NOT NULL,
        quantity INTEGER NOT NULL,
        unit_price INTEGER NOT NULL,
        variant TEXT DEFAULT '',
        custom_name TEXT DEFAULT '',
        custom_photo_url TEXT DEFAULT '',
        FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        customer_name TEXT NOT NULL,
        city TEXT NOT NULL,
        rating INTEGER DEFAULT 5,
        comment TEXT NOT NULL,
        product_tag TEXT NOT NULL,
        avatar_bg TEXT DEFAULT '#F8E1E7'
      );

      CREATE TABLE IF NOT EXISTS contact_messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        phone TEXT NOT NULL,
        message TEXT NOT NULL,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS site_stats (
        key TEXT PRIMARY KEY,
        value INTEGER NOT NULL DEFAULT 0
      );
    `);

    // Safe additive migrations (keep existing data intact)
    const safeAlter = (sql) => { try { sqlDb.run(sql); } catch (e) { /* already exists */ } };
    safeAlter("ALTER TABLE orders ADD COLUMN payment_account TEXT DEFAULT ''");
    safeAlter("ALTER TABLE orders ADD COLUMN transaction_id TEXT DEFAULT ''");
    safeAlter("ALTER TABLE orders ADD COLUMN customer_location TEXT DEFAULT ''");
    safeAlter("ALTER TABLE reviews ADD COLUMN product_id INTEGER DEFAULT 0");
    safeAlter("ALTER TABLE reviews ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP");

    // Default settings (only inserted if missing; never overwrites saved values)
    const setDefault = (k, v) => {
      const row = sqlDb.exec(`SELECT value FROM settings WHERE key='${k.replace(/'/g, "''")}'`);
      if (!row[0] || !row[0].values || row[0].values.length === 0) {
        const stmt = sqlDb.prepare("INSERT INTO settings (key, value) VALUES (?, ?)");
        stmt.run([k, v]);
        stmt.free();
      }
    };
    setDefault("store_phone", "0300-1234567");
    setDefault("store_location", "Main Commercial Market, Lahore, Pakistan");
    setDefault("easypaisa_name", "AIRA STUDIO");
    setDefault("easypaisa_account", "03001234567");
    setDefault("jazzcash_name", "AIRA STUDIO");
    setDefault("jazzcash_account", "03007654321");
    setDefault("payment_note", "Payment karne ke baad Transaction ID zaroor enter karein taake order foran confirm ho jaye.");
    setDefault("instagram_account", "https://www.instagram.com/explore/search/keyword/?q=Aira%20Studio");
    setDefault("tiktok_account", "https://www.tiktok.com/search?q=aira%20studio");
    setDefault("facebook_account", "https://www.facebook.com/search/top?q=Aira%20Studio");

    const statRow = sqlDb.exec("SELECT value FROM site_stats WHERE key='visits'");
    if (!statRow[0] || !statRow[0].values || statRow[0].values.length === 0) {
      sqlDb.run("INSERT INTO site_stats (key, value) VALUES ('visits', 1250)");
    }

    // Seed initial products if none exist
    const prodCountRes = sqlDb.exec("SELECT COUNT(*) FROM products");
    const pCount = prodCountRes[0]?.values?.[0]?.[0] || 0;
    if (pCount === 0) {
      const seedProducts = [
        {
          name: "Custom Couple Name Phone Cover",
          slug: "custom-couple-name-phone-cover",
          category: "Phone Covers",
          price: 1499,
          description: "Premium glossy/matte hard case customized with both names and a special date. Available for iPhone, Samsung, Vivo, and Oppo.",
          image: "https://images.unsplash.com/photo-1585060544812-6b45742d762f?auto=format&fit=crop&w=800&q=80",
          bestseller: 1,
          is_couple: 1,
          options_type: "mobile"
        },
        {
          name: "Couple Matching Fleece Hoodie",
          slug: "couple-matching-fleece-hoodie",
          category: "Hoodies",
          price: 3999,
          description: "Super warm 320 GSM fleece hoodies with custom sleeve embroidery and couple heart prints. Soft, cozy, and durable.",
          image: "https://images.unsplash.com/photo-1556905055-8f358a7a47b2?auto=format&fit=crop&w=800&q=80",
          bestseller: 1,
          is_couple: 1,
          options_type: "size"
        },
        {
          name: "Magic Temperature Color Changing Mug",
          slug: "magic-temperature-color-changing-mug",
          category: "Mugs",
          price: 1299,
          description: "Black matte mug that reveals your secret photo and custom message when hot tea or coffee is poured into it!",
          image: "https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80",
          bestseller: 1,
          is_couple: 0,
          options_type: "mug"
        },
        {
          name: "Aesthetic Canvas Tote Bag",
          slug: "aesthetic-canvas-tote-bag",
          category: "Tote Bags",
          price: 1199,
          description: "Heavy-duty 12oz cotton canvas tote bag with custom typography quote and flower print. Perfect for university and shopping.",
          image: "https://images.unsplash.com/photo-1544816155-12df9643f363?auto=format&fit=crop&w=800&q=80",
          bestseller: 0,
          is_couple: 0,
          options_type: "tote"
        },
        {
          name: "Stainless Steel Couple Thermos Bottle",
          slug: "stainless-steel-couple-thermos-bottle",
          category: "Bottles",
          price: 1899,
          description: "Double-wall vacuum insulated 500ml steel bottle with LED temperature touch display and laser engraved names.",
          image: "https://images.unsplash.com/photo-1602143407151-7111542de6e8?auto=format&fit=crop&w=800&q=80",
          bestseller: 1,
          is_couple: 1,
          options_type: "bottle"
        },
        {
          name: "Luxury Romantic Gift Box",
          slug: "luxury-romantic-gift-box",
          category: "Gift Boxes",
          price: 4499,
          description: "A complete hamper including personalized mug, scented candles, custom greeting card, keychain, and imported chocolates.",
          image: "https://images.unsplash.com/photo-1513201099705-a9746e1e201f?auto=format&fit=crop&w=800&q=80",
          bestseller: 1,
          is_couple: 1,
          options_type: "gift"
        }
      ];

      const ins = sqlDb.prepare("INSERT INTO products (slug, name, category, price, description, image, bestseller, is_couple, options_type) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
      for (const p of seedProducts) {
        ins.run([p.slug, p.name, p.category, p.price, p.description, p.image, p.bestseller, p.is_couple, p.options_type]);
      }
      ins.free();
    }

    // Seed sample reviews if none exist
    const revCountRes = sqlDb.exec("SELECT COUNT(*) FROM reviews");
    const rCount = revCountRes[0]?.values?.[0]?.[0] || 0;
    if (rCount === 0) {
      const seedReviews = [
        { name: "Ayesha Khan", city: "Lahore", rating: 5, comment: "Alhamdulillah! Couple phone cover quality is outstanding. Delivery took only 2 days.", tag: "Phone Covers", bg: "#F8E1E7" },
        { name: "Usman Tariq", city: "Karachi", rating: 5, comment: "Magic mug unexpected result diya! Hot water dalte hi pic reveal ho jati hai. Highly recommended!", tag: "Mugs", bg: "#FFF2E3" },
        { name: "Mahnoor Malik", city: "Islamabad", rating: 5, comment: "Hoodies ka fabric bohat soft aur warm hai. Packaging bht pyari thi. Thank you Aira Studio!", tag: "Hoodies", bg: "#FCE9EE" }
      ];
      const insRev = sqlDb.prepare("INSERT INTO reviews (customer_name, city, rating, comment, product_tag, avatar_bg) VALUES (?, ?, ?, ?, ?, ?)");
      for (const r of seedReviews) {
        insRev.run([r.name, r.city, r.rating, r.comment, r.tag, r.bg]);
      }
      insRev.free();
    }

    saveDb();
    return sqlDb;
  })();

  return readyPromise;
}

function prepare(sql) {
  return {
    get(...params) {
      if (!sqlDb) throw new Error("DB not initialized yet. Call await db.ready()");
      const stmt = sqlDb.prepare(sql);
      try {
        const bound = normalizeParams(params);
        if (Array.isArray(bound) && bound.length) stmt.bind(bound);
        else if (!Array.isArray(bound)) stmt.bind(bound);
        if (!stmt.step()) return undefined;
        return stmt.getAsObject();
      } finally {
        stmt.free();
      }
    },
    all(...params) {
      if (!sqlDb) throw new Error("DB not initialized yet. Call await db.ready()");
      const stmt = sqlDb.prepare(sql);
      try {
        const bound = normalizeParams(params);
        if (Array.isArray(bound) && bound.length) stmt.bind(bound);
        else if (!Array.isArray(bound)) stmt.bind(bound);
        const rows = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally {
        stmt.free();
      }
    },
    run(...params) {
      if (!sqlDb) throw new Error("DB not initialized yet. Call await db.ready()");
      const stmt = sqlDb.prepare(sql);
      try {
        const bound = normalizeParams(params);
        if (Array.isArray(bound) && bound.length) stmt.bind(bound);
        else if (!Array.isArray(bound)) stmt.bind(bound);
        stmt.step();
        const changes = sqlDb.getRowsModified();
        const lastRowid = sqlDb.exec("SELECT last_insert_rowid()")[0]?.values?.[0]?.[0] ?? null;
        saveDb();
        return { changes, lastInsertRowid: lastRowid };
      } finally {
        stmt.free();
      }
    }
  };
}

module.exports = {
  ready: init,
  prepare,
  saveDb,
  exec(sql) {
    if (!sqlDb) throw new Error("DB not initialized yet. Call await db.ready()");
    sqlDb.run(sql);
    // Always attempt to flush after COMMIT/ROLLBACK (or standalone statements)
    if (!/^\s*BEGIN/i.test(String(sql)) || pendingSave) saveDb();
  }
};
