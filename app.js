import express from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);
const HOST = "0.0.0.0";

const DATA_DIR = path.join(__dirname, "data");
const LIMOSTORE_V2_FILE = path.join(DATA_DIR, "limostore-v2.json");

const PHP_LIMOSTORE_API_URL = String(process.env.PHP_LIMOSTORE_API_URL || "").trim();
const PHP_LIMOSTORE_BRIDGE_TOKEN = String(
  process.env.PHP_LIMOSTORE_BRIDGE_TOKEN || "LIMO-BRIDGE-2026"
).trim();

app.use(express.json({ limit: "15mb" }));
app.use(express.urlencoded({ extended: true, limit: "15mb" }));
app.use(express.static(path.join(__dirname, "public")));

function slugifyV2(teks = "") {
  return (
    String(teks || "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "produk-umkm"
  );
}

function hashKunciV2(kunci = "") {
  return crypto.createHash("sha256").update(String(kunci)).digest("hex");
}

function cocokkanKunciV2(produk, kunciInput = "") {
  const hashSimpan = String(produk?.kunciHash || "").trim();
  if (!hashSimpan) return true;
  const bersih = String(kunciInput || "").trim();
  if (!bersih) return false;
  return hashKunciV2(bersih) === hashSimpan;
}

function produkAmanV2(p = {}) {
  const { kunciHash, ...sisa } = p;
  return {
    ...sisa,
    terkunci: Boolean(String(kunciHash || "").trim())
  };
}

function dataAwalLimostoreV2() {
  return {
    produk: [],
    pesanan: []
  };
}

function bacaLimostoreV2() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(LIMOSTORE_V2_FILE)) {
      const awal = dataAwalLimostoreV2();
      fs.writeFileSync(LIMOSTORE_V2_FILE, JSON.stringify(awal, null, 2), "utf8");
      return awal;
    }
    const mentah = fs.readFileSync(LIMOSTORE_V2_FILE, "utf8");
    const parsed = JSON.parse(mentah);
    return {
      produk: Array.isArray(parsed.produk) ? parsed.produk : [],
      pesanan: Array.isArray(parsed.pesanan) ? parsed.pesanan : []
    };
  } catch (err) {
    console.error("Gagal membaca limostore-v2.json:", err.message);
    return dataAwalLimostoreV2();
  }
}

function simpanLimostoreV2(data) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(LIMOSTORE_V2_FILE, JSON.stringify(data, null, 2), "utf8");
}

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
  return {
    produk: Array.isArray(json.data.produk) ? json.data.produk : [],
    pesanan: Array.isArray(json.data.pesanan) ? json.data.pesanan : []
  };
}

async function muatDataLimostore() {
  if (PHP_LIMOSTORE_API_URL) {
    return await panggilPhpLimostore(null);
  }
  return bacaLimostoreV2();
}

function normalisasiWaReset(nomor = "") {
  let bersih = String(nomor || "").replace(/[^0-9]/g, "");
  if (bersih.startsWith("0")) bersih = "62" + bersih.slice(1);
  return bersih;
}

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    modePenyimpanan: PHP_LIMOSTORE_API_URL ? "php-mysql" : "file-lokal"
  });
});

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
      return res
        .status(400)
        .json({ ok: false, error: "Nama produk dan nama penjual wajib diisi." });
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
      const dataBaru = await panggilPhpLimostore({
        aksi: "tambah_produk",
        produk: produkBaru
      });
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
      ...(patch.harga !== undefined
        ? { harga: Math.max(0, Number(patch.harga) || 0) }
        : {}),
      ...(patch.stok !== undefined
        ? { stok: Math.max(0, Number(patch.stok) || 0) }
        : {}),
      ...(patch.kelurahan !== undefined
        ? { kelurahan: String(patch.kelurahan).trim() }
        : {}),
      ...(patch.kategori !== undefined
        ? { kategori: String(patch.kategori).trim() }
        : {}),
      ...(patch.penjual !== undefined
        ? { penjual: String(patch.penjual).trim() }
        : {}),
      ...(patch.wa !== undefined ? { wa: String(patch.wa).trim() } : {}),
      ...(patch.foto !== undefined ? { foto: String(patch.foto).trim() } : {}),
      ...(patch.deskripsi !== undefined
        ? { deskripsi: String(patch.deskripsi).trim() }
        : {})
    };

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({
        aksi: "update_produk",
        produk: updated
      });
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
    const {
      pembeli,
      alamat,
      catatan = "",
      items = [],
      total = 0,
      ringkasan = ""
    } = req.body || {};

    if (!String(pembeli || "").trim() || !String(alamat || "").trim()) {
      return res
        .status(400)
        .json({ ok: false, error: "Nama pembeli dan alamat wajib diisi." });
    }

    const data = await muatDataLimostore();
    const stokUpdate = [];

    for (const item of items) {
      const idx = (data.produk || []).findIndex((p) => p.id === item.id);
      if (idx !== -1) {
        const sisa = Math.max(
          0,
          (Number(data.produk[idx].stok) || 0) - (Number(item.qty) || 0)
        );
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
    const { id, waKonfirmasi = "", kunciBaru = "" } = req.body || {};
    const pinBaruBersih = String(kunciBaru || "").trim();

    if (pinBaruBersih.length < 4) {
      return res
        .status(400)
        .json({ ok: false, error: "PIN / Kunci baru minimal 4 karakter." });
    }

    const data = await muatDataLimostore();
    const idx = (data.produk || []).findIndex((p) => p.id === id);
    if (idx === -1) {
      return res.status(404).json({ ok: false, error: "Produk tidak ditemukan." });
    }

    const produkLama = data.produk[idx];
    const waTerdaftar = normalisasiWaReset(produkLama.wa);
    const waInput = normalisasiWaReset(waKonfirmasi);

    if (waTerdaftar && waInput !== waTerdaftar) {
      return res.status(403).json({
        ok: false,
        error: "Nomor WA tidak cocok dengan nomor WA penjual terdaftar."
      });
    }

    const produkDiperbarui = {
      ...produkLama,
      kunciHash: hashKunciV2(pinBaruBersih)
    };

    if (PHP_LIMOSTORE_API_URL) {
      const dataBaru = await panggilPhpLimostore({
        aksi: "update_produk",
        produk: produkDiperbarui
      });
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
app.get("/api/status", (req, res) => {
  const hasServerKey = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()
  );
  res.json({
    ok: true,
    hasServerKey,
    serverApiKeyConfigured: hasServerKey,
  });
});
app.post("/api/generate", async (req, res) => {
  try {

      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const isTemporaryDemandError = (e) => {
        const msg = String((e && e.message) || e || "").toLowerCase();
        return msg.includes("high demand") || msg.includes("503") || msg.includes("429") || msg.includes("unavailable") || msg.includes("overloaded");
      };

        const maxRetries = 3;
        const retryDelays = [700, 1500, 2500];
        let attempt = 0;
        while (true) {
          try {
    const apiKey = (
      process.env.GEMINI_API_KEY ||
      req.body?.apiKey ||
      ""
    ).trim();

    if (!apiKey) {
      return res.status(400).json({
        ok: false,
        error: "GEMINI_API_KEY belum dikonfigurasi di server.",
      });
    }

    const promptText =
      req.body?.prompt ||
      req.body?.teks ||
      req.body?.pesan ||
      "Buatkan ide lirik dan konsep musik singkat untuk UMKM lokal.";

    const modelName = req.body?.model || "gemini-3.5-flash-lite";
    const MODEL_FALLBACK_LIST = [
          "gemini-3.5-flash-lite",
          "gemini-2.5-flash-lite",
          "gemini-3-flash-preview",
          "gemini-2.5-flash"
        ];
        const aktifKey = (typeof apiKey !== "undefined" && apiKey) ? apiKey : (process.env.GEMINI_API_KEY || "");
        const sleepModel = (ms) => new Promise((r) => setTimeout(r, ms));
        let data = null;
        let lastModelErr = null;

        for (let mIdx = 0; mIdx < MODEL_FALLBACK_LIST.length; mIdx++) {
          const modelName = MODEL_FALLBACK_LIST[mIdx];
          const targetUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelName) + ":generateContent?key=" + encodeURIComponent(aktifKey);
          let callOk = false;

          for (let attempt = 0; attempt < 2; attempt++) {
            const resp = await fetch(targetUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                contents: [{ parts: [{ text: promptText }] }]
              })
            });

            const bodyJson = await resp.json().catch(() => ({}));
            if (resp.ok) {
              data = bodyJson;
              callOk = true;
              break;
            }

            const errMsg = String((bodyJson && bodyJson.error && bodyJson.error.message) || ("HTTP " + resp.status));
            lastModelErr = new Error(errMsg);
            const isOverload = /high demand|503|429|unavailable|overloaded/i.test(errMsg) || resp.status === 503 || resp.status === 429;
            if (isOverload && attempt === 0) {
              await sleepModel(600);
              continue;
            }
            break;
          }

          if (callOk) break;
        }

        if (!data) {
          throw (lastModelErr || new Error("Semua model Gemini sedang mengalami lonjakan permintaan."));
        }
        const hasilTeks =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("") || "";

    return res.json({
      ok: true,
      text: hasilTeks,
      result: hasilTeks,
      output: hasilTeks,
    });
  
            break;
          } catch (retryErr) {
            if (attempt < maxRetries && isTemporaryDemandError(retryErr)) {
              await sleep(retryDelays[attempt] || 1500);
              attempt += 1;
              continue;
            }
            throw retryErr;
          }
        }
      } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message || "Terjadi kesalahan pada server.",
    });
  }
});
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "marketplace-limo.html"));
});
app.post("/api/arsitek-keajaiban", async (req, res) => {
  try {
    const { prompt, konteks } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: "Prompt tidak boleh kosong." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "GEMINI_API_KEY belum diatur di server." });
    }

    const instruksi = [
      "Kamu adalah asisten Arsitek Keajaiban untuk pelaku UMKM Kecamatan Limo (Limo, Meruyung, Grogol, Krukut).",
      "Jawab dengan bahasa Indonesia yang jelas, praktis, hangat, dan terstruktur menggunakan alur Riset, Buat, Jual, Ukur bila relevan.",
      konteks ? `Konteks tambahan: ${konteks}` : ""
    ]
      .filter(Boolean)
      .join("\n");

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: instruksi }]
          },
          contents: [
            {
              role: "user",
              parts: [{ text: String(prompt).trim() }]
            }
          ]
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data?.error?.message || "Gagal memanggil Gemini API."
      });
    }

    const teksHasil =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => part.text || "")
        .join("")
        .trim() || "Tidak ada respons teks dari API.";

    return res.json({ hasil: teksHasil });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Terjadi kesalahan pada server." });
  }
});
app.listen(PORT, HOST, () => {
  console.log(`Server Portal UMKM Kecamatan Limo berjalan di http://${HOST}:${PORT}`);
});