const express = require("express");
const router = express.Router();

function susunPromptKreasi({ namaProduk, wilayah, jenisKeluaran, keunggulan }) {
  return [
    "Kamu adalah asisten pemasaran digital untuk UMKM lokal di Kecamatan Limo, Kota Depok.",
    "Buat materi promosi dalam bahasa Indonesia yang ramah, jelas, persuasif, dan mudah dipahami pelaku usaha maupun pembeli warga sekitar.",
    `Jenis Keluaran: ${jenisKeluaran || "Caption WhatsApp"}`,
    `Nama Produk / Usaha: ${namaProduk}`,
    `Wilayah / Kelurahan: ${wilayah || "Kel. Limo, Kec. Limo"}`,
    `Keunggulan Produk & Target Pembeli: ${keunggulan}`,
    "Langsung berikan hasil siap pakai yang rapi tanpa basa-basi pembuka panjang."
  ].join("\n");
}

async function panggilGemini(prompt) {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diatur di environment.");
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }]
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error?.message || "Gagal memanggil Gemini API.");
  }

  const teks =
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || "")
      .join("")
      .trim() || "";

  if (!teks) {
    throw new Error("Gemini API tidak mengembalikan hasil teks.");
  }
  return teks;
}

async function panggilOllama(prompt) {
  const ollamaUrl = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = (process.env.OLLAMA_MODEL || "llama3.2").trim();

  const response = await fetch(`${ollamaUrl}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      stream: false
    })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data?.error || "Gagal menghubungi Ollama lokal.");
  }

  const teks = (data?.response || "").trim();
  if (!teks) {
    throw new Error("Ollama lokal tidak mengembalikan hasil teks.");
  }
  return teks;
}

async function jalankanModelAI(prompt) {
  const pakaiOllamaPaksa = String(process.env.USE_OLLAMA || "").toLowerCase() === "true";
  const adaGeminiKey = Boolean((process.env.GEMINI_API_KEY || "").trim());

  if (pakaiOllamaPaksa) {
    const hasil = await panggilOllama(prompt);
    return { hasil, provider: "ollama" };
  }

  if (adaGeminiKey) {
    const hasil = await panggilGemini(prompt);
    return { hasil, provider: "gemini" };
  }

  // Fallback ke Ollama lokal jika GEMINI_API_KEY tidak tersedia
  const hasil = await panggilOllama(prompt);
  return { hasil, provider: "ollama" };
}

// Endpoint khusus Kreasi AI Studio (/api/kreasi)
router.post("/kreasi", async (req, res) => {
  try {
    const { namaProduk, wilayah, jenisKeluaran, keunggulan } = req.body || {};

    if (!namaProduk || !String(namaProduk).trim()) {
      return res.status(400).json({ error: "Nama Produk / Usaha wajib diisi." });
    }
    if (!keunggulan || !String(keunggulan).trim()) {
      return res.status(400).json({ error: "Keunggulan Produk & Target Pembeli wajib diisi." });
    }

    const prompt = susunPromptKreasi({
      namaProduk: String(namaProduk).trim(),
      wilayah: String(wilayah || "Kel. Limo, Kec. Limo").trim(),
      jenisKeluaran: String(jenisKeluaran || "Caption WhatsApp").trim(),
      keunggulan: String(keunggulan).trim()
    });

    const output = await jalankanModelAI(prompt);
    return res.json(output);
  } catch (err) {
    return res.status(500).json({
      error: err.message || "Terjadi kesalahan saat memproses permintaan AI."
    });
  }
});

// Endpoint umum untuk modul/halaman AI lain (/api/ai/generate)
router.post("/ai/generate", async (req, res) => {
  try {
    const { prompt, sistem } = req.body || {};
    if (!prompt || !String(prompt).trim()) {
      return res.status(400).json({ error: "Prompt tidak boleh kosong." });
    }

    const promptGabungan = sistem && String(sistem).trim()
      ? `${String(sistem).trim()}\n\n${String(prompt).trim()}`
      : String(prompt).trim();

    const output = await jalankanModelAI(promptGabungan);
    return res.json(output);
  } catch (err) {
    return res.status(500).json({
      error: err.message || "Terjadi kesalahan saat memanggil model AI."
    });
  }
});

module.exports = router;