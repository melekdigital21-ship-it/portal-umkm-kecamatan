require("dotenv").config();
const express = require("express");
const multer = require("multer");
const { Pool } = require("pg");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));
app.use(express.static(__dirname));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseBucket = process.env.SUPABASE_BUCKET || "product-images";
const supabase = createClient(supabaseUrl, supabaseKey);

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

function sanitizePin(rawPin) {
  const cleaned = String(rawPin || "").trim();
  return cleaned || "1234";
}

function normalizePhoneDigits(rawPhone) {
  let digits = String(rawPhone || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  return digits;
}

// Ambil daftar produk (PIN tidak dikirim ke frontend agar aman)
app.get("/api/products", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT
        id, name, category, price, stock, kelurahan,
        seller_name, whatsapp, description, media_url, media_type, created_at
      FROM products
      ORDER BY id DESC
    `);
    res.json({ ok: true, products: result.rows });
  } catch (err) {
    console.error("GET /api/products error:", err);
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Tambah produk baru + upload ke Supabase Storage + simpan ke PostgreSQL
app.post("/api/products", upload.single("media"), async (req, res) => {
  try {
    const name = (req.body.name || "").trim();
    const price = Number(req.body.price || 0);
    const stock = Number(req.body.stock || 0);
    const description = (req.body.description || "").trim();
    const category = (req.body.category || "Kebersihan").trim();
    const kelurahan = (req.body.kelurahan || "Limo").trim();
    const sellerName = (req.body.seller_name || "UMKM Limo").trim();
    const whatsapp = normalizePhoneDigits(req.body.whatsapp) || "6281200000000";
    const pin = sanitizePin(req.body.pin);

    if (!name || price <= 0) {
      return res.status(400).json({
        ok: false,
        error: "Nama produk dan harga wajib diisi dengan benar.",
      });
    }

    let mediaUrl = null;
    let mediaType = null;

    if (req.file) {
      const ext = req.file.originalname.includes(".")
        ? req.file.originalname.split(".").pop().toLowerCase()
        : "bin";
      const filePath = `products/${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(supabaseBucket)
        .upload(filePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Upload gagal: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from(supabaseBucket)
        .getPublicUrl(filePath);

      mediaUrl = publicUrlData.publicUrl;
      mediaType = req.file.mimetype.startsWith("video/") ? "video" : "image";
    }

    const insertQuery = `
      INSERT INTO products (
        name, category, price, stock, kelurahan, seller_name, whatsapp, description, media_url, media_type, pin
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
      RETURNING id, name, category, price, stock, kelurahan, seller_name, whatsapp, description, media_url, media_type, created_at
    `;

    const values = [
      name,
      category,
      price,
      stock,
      kelurahan,
      sellerName,
      whatsapp,
      description,
      mediaUrl,
      mediaType,
      pin,
    ];

    const dbResult = await pool.query(insertQuery, values);
    res.status(201).json({ ok: true, product: dbResult.rows[0] });
  } catch (err) {
    console.error("POST /api/products error:", err);
    res.status(500).json({ ok: false, error: err.message || "Terjadi kesalahan" });
  }
});

// Reset PIN produk apabila lupa PIN (verifikasi nomor WhatsApp penjual terdaftar)
app.post("/api/products/:id/reset-pin", async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const inputWa = normalizePhoneDigits(req.body?.whatsapp);
    const newPin = String(req.body?.newPin || "").trim();

    if (!productId) {
      return res.status(400).json({ ok: false, error: "ID produk tidak valid." });
    }
    if (!inputWa) {
      return res.status(400).json({ ok: false, error: "Nomor WhatsApp penjual wajib diisi." });
    }
    if (newPin.length < 4) {
      return res.status(400).json({ ok: false, error: "PIN baru minimal 4 karakter." });
    }

    const existingRes = await pool.query("SELECT id, whatsapp FROM products WHERE id = $1", [productId]);
    if (!existingRes.rows.length) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const savedWa = normalizePhoneDigits(existingRes.rows[0].whatsapp);
    if (!savedWa || inputWa !== savedWa) {
      return res.status(403).json({
        ok: false,
        error: "Nomor WhatsApp tidak cocok dengan data penjual produk ini.",
      });
    }

    await pool.query("UPDATE products SET pin = $1 WHERE id = $2", [newPin, productId]);
    res.json({ ok: true, message: "PIN produk berhasil direset." });
  } catch (err) {
    console.error("POST /api/products/:id/reset-pin error:", err);
    res.status(500).json({ ok: false, error: err.message || "Gagal mereset PIN" });
  }
});

// Edit produk (wajib cocok dengan PIN toko/produk)
app.put("/api/products/:id", upload.single("media"), async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const providedPin = String(req.body.pin || "").trim();

    if (!productId) {
      return res.status(400).json({ ok: false, error: "ID produk tidak valid." });
    }
    if (!providedPin) {
      return res.status(401).json({ ok: false, error: "PIN wajib diisi untuk mengedit produk." });
    }

    const existingRes = await pool.query("SELECT * FROM products WHERE id = $1", [productId]);
    if (!existingRes.rows.length) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const existing = existingRes.rows[0];
    if (String(existing.pin || "1234") !== providedPin) {
      return res.status(403).json({
        ok: false,
        error: "PIN salah! Produk hanya bisa diedit oleh pemilik PIN toko ini.",
      });
    }

    const name = (req.body.name || existing.name || "").trim();
    const price = Number(req.body.price ?? existing.price ?? 0);
    const stock = Number(req.body.stock ?? existing.stock ?? 0);
    const description = (req.body.description ?? existing.description ?? "").trim();
    const category = (req.body.category || existing.category || "Kebersihan").trim();
    const kelurahan = (req.body.kelurahan || existing.kelurahan || "Limo").trim();
    const sellerName = (req.body.seller_name || existing.seller_name || "UMKM Limo").trim();
    const whatsapp = normalizePhoneDigits(req.body.whatsapp) || existing.whatsapp || "6281200000000";

    if (!name || price <= 0) {
      return res.status(400).json({
        ok: false,
        error: "Nama produk dan harga wajib diisi dengan benar.",
      });
    }

    let mediaUrl = existing.media_url;
    let mediaType = existing.media_type;

    if (req.file) {
      const ext = req.file.originalname.includes(".")
        ? req.file.originalname.split(".").pop().toLowerCase()
        : "bin";
      const filePath = `products/${Date.now()}-${Math.round(Math.random() * 1e6)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(supabaseBucket)
        .upload(filePath, req.file.buffer, {
          contentType: req.file.mimetype,
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Upload gagal: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from(supabaseBucket)
        .getPublicUrl(filePath);

      mediaUrl = publicUrlData.publicUrl;
      mediaType = req.file.mimetype.startsWith("video/") ? "video" : "image";
    }

    const updateQuery = `
      UPDATE products
      SET
        name = $1,
        category = $2,
        price = $3,
        stock = $4,
        kelurahan = $5,
        seller_name = $6,
        whatsapp = $7,
        description = $8,
        media_url = $9,
        media_type = $10
      WHERE id = $11
      RETURNING id, name, category, price, stock, kelurahan, seller_name, whatsapp, description, media_url, media_type, created_at
    `;

    const updated = await pool.query(updateQuery, [
      name,
      category,
      price,
      stock,
      kelurahan,
      sellerName,
      whatsapp,
      description,
      mediaUrl,
      mediaType,
      productId,
    ]);

    res.json({ ok: true, product: updated.rows[0] });
  } catch (err) {
    console.error("PUT /api/products/:id error:", err);
    res.status(500).json({ ok: false, error: err.message || "Gagal mengedit produk" });
  }
});

// Hapus produk (wajib cocok dengan PIN toko/produk)
app.delete("/api/products/:id", async (req, res) => {
  try {
    const productId = Number(req.params.id);
    const providedPin = String(req.body?.pin || req.query?.pin || "").trim();

    if (!productId) {
      return res.status(400).json({ ok: false, error: "ID produk tidak valid." });
    }
    if (!providedPin) {
      return res.status(401).json({ ok: false, error: "PIN wajib diisi untuk menghapus produk." });
    }

    const existingRes = await pool.query("SELECT * FROM products WHERE id = $1", [productId]);
    if (!existingRes.rows.length) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const existing = existingRes.rows[0];
    if (String(existing.pin || "1234") !== providedPin) {
      return res.status(403).json({
        ok: false,
        error: "PIN salah! Produk tidak dapat dihapus oleh toko lain.",
      });
    }

    await pool.query("DELETE FROM products WHERE id = $1", [productId]);
    res.json({ ok: true, message: "Produk berhasil dihapus." });
  } catch (err) {
    console.error("DELETE /api/products/:id error:", err);
    res.status(500).json({ ok: false, error: err.message || "Gagal menghapus produk" });
  }
});

app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});