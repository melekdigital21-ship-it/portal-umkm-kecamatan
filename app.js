import fs from "fs";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

const TEXT_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash",
];

app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "public")));

function resolveApiKey(req) {
  const headerKey = req.headers["x-goog-api-key"] || req.headers["x-api-key"] || "";
  const bodyKey = req.body && req.body.apiKey ? String(req.body.apiKey).trim() : "";
  const envKey = process.env.GEMINI_API_KEY ? String(process.env.GEMINI_API_KEY).trim() : "";
  return String(headerKey).trim() || bodyKey || envKey;
}

app.get("/api/status", (req, res) => {
  const hasEnvKey = Boolean(process.env.GEMINI_API_KEY && String(process.env.GEMINI_API_KEY).trim());
  res.json({
    ok: true,
    serverApiKeyActive: hasEnvKey,
  });
});

app.post("/api/generate", async (req, res) => {
  try {
    const apiKey = resolveApiKey(req);
    if (!apiKey) {
      return res.status(400).json({
        error: "GEMINI_API_KEY belum tersedia di server Railway maupun diinput.",
      });
    }

    const prompt = req.body && req.body.prompt ? String(req.body.prompt).trim() : "";
    if (!prompt) {
      return res.status(400).json({
        error: "Prompt tidak boleh kosong.",
      });
    }

    let lastError = "Gagal memanggil Gemini API.";

    for (const model of TEXT_MODELS) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok) {
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((part) => part.text || "")
            .join("")
            .trim() || "";

        return res.json({
          ok: true,
          model,
          text,
        });
      }

      lastError = data?.error?.message || `HTTP ${response.status} dari model ${model}`;
    }

    return res.status(502).json({
      ok: false,
      error: lastError,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err?.message || "Terjadi kesalahan pada server.",
    });
  }
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});


app.use(express.json({ limit: "6mb" }));

const DATA_DIR = path.join(__dirname, "data");
const PRODUK_FILE = path.join(DATA_DIR, "marketplace-limo.json");

const produkBawaan = [
  {
    id: "limo-1",
    kelurahan: "Limo",
    kategori: "Kebersihan & Botani",
    namaProduk: "Sabun Cuci Piring Lerak Segar",
    namaToko: "UMKM Limo Bersih",
    harga: 15000,
    wa: "6283811782111",
    deskripsi: "Bersih kesat angkat minyak harian, aroma segar, ramah untuk keluarga sekitar Kelurahan Limo.",
    foto: ""
  },
  {
    id: "meruyung-1",
    kelurahan: "Meruyung",
    kategori: "Kuliner & Minuman",
    namaProduk: "Bubur Sumsum & Jajanan Segar",
    namaToko: "Dapur Meruyung",
    harga: 12000,
    wa: "6281200000002",
    deskripsi: "Dibuat segar setiap hari di wilayah Meruyung, tekstur lembut dan rasa pas di lidah.",
    foto: ""
  },
  {
    id: "grogol-1",
    kelurahan: "Grogol",
    kategori: "Kuliner & Minuman",
    namaProduk: "Sambal Rumahan & Lauk Siap Santap",
    namaToko: "Warung Grogol",
    harga: 22000,
    wa: "6281200000003",
    deskripsi: "Racikan bumbu rumahan khas Grogol, cocok jadi teman makan harian di rumah.",
    foto: ""
  },
  {
    id: "krukut-1",
    kelurahan: "Krukut",
    kategori: "Jasa & Kebutuhan Harian",
    namaProduk: "Paket Kebutuhan Harian Keluarga Krukut",
    namaToko: "Mitra Krukut Mandiri",
    harga: 35000,
    wa: "6281200000004",
    deskripsi: "Paket hemat kebutuhan rumah tangga dan minuman segar area Krukut dan sekitarnya.",
    foto: ""
  }
];

function bacaProdukServer() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(PRODUK_FILE)) {
      fs.writeFileSync(PRODUK_FILE, JSON.stringify(produkBawaan, null, 2), "utf8");
      return produkBawaan.slice();
    }
    const raw = fs.readFileSync(PRODUK_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : produkBawaan.slice();
  } catch (_) {
    return produkBawaan.slice();
  }
}

function tulisProdukServer(daftar) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(PRODUK_FILE, JSON.stringify(daftar, null, 2), "utf8");
}

app.get("/api/marketplace-produk", (req, res) => {
  res.json({ produk: bacaProdukServer() });
});

app.post("/api/marketplace-produk", (req, res) => {
  const body = req.body || {};
  const namaProduk = String(body.namaProduk || "").trim();
  if (!namaProduk) {
    return res.status(400).json({ error: "Nama produk wajib diisi." });
  }

  const produkBaru = {
    id: String(body.id || "umkm-" + Date.now()),
    kelurahan: String(body.kelurahan || "Limo").trim(),
    kategori: String(body.kategori || "Kuliner & Minuman").trim(),
    namaProduk,
    namaToko: String(body.namaToko || "UMKM Kecamatan Limo").trim(),
    harga: Math.max(0, Number(body.harga || 0)),
    wa: String(body.wa || "6281200000001").replace(/\D/g, ""),
    deskripsi: String(body.deskripsi || "Produk lokal Kecamatan Limo.").trim(),
    foto: typeof body.foto === "string" ? body.foto : ""
  };

  const daftar = bacaProdukServer();
  daftar.unshift(produkBaru);
  tulisProdukServer(daftar);

  res.status(201).json({ produk: produkBaru, semuaProduk: daftar });
});
const MARKETPLACE_FILE = path.resolve("data/marketplace-limo.json");

const PRODUK_BAWAAN_LIMO = [
  {
    id: "limo-1",
    kelurahan: "Limo",
    kategori: "Kebersihan & Botani",
    namaProduk: "Sabun Cuci Piring Lerak Segar",
    namaToko: "UMKM Limo Bersih",
    harga: 15000,
    wa: "628120000001",
    deskripsi: "Bersih kesat angkat minyak harian, ramah lingkungan untuk rumah tangga.",
    foto: ""
  },
  {
    id: "limo-2",
    kelurahan: "Limo",
    kategori: "Kebersihan & Botani",
    namaProduk: "sabun lerak botol praktis 500 ml",
    namaToko: "SAPIRCling Limo",
    harga: 18000,
    wa: "628120000002",
    deskripsi: "Kemasan botol 500 ml praktis untuk cuci piring dan perlengkapan dapur.",
    foto: ""
  }
];

function bacaProdukMarketplace() {
  try {
    if (!fs.existsSync(MARKETPLACE_FILE)) {
      fs.mkdirSync(path.dirname(MARKETPLACE_FILE), { recursive: true });
      fs.writeFileSync(MARKETPLACE_FILE, JSON.stringify(PRODUK_BAWAAN_LIMO, null, 2), "utf8");
      return [...PRODUK_BAWAAN_LIMO];
    }
    const raw = fs.readFileSync(MARKETPLACE_FILE, "utf8").trim();
    if (!raw) return [...PRODUK_BAWAAN_LIMO];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length ? parsed : [...PRODUK_BAWAAN_LIMO];
  } catch (err) {
    console.error("Gagal membaca data marketplace:", err);
    return [...PRODUK_BAWAAN_LIMO];
  }
}

function simpanProdukMarketplace(daftar) {
  fs.mkdirSync(path.dirname(MARKETPLACE_FILE), { recursive: true });
  fs.writeFileSync(MARKETPLACE_FILE, JSON.stringify(daftar, null, 2), "utf8");
}

app.get("/api/marketplace-produk", (req, res) => {
  const produk = bacaProdukMarketplace();
  res.json({ ok: true, produk, data: produk });
});

app.post("/api/marketplace-produk", (req, res) => {
  const body = req.body || {};
  const namaProduk = String(body.namaProduk || "").trim();
  const namaToko = String(body.namaToko || "").trim();

  if (!namaProduk || !namaToko) {
    return res.status(400).json({
      ok: false,
      error: "Nama produk dan nama usaha/penjual wajib diisi."
    });
  }

  const produkBaru = {
    id: String(body.id || `limo-${Date.now()}`),
    kelurahan: String(body.kelurahan || "Limo").trim(),
    kategori: String(body.kategori || "Kuliner & Minuman").trim(),
    namaProduk,
    namaToko,
    harga: Number(body.harga) || 0,
    wa: String(body.wa || "").replace(/\D/g, ""),
    deskripsi: String(body.deskripsi || "").trim(),
    foto: String(body.foto || "").trim()
  };

  const daftar = bacaProdukMarketplace();
  daftar.unshift(produkBaru);
  simpanProdukMarketplace(daftar);

  return res.status(201).json({
    ok: true,
    produk: produkBaru,
    data: daftar
  });
});
app.get("/api/pengumuman", (req, res) => {
  try {
    const f = path.join(DATA_DIR, "pengumuman.json");
    res.json(JSON.parse(fs.readFileSync(f, "utf8")));
  } catch (e) {
    res.json([]);
  }
});
app.post('/api/arsitek-keajaiban/ide', async (req, res) => {
  try {
    const {
      benda = '',
      kelurahan = 'Kecamatan Limo',
      keahlian = '',
      tujuan = 'Kolaborasi produk & peluang usaha lokal'
    } = req.body || {};

    if (!benda.trim()) {
      return res.status(400).json({
        ok: false,
        error: 'Mohon isi nama benda, bahan, atau potensi awal terlebih dahulu.'
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({
        ok: false,
        error: 'GEMINI_API_KEY belum terpasang di server (.env / Railway).'
      });
    }

    const prompt = `Kamu adalah fasilitator inovasi UMKM Kecamatan Limo (Kelurahan Limo, Meruyung, Grogol, dan Krukut), Kota Depok dengan prinsip "Satu Benda. Banyak Kemampuan. Keajaiban Bersama."
Rancang gagasan kolaborasi konkret dan membumi untuk pelaku UMKM pemula berdasarkan data berikut:
- Benda / Bahan / Potensi Utama: ${benda}
- Kelurahan: ${kelurahan}
- Keahlian / Aset yang Dimiliki: ${keahlian || 'Belum disebutkan'}
- Tujuan Kolaborasi: ${tujuan}

Susun jawaban dalam Bahasa Indonesia yang hangat, praktis, dan langsung bisa dipraktikkan dengan format rapi:
1. **3 Gagasan Produk / Layanan Turunan** (nama ide, cara mengolah/menggabungkan, dan nilai jualnya)
2. **Mitra Kolaborasi yang Dibutuhkan di Limo** (jenis pelaku usaha/tetangga yang bisa diajak bergabung & pembagian perannya)
3. **Langkah Aksi 7 Hari Pertama** (3 langkah sederhana untuk mulai uji coba dari rumah tanpa modal besar)
4. **Ide Kalimat Promosi Singkat (Hook & CTA)** untuk status WhatsApp atau konten Kreasi AI Studio.`;

    const modelList = [
      'gemini-2.5-flash',
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite'
    ];

    let hasilTeks = '';
    let errorTerakhir = null;

    for (const modelName of modelList) {
      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.75,
                maxOutputTokens: 1200
              }
            })
          }
        );

        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error?.message || `HTTP ${response.status}`);
        }

        hasilTeks = data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || '')
          .join('\n')
          .trim();

        if (hasilTeks) break;
      } catch (err) {
        errorTerakhir = err;
      }
    }

    if (!hasilTeks) {
      return res.status(502).json({
        ok: false,
        error: `Gagal terhubung ke Gemini AI: ${errorTerakhir?.message || 'Tidak ada respons'}`
      });
    }

    return res.json({
      ok: true,
      hasil: hasilTeks
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || 'Terjadi kesalahan pada server Arsitek Keajaiban.'
    });
  }
});
// === ENDPOINT LIMOSTORE (TANPA BENTROK VARIABEL LAMA) ===
const LIMOSTORE_FILE = path.join(DATA_DIR, 'limostore-data.json');

function bacaDataLimostore() {
  try {
    if (!fs.existsSync(LIMOSTORE_FILE)) {
      const awal = {
        produk: [
          {
            id: 'sapircling-1l',
            nama: 'SAPIRCling Sabun Cuci Piring Lerak Nanas (1 Liter)',
            harga: 20000,
            stok: 25,
            kelurahan: 'Limo',
            kategori: 'Kebutuhan Rumah Tangga',
            penjual: 'SAPIRCling / Sahabat Pembersih Rumah Tangga',
            wa: '6281200000000',
            foto: '',
            deskripsi: 'Sabun cuci piring ekstrak lerak alami aroma nanas, kesat dan lembut di tangan.'
          },
          {
            id: 'limo-klin-1l',
            nama: 'Limo Klin Sabun Cuci Piring',
            harga: 18000,
            stok: 30,
            kelurahan: 'Limo',
            kategori: 'Kebutuhan Rumah Tangga',
            penjual: 'Grup UMKM Limo-Depok',
            wa: '6281200000000',
            foto: '',
            deskripsi: 'Sabun cuci piring produksi lokal Grup UMKM Limo-Depok (SP-PKRT 523276P08332).'
          },
          {
            id: 'kembang-turi-naz',
            nama: 'Galantin & Kembang Turi by Naz',
            harga: 25000,
            stok: 15,
            kelurahan: 'Meruyung',
            kategori: 'Kuliner & Snack',
            penjual: 'Dapur Nazla Haevina Fitri',
            wa: '6281200000000',
            foto: '',
            deskripsi: 'Kudapan tradisional buatan rumahan warga Meruyung, Kecamatan Limo.'
          }
        ],
        pesanan: []
      };
      fs.writeFileSync(LIMOSTORE_FILE, JSON.stringify(awal, null, 2), 'utf8');
      return awal;
    }
    const parsed = JSON.parse(fs.readFileSync(LIMOSTORE_FILE, 'utf8'));
    return {
      produk: Array.isArray(parsed.produk) ? parsed.produk : [],
      pesanan: Array.isArray(parsed.pesanan) ? parsed.pesanan : []
    };
  } catch (err) {
    return { produk: [], pesanan: [] };
  }
}

app.get('/api/marketplace/data', (req, res) => {
  res.json({ ok: true, ...bacaDataLimostore() });
});

app.post('/api/marketplace/simpan', (req, res) => {
  try {
    const sekarang = bacaDataLimostore();
    const { produk, pesanan } = req.body || {};
    const terbaru = {
      produk: Array.isArray(produk) ? produk : sekarang.produk,
      pesanan: Array.isArray(pesanan) ? pesanan : sekarang.pesanan
    };
    fs.writeFileSync(LIMOSTORE_FILE, JSON.stringify(terbaru, null, 2), 'utf8');
    res.json({ ok: true, ...terbaru });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});
app.listen(PORT, () => {
  console.log(`Server berjalan di http://localhost:${PORT}`);
});