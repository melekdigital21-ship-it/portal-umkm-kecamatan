require("dotenv").config();
const express = require("express");
const multer = require("multer");
const { Pool } = require("pg");
const { createClient } = require("@supabase/supabase-js");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
// ==========================================
// RESET PIN AMAN (2 TAHAP: CEK WA + KODE OTP)
// ==========================================
const resetPinOtpStore = new Map();

function normalisasiWaServer(no) {
  let digits = String(no || "").replace(/\D/g, "");
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  else if (digits.startsWith("8")) digits = "62" + digits;
  return digits;
}

// Helper fleksibel: otomatis mencoba koneksi pool (pg) atau supabase jika tersedia di app.js
async function ambilProdukUntukResetPin(productId) {
  if (typeof pool !== "undefined" && pool && typeof pool.query === "function") {
    const kandidatQuery = [
      "SELECT * FROM products WHERE id = $1 LIMIT 1",
      "SELECT * FROM produk WHERE id = $1 LIMIT 1"
    ];
    for (const sql of kandidatQuery) {
      try {
        const res = await pool.query(sql, [productId]);
        if (res.rows && res.rows[0]) return res.rows[0];
      } catch (_) {
        // Coba kandidat query berikutnya jika nama tabel berbeda
      }
    }
  }

  if (typeof supabase !== "undefined" && supabase && typeof supabase.from === "function") {
    for (const namaTabel of ["products", "produk"]) {
      try {
        const { data, error } = await supabase
          .from(namaTabel)
          .select("*")
          .eq("id", productId)
          .maybeSingle();
        if (!error && data) return data;
      } catch (_) {
        // Coba kandidat tabel berikutnya
      }
    }
  }

  throw new Error("Koneksi database (pool / supabase) belum terdeteksi di app.js.");
}

async function simpanPinBaruProduk(productId, newPin) {
  if (typeof pool !== "undefined" && pool && typeof pool.query === "function") {
    const kandidatUpdate = [
      "UPDATE products SET pin = $1 WHERE id = $2",
      "UPDATE produk SET pin = $1 WHERE id = $2",
      "UPDATE products SET edit_pin = $1 WHERE id = $2",
      "UPDATE produk SET edit_pin = $1 WHERE id = $2"
    ];
    for (const sql of kandidatUpdate) {
      try {
        const res = await pool.query(sql, [newPin, productId]);
        if (res.rowCount > 0) return true;
      } catch (_) {
        // Coba kandidat kolom/tabel berikutnya
      }
    }
  }

  if (typeof supabase !== "undefined" && supabase && typeof supabase.from === "function") {
    for (const namaTabel of ["products", "produk"]) {
      for (const namaKolom of ["pin", "edit_pin"]) {
        try {
          const { error } = await supabase
            .from(namaTabel)
            .update({ [namaKolom]: newPin })
            .eq("id", productId);
          if (!error) return true;
        } catch (_) {
          // Coba kandidat berikutnya
        }
      }
    }
  }

  throw new Error("Gagal memperbarui PIN di database. Periksa nama tabel dan kolom PIN.");
}

app.post("/api/produk/reset-pin/request", async (req, res) => {
  try {
    const { productId, whatsapp } = req.body || {};
    const waBersih = normalisasiWaServer(whatsapp);

    if (!productId || !waBersih) {
      return res.status(400).json({ message: "ID produk dan nomor WhatsApp wajib diisi." });
    }

    const produk = await ambilProdukUntukResetPin(productId);
    if (!produk) {
      return res.status(404).json({ message: "Produk tidak ditemukan." });
    }

    const waTerdaftar = normalisasiWaServer(
      produk.whatsapp || produk.wa || produk.no_wa || produk.phone || ""
    );

    if (!waTerdaftar || waTerdaftar !== waBersih) {
      return res.status(400).json({
        message: "Nomor WhatsApp tidak sesuai dengan nomor yang terdaftar pada produk ini."
      });
    }

    const kodeVerifikasi = String(Math.floor(100000 + Math.random() * 900000));
    resetPinOtpStore.set(String(productId), {
      code: kodeVerifikasi,
      wa: waBersih,
      expiresAt: Date.now() + 5 * 60 * 1000
    });

    return res.json({
      message: "Kode verifikasi dibuat (berlaku 5 menit). Lanjutkan konfirmasi WA lalu isi kode & PIN baru.",
      kodeVerifikasi
    });
  } catch (err) {
    console.error("Error request reset PIN:", err);
    return res.status(500).json({
      message: err.message || "Terjadi kesalahan saat membuat kode reset PIN."
    });
  }
});

app.post("/api/produk/reset-pin/confirm", async (req, res) => {
  try {
    const { productId, code, newPin } = req.body || {};
    const pinBersih = String(newPin || "").trim();

    if (!productId || !code || !pinBersih) {
      return res.status(400).json({ message: "Kode verifikasi dan PIN baru wajib diisi." });
    }

    if (pinBersih.length < 4 || pinBersih.length > 8) {
      return res.status(400).json({ message: "Panjang PIN baru harus 4 sampai 8 karakter." });
    }

    const dataOtp = resetPinOtpStore.get(String(productId));
    if (!dataOtp) {
      return res.status(400).json({ message: "Permintaan reset PIN belum dibuat atau sudah kedaluwarsa." });
    }

    if (Date.now() > dataOtp.expiresAt) {
      resetPinOtpStore.delete(String(productId));
      return res.status(400).json({ message: "Kode verifikasi sudah kedaluwarsa. Silakan minta kode baru." });
    }

    if (String(dataOtp.code) !== String(code).trim()) {
      return res.status(400).json({ message: "Kode verifikasi tidak cocok." });
    }

    await simpanPinBaruProduk(productId, pinBersih);
    resetPinOtpStore.delete(String(productId));

    return res.json({ message: "PIN produk berhasil direset." });
  } catch (err) {
    console.error("Error confirm reset PIN:", err);
    return res.status(500).json({
      message: err.message || "Gagal menyimpan PIN baru."
    });
  }
});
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
  // Penyimpanan sementara kode OTP reset PIN di memori server (berlaku 5 menit)
const resetPinOtpStore = new Map();

// Tahap 1: Cek kecocokan nomor WA produk & buat kode verifikasi 6 digit
app.post("/api/produk/reset-pin/request", async (req, res) => {
  try {
    const productId = Number(req.body?.productId);
    const inputWa = normalizePhoneDigits(req.body?.whatsapp);

    if (!productId || !inputWa) {
      return res.status(400).json({ message: "ID produk dan nomor WhatsApp wajib diisi." });
    }

    // Ambil produk dari PostgreSQL / Supabase sesuai koneksi yang dipakai di app.js
    const result = await pool.query(
      "SELECT id, name, whatsapp FROM products WHERE id = $1 LIMIT 1",
      [productId]
    );
    const produk = result.rows[0];

    if (!produk) {
      return res.status(404).json({ message: "Produk tidak ditemukan." });
    }

    const registeredWa = normalizePhoneDigits(produk.whatsapp);
    if (!registeredWa || registeredWa !== inputWa) {
      return res.status(400).json({
        message: "Nomor WhatsApp tidak sesuai dengan nomor yang terdaftar pada produk ini."
      });
    }

    const kodeVerifikasi = String(Math.floor(100000 + Math.random() * 900000));
    resetPinOtpStore.set(String(productId), {
      code: kodeVerifikasi,
      wa: inputWa,
      expiresAt: Date.now() + 5 * 60 * 1000
    });

    return res.json({
      ok: true,
      message: "Kode verifikasi dibuat (berlaku 5 menit). Klik Buka WA Penjual lalu masukkan kode 6 digit & PIN baru.",
      kodeVerifikasi
    });
  } catch (err) {
    console.error("POST /api/produk/reset-pin/request error:", err);
    return res.status(500).json({ message: "Terjadi kesalahan saat membuat kode verifikasi." });
  }
});

// Tahap 2: Verifikasi kode 6 digit & simpan PIN baru ke tabel products
app.post("/api/produk/reset-pin/confirm", async (req, res) => {
  try {
    const productId = Number(req.body?.productId);
    const code = String(req.body?.code || "").trim();
    const newPin = String(req.body?.newPin || "").trim();

    if (!productId || !code || !newPin) {
      return res.status(400).json({ message: "Kode verifikasi dan PIN baru wajib diisi." });
    }

    if (newPin.length < 4 || newPin.length > 8) {
      return res.status(400).json({ message: "Panjang PIN baru harus 4 sampai 8 karakter." });
    }

    const dataOtp = resetPinOtpStore.get(String(productId));
    if (!dataOtp) {
      return res.status(400).json({ message: "Permintaan reset PIN belum dibuat atau sudah kedaluwarsa." });
    }

    if (Date.now() > dataOtp.expiresAt) {
      resetPinOtpStore.delete(String(productId));
      return res.status(400).json({ message: "Kode verifikasi sudah kedaluwarsa. Silakan buat kode baru." });
    }

    if (dataOtp.code !== code) {
      return res.status(400).json({ message: "Kode verifikasi 6 digit tidak cocok." });
    }

    await pool.query("UPDATE products SET pin = $1 WHERE id = $2", [newPin, productId]);
    resetPinOtpStore.delete(String(productId));

    return res.json({ ok: true, message: "PIN produk berhasil diperbarui." });
  } catch (err) {
    console.error("POST /api/produk/reset-pin/confirm error:", err);
    return res.status(500).json({ message: "Gagal menyimpan PIN baru." });
  }
});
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
// ==========================================
// KREASI STUDIO: NASKAH PROMO (GEMINI + OLLAMA)
// ==========================================
function susunPromptNaskahPromo({ nama, target, keunggulan, gaya }) {
  return [
    "Kamu adalah asisten copywriter UMKM lokal Indonesia yang praktis dan persuasif.",
    "Buatkan naskah promosi singkat siap pakai untuk WhatsApp / status / video pendek.",
    `Nama Produk: ${nama}`,
    `Target Pembeli: ${target || "pembeli umum & warga sekitar"}`,
    `Keunggulan Utama: ${keunggulan || "kualitas terjaga dan harga terjangkau"}`,
    `Gaya Bahasa: ${gaya || "ramah & akrab"}`,
    "Formatkan hasil dengan jelas: Hook/Judul, Isi Promo Singkat, dan Ajakan Order (CTA)."
  ].join("\n");
}

function susunDraftLokal({ nama, target, keunggulan, gaya }) {
  return [
    `Hook: Lagi cari ${nama} yang pas buat sehari-hari?`,
    `Untuk siapa: Cocok untuk ${target || "keluarga & pelanggan sekitar"}.`,
    `Keunggulan: ${keunggulan || "kualitas terjaga dan siap kirim"}.`,
    `Gaya bahasa: ${gaya || "ramah & akrab"}.`,
    `CTA: Yuk pesan sekarang via WhatsApp, stok terbatas!`
  ].join("\n");
}

async function panggilGeminiPromo(promptText) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diatur di environment.");
  }

  const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: promptText }] }]
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error?.message || `Gemini HTTP ${res.status}`);
  }

  const teks =
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => part?.text || "")
      .join("")
      .trim() || "";

  if (!teks) {
    throw new Error("Respons Gemini kosong.");
  }
  return teks;
}

async function panggilOllamaPromo(promptText) {
  const baseUrl = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
  const model = process.env.OLLAMA_MODEL || "llama3.2";

  const res = await fetch(`${baseUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: promptText,
      stream: false
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Ollama HTTP ${res.status}`);
  }

  const teks = String(data?.response || "").trim();
  if (!teks) {
    throw new Error("Respons Ollama kosong.");
  }
  return teks;
}

app.post("/api/kreasi/naskah-promo", async (req, res) => {
  try {
    const nama = String(req.body?.nama || "").trim();
    const target = String(req.body?.target || "").trim();
    const keunggulan = String(req.body?.keunggulan || "").trim();
    const gaya = String(req.body?.gaya || "ramah & akrab").trim();
    const provider = String(req.body?.provider || "auto").trim();

    if (!nama) {
      return res.status(400).json({ ok: false, message: "Nama produk wajib diisi." });
    }

    const inputData = { nama, target, keunggulan, gaya };
    const promptText = susunPromptNaskahPromo(inputData);

    if (provider === "gemini") {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    }

    if (provider === "ollama") {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal", hasil });
    }

    try {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    } catch (errGemini) {
      try {
        const hasil = await panggilOllamaPromo(promptText);
        return res.json({
          ok: true,
          sumber: "Ollama Lokal (fallback)",
          hasil
        });
      } catch (errOllama) {
        return res.json({
          ok: true,
          sumber: "Draft Lokal (Gemini & Ollama belum aktif)",
          hasil: susunDraftLokal(inputData)
        });
      }
    }
  } catch (err) {
    console.error("POST /api/kreasi/naskah-promo error:", err);
    return res.status(500).json({
      ok: false,
      message: err.message || "Gagal membuat naskah promo."
    });
  }
});
// ==========================================
// KREASI STUDIO: NASKAH DRAMA / AD-SKIT UMKM
// ==========================================
function susunPromptNaskahDrama({ nama, jenisCerita, jumlahAdegan, durasiAdegan, tokoh, pesanUtama }) {
  const totalScene = Math.max(2, Math.min(8, Number(jumlahAdegan) || 3));
  const detikPerScene = Math.max(5, Math.min(20, Number(durasiAdegan) || 10));

  return [
    "Kamu adalah penulis naskah iklan drama pendek dan sketsa komedi UMKM lokal Indonesia.",
    `Buatkan naskah drama ${totalScene} adegan (masing-masing sekitar ${detikPerScene} detik).`,
    `Produk / Usaha: ${nama}`,
    `Jenis Cerita: ${jenisCerita || "iklan cerita warga sehari-hari"}`,
    `Tokoh: ${tokoh || "warga sekitar & penjual lokal"}`,
    `Pesan Utama / Solusi: ${pesanUtama || "produk membantu masalah sehari-hari dengan praktis"}`,
    "Untuk setiap adegan, tuliskan dengan rapi: Durasi, Visual/Aksi, Dialog/Narasi, dan Penutup/CTA di adegan terakhir."
  ].join("\n");
}

function susunDraftDramaLokal({ nama, jenisCerita, jumlahAdegan, durasiAdegan, tokoh, pesanUtama }) {
  const totalScene = Math.max(2, Math.min(6, Number(jumlahAdegan) || 3));
  const detikPerScene = Math.max(5, Math.min(20, Number(durasiAdegan) || 10));
  const pemeran = tokoh || "Warga & Pemilik Usaha";
  const inti = pesanUtama || `${nama} membantu kebutuhan sehari-hari secara praktis`;

  const baris = [
    `Judul Drama: ${nama} (${jenisCerita || "Iklan Cerita"})`,
    `Tokoh: ${pemeran}`,
    ""
  ];

  for (let i = 1; i <= totalScene; i++) {
    baris.push(`Adegan ${i} (${detikPerScene} detik):`);
    if (i === 1) {
      baris.push(`- Visual: ${pemeran} menghadapi masalah umum sebelum memakai ${nama}.`);
      baris.push(`- Dialog/Narasi: "Duh, kalau begini terus repot juga ya..."`);
    } else if (i < totalScene) {
      baris.push(`- Visual: Muncul ${nama} dan mulai digunakan (${inti}).`);
      baris.push(`- Dialog/Narasi: "Wah, ternyata jauh lebih praktis dan hasilnya kelihatan!"`);
    } else {
      baris.push(`- Visual: Senyum puas ${pemeran} sambil menunjukkan produk ${nama}.`);
      baris.push(`- CTA: "Yuk cobain ${nama} sekarang, hubungi kami via WhatsApp!"`);
    }
    baris.push("");
  }

  return baris.join("\n").trim();
}

app.post("/api/kreasi/naskah-drama", async (req, res) => {
  try {
    const nama = String(req.body?.nama || "").trim();
    const jenisCerita = String(req.body?.jenisCerita || "iklan cerita warga").trim();
    const jumlahAdegan = Number(req.body?.jumlahAdegan || 3);
    const durasiAdegan = Number(req.body?.durasiAdegan || 10);
    const tokoh = String(req.body?.tokoh || "").trim();
    const pesanUtama = String(req.body?.pesanUtama || "").trim();
    const provider = String(req.body?.provider || "auto").trim();

    if (!nama) {
      return res.status(400).json({ ok: false, message: "Nama produk/usaha wajib diisi." });
    }

    const inputData = { nama, jenisCerita, jumlahAdegan, durasiAdegan, tokoh, pesanUtama };
    const promptText = susunPromptNaskahDrama(inputData);

    if (provider === "gemini") {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    }

    if (provider === "ollama") {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal", hasil });
    }

    try {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    } catch (errGemini) {
      try {
        const hasil = await panggilOllamaPromo(promptText);
        return res.json({
          ok: true,
          sumber: "Ollama Lokal (fallback)",
          hasil
        });
      } catch (errOllama) {
        return res.json({
          ok: true,
          sumber: "Draft Lokal (Gemini & Ollama belum aktif)",
          hasil: susunDraftDramaLokal(inputData)
        });
      }
    }
  } catch (err) {
    console.error("POST /api/kreasi/naskah-drama error:", err);
    return res.status(500).json({
      ok: false,
      message: err.message || "Gagal membuat naskah drama."
    });
  }
});
// ==========================================
// KREASI STUDIO: ANIMASI, LAB MUSIK & ARSITEK
// ==========================================
app.post("/api/kreasi/naskah-animasi", async (req, res) => {
  try {
    const nama = String(req.body?.nama || "").trim();
    const gayaAnimasi = String(req.body?.gayaAnimasi || "animasi 2D ceria & ramah warga").trim();
    const jumlahScene = Math.max(2, Math.min(8, Number(req.body?.jumlahScene) || 3));
    const durasiScene = Math.max(5, Math.min(20, Number(req.body?.durasiScene) || 10));
    const pesanUtama = String(req.body?.pesanUtama || "").trim();
    const provider = String(req.body?.provider || "auto").trim();

    if (!nama) {
      return res.status(400).json({ ok: false, message: "Nama produk/usaha wajib diisi." });
    }

    const promptText = [
      "Kamu adalah creative director storyboard animasi promosi UMKM lokal Indonesia.",
      `Buatkan storyboard animasi ${jumlahScene} scene (masing-masing sekitar ${durasiScene} detik).`,
      `Produk / Usaha: ${nama}`,
      `Gaya Visual: ${gayaAnimasi}`,
      `Pesan Utama: ${pesanUtama || "membantu kebutuhan harian dengan praktis"}`,
      "Tuliskan per scene: Durasi, Prompt Visual / Gerakan Animasi, Teks Layar / VO, dan CTA di scene terakhir."
    ].join("\n");

    if (provider === "gemini") {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    }
    if (provider === "ollama") {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal", hasil });
    }

    try {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    } catch (_) {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal (fallback)", hasil });
    }
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Gagal membuat storyboard animasi." });
  }
});

app.post("/api/kreasi/musik", async (req, res) => {
  try {
    const judul = String(req.body?.judul || req.body?.nama || "").trim();
    const genre = String(req.body?.genre || "Jingle Ceria Catchy").trim();
    const suasana = String(req.body?.suasana || "Ceria & Mudah Diingat").trim();
    const pesanUtama = String(req.body?.pesanUtama || "").trim();
    const provider = String(req.body?.provider || "auto").trim();

    if (!judul) {
      return res.status(400).json({ ok: false, message: "Judul lagu atau nama usaha wajib diisi." });
    }

    const promptText = [
      "Kamu adalah songwriter & produser jingle/lagu untuk UMKM dan komunitas lokal Indonesia.",
      `Judul / Topik: ${judul}`,
      `Genre: ${genre}`,
      `Suasana / Tempo: ${suasana}`,
      `Pesan Inti: ${pesanUtama || "kualitas terpercaya dan bermanfaat bagi warga"}`,
      "Buatkan: Prompt Musik AI (Style/Tags), Verse, Chorus/Reff, dan Outro/CTA."
    ].join("\n");

    if (provider === "gemini") {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    }
    if (provider === "ollama") {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal", hasil });
    }

    try {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    } catch (_) {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal (fallback)", hasil });
    }
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Gagal membuat materi musik." });
  }
});

app.post("/api/kreasi/arsitek", async (req, res) => {
  try {
    const topik = String(req.body?.topik || req.body?.nama || "").trim();
    const target = String(req.body?.target || "warga sekitar & UMKM lokal").trim();
    const fokus = String(req.body?.fokus || "Rencana kampanye & konten siap eksekusi").trim();
    const provider = String(req.body?.provider || "auto").trim();

    if (!topik) {
      return res.status(400).json({ ok: false, message: "Topik atau ide wajib diisi." });
    }

    const promptText = [
      "Kamu adalah perancang sistem & konsep kreatif praktis untuk UMKM dan komunitas lokal Indonesia.",
      `Ide / Topik: ${topik}`,
      `Target Audiens: ${target}`,
      `Fokus: ${fokus}`,
      "Susun dengan jelas: Gagasan Inti, Prompt Master Siap Pakai, dan Langkah Eksekusi Cepat."
    ].join("\n");

    if (provider === "gemini") {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    }
    if (provider === "ollama") {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal", hasil });
    }

    try {
      const hasil = await panggilGeminiPromo(promptText);
      return res.json({ ok: true, sumber: "Gemini API", hasil });
    } catch (_) {
      const hasil = await panggilOllamaPromo(promptText);
      return res.json({ ok: true, sumber: "Ollama Lokal (fallback)", hasil });
    }
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Gagal menyusun cetak biru." });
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
// ==========================================
// CHAT LAYANAN PORTAL UMKM KECAMATAN LIMO
// ==========================================
async function tanganiChatLayanan(pesan) {
  const teks = String(pesan || "").trim();
  const rendah = teks.toLowerCase();

  if (rendah.includes("hari apa") || rendah.includes("tanggal berapa")) {
    const sekarang = new Date().toLocaleDateString("id-ID", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta"
    });
    return `Hari ini ${sekarang} (WIB).`;
  }

  if (rendah.includes("kelurahan") || rendah.includes("wilayah") || rendah.includes("limo")) {
    return "Portal & Marketplace UMKM melayani wilayah Kecamatan Limo (Kel. Limo, Meruyung, Grogol, dan Krukut). Anda bisa menyaring produk berdasarkan kelurahan atau kategori langsung di halaman Marketplace.";
  }

  if (rendah.includes("belanja") || rendah.includes("keranjang") || rendah.includes("toko") || rendah.includes("pin")) {
    return "Untuk belanja, pilih produk lalu klik Beli (WhatsApp) atau + Keranjang. Untuk mengelola stok/produk milik penjual, gunakan menu Kelola (Penjual) dengan PIN produk, atau gunakan fitur Reset PIN via WhatsApp jika lupa PIN.";
  }

  const promptLayanan = [
    "Kamu adalah asisten layanan informasi Portal UMKM Kecamatan Limo (Limo, Meruyung, Grogol, Krukut).",
    "Jawab dengan bahasa Indonesia yang jelas, ramah, singkat, dan membantu warga maupun pelaku UMKM.",
    `Pertanyaan pengguna: ${teks}`
  ].join("\n");

  if (typeof panggilGeminiPromo === "function") {
    try {
      const jawabGemini = await panggilGeminiPromo(promptLayanan);
      if (jawabGemini) return jawabGemini;
    } catch (_) {}
  }

  if (typeof panggilOllamaPromo === "function") {
    try {
      const jawabOllama = await panggilOllamaPromo(promptLayanan);
      if (jawabOllama) return jawabOllama;
    } catch (_) {}
  }

  return "Halo! Silakan tanyakan cara memakai portal, belanja di Marketplace, kelola produk & PIN, atau info wilayah Kecamatan Limo.";
}

app.post("/api/chat", async (req, res) => {
  try {
    const pesan = String(req.body?.message || req.body?.pesan || req.body?.prompt || "").trim();
    if (!pesan) {
      return res.status(400).json({ ok: false, message: "Pesan tidak boleh kosong." });
    }
    const balasan = await tanganiChatLayanan(pesan);
    return res.json({ ok: true, reply: balasan, jawaban: balasan, hasil: balasan });
  } catch (err) {
    return res.status(500).json({ ok: false, message: "Gagal memproses pesan chat layanan." });
  }
});
app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});