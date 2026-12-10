const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const OLLAMA_URL = "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = "llama3.2";

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));
app.use(express.static(path.join(__dirname, "public")));

function bersihkanTeks(teks) {
  return String(teks || "")
    .replace(/\*\*/g, "")
    .replace(/\r\n/g, "\n")
    .trim();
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
  const timer = setTimeout(() => controller.abort(), 90000);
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
    if (
    rendah.includes("marketplace") ||
    rendah.includes("belanja") ||
    rendah.includes("toko") ||
    rendah.includes("produk")
  ) {
    return (
      "Ya, tersedia Marketplace UMKM Kecamatan Limo. Anda bisa melihat produk per kelurahan " +
      "(Kel. Limo, Kel. Meruyung, Kel. Grogol, dan Kel. Krukut), menambah atau mengedit produk " +
      "dengan PIN toko, mengunggah foto produk, dan memasukkan barang ke keranjang."
    );
  }
    const data = await resp.json();
    return bersihkanTeks(data.response || data.hasil || "");
  } finally {
    clearTimeout(timer);
  }
}

async function tanganiAi(req, res) {
  try {
    const body = req.body || {};
    const promptFinal = bangunPrompt(body.mode || req.query.mode, body);
    const hasil = await tanyaOllama(promptFinal);
    return res.json({
      ok: true,
      hasil,
      response: hasil
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      error: "Ollama lokal (llama3.2) belum terjangkau. Pastikan Ollama aktif di PC.",
      hasil: "Ollama lokal (llama3.2) belum terjangkau. Pastikan Ollama aktif di PC."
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

app.listen(PORT, () => {
  console.log("Server lokal berjalan di http://localhost:" + PORT);
});