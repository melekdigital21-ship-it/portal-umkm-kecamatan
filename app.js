const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/arsitek-keajaiban", async (req, res) => {
  try {
    const prompt = String((req.body && req.body.prompt) || "").trim();
    if (!prompt) {
      return res.status(400).json({ error: "Silakan tuliskan ide atau rencana terlebih dahulu." });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey && typeof fetch === "function") {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text:
                      "Anda adalah asisten perancang ide UMKM Kecamatan Limo (Limo, Meruyung, Grogol, Krukut). " +
                      "Susun rencana praktis terstruktur dengan alur Riset, Buat, Jual, Ukur dalam bahasa Indonesia yang jelas dan membumi untuk masukan berikut: " +
                      prompt
                  }
                ]
              }
            ]
          })
        }
      );

      if (response.ok) {
        const data = await response.json();
        const teksAi =
          data &&
          data.candidates &&
          data.candidates[0] &&
          data.candidates[0].content &&
          data.candidates[0].content.parts &&
          data.candidates[0].content.parts[0] &&
          data.candidates[0].content.parts[0].text;

        if (teksAi) {
          return res.json({ hasil: teksAi.trim() });
        }
      }
    }

    const hasilTerstruktur =
      `Rancangan langkah untuk "${prompt}" (Kecamatan Limo):\n` +
      `1. Riset: Kenali kebutuhan utama pembeli di sekitar Limo, Meruyung, Grogol, dan Krukut.\n` +
      `2. Buat: Siapkan satu penawaran jelas dengan pesan singkat (Hook + 3 Poin + CTA).\n` +
      `3. Jual: Bagikan ke kanal terdekat dan tindak lanjuti pertanyaan pembeli dengan ramah.\n` +
      `4. Ukur: Catat respon, pesanan masuk, serta selisih untung bersih secara rutin.`;

    return res.json({ hasil: hasilTerstruktur });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Terjadi kendala pada server." });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server berjalan di port ${PORT}`);
});