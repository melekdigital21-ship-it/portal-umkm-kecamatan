import fs from "fs";
import path from "path";
import crypto from "crypto";
import express from "express";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const HOST = "0.0.0.0";

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = path.join(__dirname, "data");
const LIMOSTORE_V2_FILE = path.join(DATA_DIR, "limostore-v2.json");

app.use(express.static(PUBLIC_DIR));

app.get("/", (req, res) => {
  const indexUtama = path.join(PUBLIC_DIR, "index.html");
  const berandaAlternatif = path.join(PUBLIC_DIR, "beranda.html");
  if (fs.existsSync(indexUtama)) {
    return res.sendFile(indexUtama);
  }
  if (fs.existsSync(berandaAlternatif)) {
    return res.sendFile(berandaAlternatif);
  }
  return res.status(200).send("Portal Digital UMKM Kecamatan Limo aktif.");
});

// === HELPER & RUTE LIMOSTORE V2 ===
function hashKunciV2(kunci) {
  const bersih = String(kunci || "").trim();
  if (!bersih) return "";
  return crypto.createHash("sha256").update(bersih).digest("hex");
}

function bacaLimostoreV2() {
  try {
    fs.mkdirSync(path.dirname(LIMOSTORE_V2_FILE), { recursive: true });
    if (!fs.existsSync(LIMOSTORE_V2_FILE)) {
      const awal = {
        produk: [
          {
            id: "sapircling-1l",
            nama: "SAPIRCling Sabun Cuci Piring Lerak Nanas (1 Liter)",
            harga: 20000,
            stok: 25,
            kelurahan: "Limo",
            kategori: "Kebutuhan Rumah Tangga",
            penjual: "SAPIRCling / Sahabat Pembersih Rumah Tangga",
            wa: "6281200000000",
            foto: "",
            deskripsi: "Sabun cuci piring ekstrak lerak alami aroma nanas, kesat dan lembut di tangan."
          },
          {
            id: "limo-klin-1l",
            nama: "Limo Klin Sabun Cuci Piring",
            harga: 18000,
            stok: 30,
            kelurahan: "Limo",
            kategori: "Kebutuhan Rumah Tangga",
            penjual: "Grup UMKM Limo-Depok",
            wa: "6281200000000",
            foto: "",
            deskripsi: "Sabun cuci piring produksi lokal Grup UMKM Limo-Depok (SP-PKRT 523276P08332)."
          },
          {
            id: "kembang-turi-naz",
            nama: "Galantin & Kembang Turi by Naz",
            harga: 25000,
            stok: 15,
            kelurahan: "Meruyung",
            kategori: "Kuliner & Snack",
            penjual: "Dapur Nazla Haevina Fitri",
            wa: "6281200000000",
            foto: "",
            deskripsi: "Kudapan tradisional buatan rumahan warga Meruyung, Kecamatan Limo."
          }
        ],
        pesanan: []
      };
      fs.writeFileSync(LIMOSTORE_V2_FILE, JSON.stringify(awal, null, 2), "utf8");
      return awal;
    }
    const parsed = JSON.parse(fs.readFileSync(LIMOSTORE_V2_FILE, "utf8"));
    return {
      produk: Array.isArray(parsed.produk) ? parsed.produk : [],
      pesanan: Array.isArray(parsed.pesanan) ? parsed.pesanan : []
    };
  } catch (err) {
    return { produk: [], pesanan: [] };
  }
}

function simpanLimostoreV2(dataObj) {
  fs.mkdirSync(path.dirname(LIMOSTORE_V2_FILE), { recursive: true });
  fs.writeFileSync(LIMOSTORE_V2_FILE, JSON.stringify(dataObj, null, 2), "utf8");
}

function produkAmanV2(item) {
  const { kunciHash, ...aman } = item || {};
  return { ...aman, terkunci: Boolean(kunciHash) };
}

app.get("/api/limostore-v2/data", (req, res) => {
  const data = bacaLimostoreV2();
  res.json({
    ok: true,
    produk: (data.produk || []).map(produkAmanV2),
    pesanan: data.pesanan || []
  });
});

app.post("/api/limostore-v2/produk", (req, res) => {
  try {
    const data = bacaLimostoreV2();
    const {
      nama,
      harga,
      stok,
      kelurahan = "Limo",
      kategori = "Kebutuhan Rumah Tangga",
      penjual,
      wa,
      foto = "",
      deskripsi = "",
      kunciToko = ""
    } = req.body || {};

    if (!String(nama || "").trim() || Number(harga) <= 0 || !String(penjual || "").trim()) {
      return res.status(400).json({ ok: false, error: "Nama produk, harga, dan nama penjual wajib diisi." });
    }
    if (String(kunciToko || "").trim().length < 4) {
      return res.status(400).json({ ok: false, error: "Kunci khusus toko minimal 4 karakter." });
    }

    const produkBaru = {
      id: "prd-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
      nama: String(nama).trim(),
      harga: Number(harga),
      stok: Math.max(0, Number(stok || 0)),
      kelurahan,
      kategori,
      penjual: String(penjual).trim(),
      wa: String(wa || "6281200000000").replace(/[^0-9]/g, "") || "6281200000000",
      foto: typeof foto === "string" ? foto : "",
      deskripsi: String(deskripsi || "").trim(),
      kunciHash: hashKunciV2(kunciToko)
    };

    data.produk = [produkBaru, ...(data.produk || [])];
    simpanLimostoreV2(data);

    return res.status(201).json({
      ok: true,
      produk: data.produk.map(produkAmanV2)
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/limostore-v2/aksi", (req, res) => {
  try {
    const { id, aksi, kunciToko = "", ubahStok = 0, dataUpdate = {} } = req.body || {};
    const data = bacaLimostoreV2();
    const idx = (data.produk || []).findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const target = data.produk[idx];
    if (target.kunciHash && target.kunciHash !== hashKunciV2(kunciToko)) {
      return res.status(403).json({
        ok: false,
        error: "Kunci khusus toko salah! Produk toko lain terlindungi."
      });
    }

    if (aksi === "hapus") {
      data.produk.splice(idx, 1);
    } else if (aksi === "stok") {
      target.stok = Math.max(0, Number(target.stok || 0) + Number(ubahStok || 0));
    } else if (aksi === "edit") {
      data.produk[idx] = {
        ...target,
        nama: String(dataUpdate.nama || target.nama).trim(),
        harga: Number(dataUpdate.harga ?? target.harga),
        stok: Math.max(0, Number(dataUpdate.stok ?? target.stok)),
        kelurahan: dataUpdate.kelurahan || target.kelurahan,
        kategori: dataUpdate.kategori || target.kategori,
        penjual: String(dataUpdate.penjual || target.penjual).trim(),
        wa: String(dataUpdate.wa || target.wa).replace(/[^0-9]/g, "") || target.wa,
        foto: typeof dataUpdate.foto === "string" && dataUpdate.foto ? dataUpdate.foto : target.foto,
        deskripsi: String(dataUpdate.deskripsi ?? target.deskripsi).trim()
      };
    } else {
      return res.status(400).json({ ok: false, error: "Aksi tidak dikenali." });
    }

    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      produk: data.produk.map(produkAmanV2)
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/limostore-v2/pesanan", (req, res) => {
  try {
    const { itemKeranjang = [], pembeli, alamat, catatan = "" } = req.body || {};
    const data = bacaLimostoreV2();
    let total = 0;
    const baris = [];

    for (const item of itemKeranjang) {
      const prod = (data.produk || []).find((p) => p.id === item.id);
      if (!prod) continue;
      const qty = Math.min(Number(prod.stok || 0), Math.max(1, Number(item.qty || 1)));
      if (qty <= 0) continue;
      prod.stok = Math.max(0, Number(prod.stok || 0) - qty);
      const sub = Number(prod.harga || 0) * qty;
      total += sub;
      baris.push(`- ${prod.nama} (${qty}x) = Rp${sub.toLocaleString("id-ID")}`);
    }

    const pesananBaru = {
      id: "ORD-" + Date.now(),
      tanggal: new Date().toLocaleString("id-ID"),
      pembeli,
      alamat,
      catatan,
      total,
      ringkasan: baris.join("; ")
    };

    data.pesanan = [pesananBaru, ...(data.pesanan || [])];
    simpanLimostoreV2(data);

    return res.json({
      ok: true,
      produk: (data.produk || []).map(produkAmanV2),
      pesanan: data.pesanan
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// === RUTE ARSITEK KEAJAIBAN (GEMINI AI) ===
app.post("/api/arsitek-keajaiban/ide", async (req, res) => {
  try {
    const { prompt, apiKey, model = "gemini-2.5-flash" } = req.body || {};
    const kunciApi = String(apiKey || process.env.GEMINI_API_KEY || "").trim();
    if (!kunciApi) {
      return res.status(400).json({
        ok: false,
        error: "API key Gemini belum diisi atau belum diatur di environment server."
      });
    }
    if (!String(prompt || "").trim()) {
      return res.status(400).json({ ok: false, error: "Prompt ide tidak boleh kosong." });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(kunciApi)}`;
    const responGemini = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: String(prompt).trim() }] }]
      })
    });

    const dataGemini = await responGemini.json().catch(() => ({}));
    if (!responGemini.ok) {
      return res.status(responGemini.status).json({
        ok: false,
        error: dataGemini?.error?.message || "Gagal memanggil Gemini API."
      });
    }

    const teksHasil =
      dataGemini?.candidates?.[0]?.content?.parts
        ?.map((p) => p?.text || "")
        .join("")
        .trim() || "";

    return res.json({ ok: true, hasil: teksHasil, model });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});
// === PEMULIHAN PIN TOKO VIA KODE VERIFIKASI WA PENJUAL ===
const kodeResetPinMap = new Map();

function normalisasiWaReset(nomor) {
  let bersih = String(nomor || "").replace(/[^0-9]/g, "");
  if (bersih.startsWith("0")) bersih = "62" + bersih.slice(1);
  return bersih;
}

// 1. Minta kode pemulihan & siapkan tautan WA ke nomor penjual terdaftar
app.post("/api/limostore-v2/minta-kode-reset", (req, res) => {
  try {
    const { id, waKonfirmasi = "" } = req.body || {};
    const data = bacaLimostoreV2();
    const produk = (data.produk || []).find((p) => p.id === id);

    if (!produk) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const waTerdaftar = normalisasiWaReset(produk.wa);
    const waInput = normalisasiWaReset(waKonfirmasi);

    if (waInput && waTerdaftar && waInput !== waTerdaftar) {
      return res.status(403).json({
        ok: false,
        error: "Nomor WA tidak cocok dengan nomor WA penjual yang terdaftar pada produk ini."
      });
    }

    const kodeOtp = String(Math.floor(100000 + Math.random() * 900000));
    const kedaluwarsa = Date.now() + 10 * 60 * 1000; // berlaku 10 menit
    kodeResetPinMap.set(id, { kodeOtp, kedaluwarsa });

    const teksWa = encodeURIComponent(
      `Halo ${produk.penjual || "Penjual LimoStore"}, permintaan reset PIN toko untuk produk "${produk.nama}" (ID: ${produk.id}).\nKode Pemulihan PIN Anda: *${kodeOtp}* (berlaku 10 menit).`
    );
    const linkWa = `https://wa.me/${waTerdaftar || "6281200000000"}?text=${teksWa}`;

    return res.json({
      ok: true,
      pesan: "Kode pemulihan siap dikirim ke WA penjual terdaftar.",
      linkWa,
      kodeOtp // ditampilkan di layar agar mudah disalin/dikirim lewat WA
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// 2. Verifikasi kode & pasang PIN baru
app.post("/api/limostore-v2/konfirmasi-reset-pin", (req, res) => {
  try {
    const { id, kodeOtp = "", kunciBaru = "" } = req.body || {};
    const pinBaruBersih = String(kunciBaru || "").trim();
    const kodeBersih = String(kodeOtp || "").trim();

    if (pinBaruBersih.length < 4) {
      return res.status(400).json({ ok: false, error: "PIN / Kunci baru minimal 4 karakter." });
    }

    const catatan = kodeResetPinMap.get(id);
    if (!catatan || Date.now() > catatan.kedaluwarsa) {
      kodeResetPinMap.delete(id);
      return res.status(400).json({ ok: false, error: "Kode pemulihan sudah kedaluwarsa atau belum diminta." });
    }

    if (kodeBersih !== catatan.kodeOtp) {
      return res.status(403).json({ ok: false, error: "Kode pemulihan tidak sesuai." });
    }

    const data = bacaLimostoreV2();
    const idx = (data.produk || []).findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    data.produk[idx] = {
      ...data.produk[idx],
      kunciHash: hashKunciV2(pinBaruBersih)
    };
    simpanLimostoreV2(data);
    kodeResetPinMap.delete(id);

    return res.json({
      ok: true,
      pesan: "PIN toko berhasil diperbarui!",
      produk: (data.produk || []).map(produkAmanV2)
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});
const PHP_LIMOSTORE_API_URL = String(process.env.PHP_LIMOSTORE_API_URL || "").trim();
const PHP_LIMOSTORE_BRIDGE_TOKEN = String(process.env.PHP_LIMOSTORE_BRIDGE_TOKEN || "LIMO-BRIDGE-2026").trim();

async function panggilPhpLimostore(payload = null) {
  if (!PHP_LIMOSTORE_API_URL) return null;
  const opsi = payload
    ? {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Bridge-Token": PHP_LIMOSTORE_BRIDGE_TOKEN
        },
        body: JSON.stringify(payload)
      }
    : {
        method: "GET",
        headers: {
          "X-Bridge-Token": PHP_LIMOSTORE_BRIDGE_TOKEN
        }
      };

  const resp = await fetch(PHP_LIMOSTORE_API_URL, opsi);
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json.ok || !json.data) {
    throw new Error(json.error || "Gagal sinkronisasi ke PHP/MySQL.");
  }
  return json.data;
}

async function muatDataLimostore() {
  if (PHP_LIMOSTORE_API_URL) {
    return await panggilPhpLimostore(null);
  }
  return bacaLimostoreV2();
}
app.get("/api/limostore-v2/data", async (req, res) => {
  try {
    const data = await muatDataLimostore();
    return res.json({
      ok: true,
      produk: (data.produk || []).map(produkAmanV2),
      pesanan: data.pesanan || []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/limostore-v2/produk", async (req, res) => {
  try {
    const {
      nama,
      harga,
      stok,
      kelurahan = "Limo",
      kategori = "Kebutuhan Rumah Tangga",
      penjual,
      wa = "6281200000000",
      foto = "",
      deskripsi = "",
      kunciToko = ""
    } = req.body || {};

    if (!String(nama || "").trim() || !String(penjual || "").trim()) {
      return res.status(400).json({ ok: false, error: "Nama produk dan nama penjual wajib diisi." });
    }

    const pinBersih = String(kunciToko || "").trim();
    const produkBaru = {
      id: `${slugifyV2(nama)}-${Date.now().toString(36)}`,
      nama: String(nama).trim(),
      harga: Math.max(0, Number(harga) || 0),
      stok: Math.max(0, Number(stok) || 0),
      kelurahan: String(kelurahan).trim() || "Limo",
      kategori: String(kategori).trim() || "Kebutuhan Rumah Tangga",
      penjual: String(penjual).trim(),
      wa: String(wa).trim() || "6281200000000",
      foto: String(foto || "").trim(),
      deskripsi: String(deskripsi || "").trim(),
      kunciHash: pinBersih ? hashKunciV2(pinBersih) : ""
    };

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({ aksi: "tambah_produk", produk: produkBaru });
      return res.json({
        ok: true,
        produk: (dataBaru.produk || []).map(produkAmanV2),
        pesanan: dataBaru.pesanan || []
      });
    }

    const data = bacaLimostoreV2();
    data.produk = [produkBaru, ...(data.produk || [])];
    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      produk: data.produk.map(produkAmanV2),
      pesanan: data.pesanan || []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.put("/api/limostore-v2/produk/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { kunciToko = "", ...patch } = req.body || {};
    const data = await muatDataLimostore();
    const idx = (data.produk || []).findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const existing = data.produk[idx];
    if (!cocokkanKunciV2(existing, kunciToko)) {
      return res.status(403).json({
        ok: false,
        error: "PIN / Kunci Khusus Toko salah. Produk ini terkunci oleh pemilik toko."
      });
    }

    const updated = {
      ...existing,
      ...(patch.nama !== undefined ? { nama: String(patch.nama).trim() } : {}),
      ...(patch.harga !== undefined ? { harga: Math.max(0, Number(patch.harga) || 0) } : {}),
      ...(patch.stok !== undefined ? { stok: Math.max(0, Number(patch.stok) || 0) } : {}),
      ...(patch.kelurahan !== undefined ? { kelurahan: String(patch.kelurahan).trim() } : {}),
      ...(patch.kategori !== undefined ? { kategori: String(patch.kategori).trim() } : {}),
      ...(patch.penjual !== undefined ? { penjual: String(patch.penjual).trim() } : {}),
      ...(patch.wa !== undefined ? { wa: String(patch.wa).trim() } : {}),
      ...(patch.foto !== undefined ? { foto: String(patch.foto).trim() } : {}),
      ...(patch.deskripsi !== undefined ? { deskripsi: String(patch.deskripsi).trim() } : {})
    };

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({ aksi: "update_produk", produk: updated });
      return res.json({
        ok: true,
        produk: (dataBaru.produk || []).map(produkAmanV2),
        pesanan: dataBaru.pesanan || []
      });
    }

    data.produk[idx] = updated;
    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      produk: data.produk.map(produkAmanV2),
      pesanan: data.pesanan || []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete("/api/limostore-v2/produk/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const kunciToko = req.body?.kunciToko ?? req.headers["x-kunci-toko"] ?? "";
    const data = await muatDataLimostore();
    const target = (data.produk || []).find((p) => p.id === id);
    if (!target) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    if (!cocokkanKunciV2(target, kunciToko)) {
      return res.status(403).json({
        ok: false,
        error: "PIN / Kunci Khusus Toko salah. Produk tidak bisa dihapus."
      });
    }

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({ aksi: "hapus_produk", id });
      return res.json({
        ok: true,
        produk: (dataBaru.produk || []).map(produkAmanV2),
        pesanan: dataBaru.pesanan || []
      });
    }

    data.produk = (data.produk || []).filter((p) => p.id !== id);
    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      produk: data.produk.map(produkAmanV2),
      pesanan: data.pesanan || []
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/limostore-v2/pesanan", async (req, res) => {
  try {
    const { pembeli, alamat, catatan = "", items = [], total = 0, ringkasan = "" } = req.body || {};
    if (!String(pembeli || "").trim() || !String(alamat || "").trim()) {
      return res.status(400).json({ ok: false, error: "Nama pembeli dan alamat wajib diisi." });
    }

    const data = await muatDataLimostore();
    const stokUpdate = [];

    for (const item of items) {
      const idx = (data.produk || []).findIndex((p) => p.id === item.id);
      if (idx !== -1) {
        const sisa = Math.max(0, (Number(data.produk[idx].stok) || 0) - (Number(item.qty) || 0));
        data.produk[idx].stok = sisa;
        stokUpdate.push({ id: data.produk[idx].id, stok: sisa });
      }
    }

    const pesananBaru = {
      id: `ORD-${Date.now().toString().slice(-6)}`,
      tanggal: new Date().toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }),
      pembeli: String(pembeli).trim(),
      alamat: String(alamat).trim(),
      catatan: String(catatan || "").trim(),
      total: Math.max(0, Number(total) || 0),
      ringkasan: String(ringkasan || "").trim()
    };

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({
        aksi: "simpan_pesanan",
        pesanan: pesananBaru,
        stokUpdate
      });
      return res.json({
        ok: true,
        pesananItem: pesananBaru,
        produk: (dataBaru.produk || []).map(produkAmanV2),
        pesanan: dataBaru.pesanan || []
      });
    }

    data.pesanan = [pesananBaru, ...(data.pesanan || [])];
    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      pesananItem: pesananBaru,
      produk: data.produk.map(produkAmanV2),
      pesanan: data.pesanan
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

app.post("/api/limostore-v2/konfirmasi-reset-pin", async (req, res) => {
  try {
    const { id, kodeOtp = "", kunciBaru = "" } = req.body || {};
    const pinBaruBersih = String(kunciBaru || "").trim();
    const kodeBersih = String(kodeOtp || "").trim();

    if (pinBaruBersih.length < 4) {
      return res.status(400).json({ ok: false, error: "PIN / Kunci baru minimal 4 karakter." });
    }

    const catatan = kodeResetPinMap.get(id);
    if (!catatan || Date.now() > catatan.kedaluwarsa) {
      kodeResetPinMap.delete(id);
      return res.status(400).json({ ok: false, error: "Kode pemulihan sudah kedaluwarsa atau belum diminta." });
    }

    if (kodeBersih !== catatan.kodeOtp) {
      return res.status(403).json({ ok: false, error: "Kode pemulihan tidak sesuai." });
    }

    const data = await muatDataLimostore();
    const idx = (data.produk || []).findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const produkDiperbarui = {
      ...data.produk[idx],
      kunciHash: hashKunciV2(pinBaruBersih)
    };
    kodeResetPinMap.delete(id);

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({ aksi: "update_produk", produk: produkDiperbarui });
      return res.json({
        ok: true,
        pesan: "PIN toko berhasil diperbarui!",
        produk: (dataBaru.produk || []).map(produkAmanV2)
      });
    }

    data.produk[idx] = produkDiperbarui;
    simpanLimostoreV2(data);
    return res.json({
      ok: true,
      pesan: "PIN toko berhasil diperbarui!",
      produk: (data.produk || []).map(produkAmanV2)
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});
app.listen(PORT, HOST, () => {
  console.log(`Server Portal UMKM Kecamatan Limo berjalan di http://${HOST}:${PORT}`);
});