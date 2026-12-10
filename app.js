const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "llama3.2";

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

function bersihkanTeks(teks) {
  return String(teks || "")
    .replace(/\*\*/g, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

function jawabanCadangan(mode, payload) {
  const rawPrompt = bersihkanTeks(
    payload.prompt || payload.pesan || payload.topik || payload.ide || ""
  );
  const rendah = rawPrompt.toLowerCase();
  const sekarang = new Date();
  const tanggalIndo = sekarang.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta"
  });

  if (rendah.includes("hari") || rendah.includes("tanggal")) {
    return "Hari ini adalah " + tanggalIndo + " (WIB).";
  }

  if (rendah.includes("kelurahan") || rendah.includes("wilayah") || rendah.includes("limo")) {
    return (
      "Portal UMKM Kecamatan Limo melayani empat kelurahan: Kel. Limo, Kel. Meruyung, Kel. Grogol, dan Kel. Krukut. " +
      "Anda dapat menelusuri produk lokal, menambah atau mengelola produk dengan PIN toko, mengunggah foto produk, dan mengatur keranjang belanja."
    );
  }

  const m = String(mode || "").toLowerCase();
  if (m === "drama" || m === "video") {
    return (
      "Naskah Singkat Promosi UMKM\n" +
      "Hook: Produk lokal asli Kecamatan Limo yang siap memudahkan kebutuhan harian Anda.\n" +
      "1. Kualitas terjaga dan dibuat oleh pelaku usaha lokal.\n" +
      "2. Harga bersahabat dengan pilihan bervariasi.\n" +
      "3. Mudah dipesan langsung dari etalase.\n" +
      "CTA: Cek produknya di Marketplace UMKM Limo dan simpan ke keranjang sekarang."
    );
  }

  if (m === "musik" || m === "lagu") {
    return (
      "Konsep Jingle Singkat UMKM Limo\n" +
      "Bait: Dari Limo, Meruyung, Grogol, Krukut berseri, karya lokal penuh arti.\n" +
      "Reff: Ayo dukung UMKM Limo, produknya bagus, harganya pas di hati!"
    );
  }

  return (
    "Layanan asisten AI lokal sedang dalam mode cadangan karena Ollama belum aktif di perangkat ini. " +
    "Untuk pertanyaan Anda (" +
    (rawPrompt || "Layanan UMKM Limo") +
    "): silakan gunakan menu atau fitur yang tersedia di halaman, atau aktifkan Ollama di PC untuk jawaban AI penuh."
  );
}

function bangunPrompt(mode, payload) {
  const promptDasar = bersihkanTeks(
    payload.prompt || payload.pesan || payload.topik || payload.ide || ""
  );
  const produk = bersihkanTeks(payload.produk || payload.namaUsaha || "");
  const wilayah = bersihkanTeks(payload.wilayah || "Kecamatan Limo, Kota Depok");

  switch (String(mode || "").toLowerCase()) {
    case "chat-marketplace-limo":
      return (
        "Kamu adalah asisten layanan pelanggan Marketplace UMKM Kecamatan Limo (" +
        wilayah +
        "). Jawab dengan ramah, jelas, singkat, dan membantu dalam bahasa Indonesia tanpa tanda bintang ganda (**).\n" +
        "Pertanyaan pengguna: " +
        (promptDasar || "Informasi produk UMKM Kecamatan Limo.")
      );
    case "drama":
    case "video":
      return (
        "Buatkan naskah konten promosi singkat dan menarik untuk UMKM " +
        (produk || "Kecamatan Limo") +
        " dengan struktur Hook + 3 Poin + CTA, tanpa tanda bintang ganda (**).\n" +
        "Detail: " +
        (promptDasar || "Promosi produk lokal yang ramah dan terpercaya.")
      );
    case "musik":
    case "lagu":
      return (
        "Buatkan konsep lirik lagu atau jingle promosi UMKM " +
        (produk || "Kecamatan Limo") +
        " yang ceria dan mudah diingat, tanpa tanda bintang ganda (**).\n" +
        "Detail: " +
        (promptDasar || "Semangat berkarya UMKM lokal.")
      );
    default:
      return (
        "Bantu pelaku UMKM di " +
        wilayah +
        " dengan jawaban praktis dan jelas dalam bahasa Indonesia tanpa tanda bintang ganda (**).\n" +
        "Kebutuhan: " +
        (promptDasar || "Ide promosi dan pengembangan usaha.")
      );
  }
}

async function tanyaOllama(promptFinal) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const resp = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: promptFinal,
        stream: false
      }),
      signal: controller.signal
    });
    if (!resp.ok) {
      throw new Error("Ollama merespons dengan status " + resp.status);
    }
    const data = await resp.json();
    return bersihkanTeks(data.response || data.hasil || "");
  } finally {
    clearTimeout(timer);
  }
}

async function tanganiAi(req, res) {
  const body = req.body || {};
  const mode = body.mode || req.query.mode || "";
  try {
    const promptFinal = bangunPrompt(mode, body);
    const hasil = await tanyaOllama(promptFinal);
    if (!hasil) {
      const cadangan = bersihkanTeks(jawabanCadangan(mode, body));
      return res.json({ ok: true, hasil: cadangan, response: cadangan, modeCadangan: true });
    }
    return res.json({
      ok: true,
      hasil,
      response: hasil,
      modeCadangan: false
    });
  } catch (_err) {
    const cadangan = bersihkanTeks(jawabanCadangan(mode, body));
    return res.json({
      ok: true,
      hasil: cadangan,
      response: cadangan,
      modeCadangan: true
    });
  }
}

app.post("/api/arsitek-keajaiban", tanganiAi);
app.post("/api/chat", tanganiAi);
app.post("/api/generate", tanganiAi);

app.get("/api/kesehatan", (_req, res) => {
  res.json({ ok: true, model: OLLAMA_MODEL, port: PORT });
});

app.get("/", (_req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("Server lokal berjalan di http://localhost:" + PORT);
});