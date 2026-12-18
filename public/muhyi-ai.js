const $ = (s) => document.querySelector(s);
const muhyiApp = $('#app');

const pages = [
  'Beranda',
  'Chat Muhyi',
  'Caption Jualan',
  'Info RT/RW',
  'Jelajah Depok',
  'UMKM Warga',
  'Launching'
];

const store = (k, v) => {
  const key = `muhyi_${k}`;
  if (v === undefined) {
    return JSON.parse(localStorage.getItem(key) || '[]');
  }
  localStorage.setItem(key, JSON.stringify(v));
};

// Ganti ke nomor WhatsApp kontak/admin aktif sebelum produksi
const WA_ADMIN = '6281200000000';

$('#nav').innerHTML = pages
  .map((p, i) => `<button type="button" onclick="go(${i})">${p}</button>`)
  .join('');

function go(i) {
  document.querySelectorAll('nav button').forEach((b, j) => {
    b.classList.toggle('active', i === j);
  });
  [home, chat, caption, rt, jelajah, umkm, launch][i]();
  scrollTo(0, 0);
}

function home() {
  muhyiApp.innerHTML = `
    <section class="hero">
      <div>
        <img class="biglogo" src="/muhyi-assets/logo-putih-emas.png" alt="Logo Muhyi AI">
        <h1>Menghidupkan Potensi,<br><span class="gold">Menyalakan Ide</span></h1>
        <p>Asisten warga &amp; UMKM Kecamatan Limo dan Depok: religius, komunal, dinamis. Buat UMKM rumahan, pelajar/mahasiswa, dan pengurus RT/RW.</p>
        <div class="hero-actions">
          <button type="button" class="btn" onclick="go(1)">Chat Abang Muhyi</button>
          <button type="button" class="btn" onclick="go(2)">Bikin Caption Jualan</button>
        </div>
      </div>
      <img class="cover" src="/muhyi-assets/hero-depok.webp" alt="Suasana Depok">
    </section>
    <div class="grid">
      ${[
        ['Jadwal Sholat Depok', 'Subuh 04.18 • Dzuhur 11.52 • Ashar 15.14 • Maghrib 18.08 • Isya 19.22'],
        ['Posyandu', 'Sabtu 09.00 di Balai Warga'],
        ['Iuran Sampah', 'Rp25.000/bulan, setor ke bendahara RT'],
        ['Ronda Malam', 'Malam ini regu 3, kumpul 22.00 di pos']
      ]
        .map((x) => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`)
        .join('')}
    </div>
  `;
}

let msgs = [
  {
    t: 'Halo Abang/Neng! Mau dibikinin caption jualan, tanya info RT/RW di Limo, atau cari kuliner & usaha lokal? Tinggal chat aja.',
    me: 0
  }
];

function renderChatList() {
  const box = $('#c');
  if (!box) return;
  box.innerHTML = msgs
    .map((m) => `<div class="msg ${m.me ? 'me' : ''}">${m.t}</div>`)
    .join('');
  box.scrollTop = box.scrollHeight;
}

function chat() {
  muhyiApp.innerHTML = `
    <h1>Chat Abang Muhyi</h1>
    <div class="chat" id="c"></div>
    <div class="row">
      <input id="q" placeholder="Tulis pertanyaan... misal: jadwal posyandu atau caption jualan" onkeydown="if(event.key==='Enter')send()">
      <button type="button" class="btn" style="flex:0 0 120px" onclick="send()">Kirim</button>
    </div>
  `;
  renderChatList();
}

async function send() {
  const input = $("#q");
  const q = input?.value?.trim();
  if (!q) return;

  input.value = "";
  msgs.push({ t: q, me: 1 });
  const pendingIdx = msgs.push({ t: "Sedang memproses...", me: 0, badge: "memuat" }) - 1;
  renderChatList();

  const s = q.toLowerCase();
  const localFallback = s.includes("posyandu")
    ? "Posyandu Sabtu jam 09.00 di Balai Warga, bawa buku KIA ya Neng. Mau Abang ingetin H-1?"
    : "Sabi! Ceritain dikit lagi ya, biar Abang bantu yang paling pas. Mau lanjut ke caption jualan atau info warga?";

  try {
      const history = msgs
        .filter((_, i) => i !== pendingIdx)
        .slice(-6)
        .map((m) => ({ role: m.me ? "user" : "assistant", text: m.t }));

      const res = await fetch("/api/muhyi-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: q, history }),
      });
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);

    msgs[pendingIdx] = {
      t: data.reply || data.text || localFallback,
      me: 0,
      badge: data.provider || "server",
    };
  } catch {
    msgs[pendingIdx] = {
      t: localFallback,
      me: 0,
      badge: "lokal-fallback",
    };
  }
  renderChatList();
}

const kecList = [
  'Limo',
  'Cinere',
  'Beji',
  'Pancoran Mas',
  'Sukmajaya',
  'Cimanggis',
  'Sawangan',
  'Tapos',
  'Cilodong',
  'Bojongsari',
  'Cipayung'
];

function caption() {
  const h = store('captions');
  muhyiApp.innerHTML = `
    <h1>Bikin Caption Jualan Instan</h1>
    <div class="card">
      <label for="p">Nama produk</label>
      <input id="p" placeholder="Pecel Lele Sambal Bawang">

      <label for="k">Kategori</label>
      <select id="k">
        <option>Kuliner</option>
        <option>Fashion</option>
        <option>Jasa</option>
      </select>

      <label for="h">Harga</label>
      <input id="h" placeholder="15.000">

      <label for="u">Keunggulan</label>
      <input id="u" placeholder="sambal dadakan, lele fresh">

      <label for="kc">Kecamatan</label>
      <select id="kc">
        ${kecList.map((x) => `<option>${x}</option>`).join('')}
      </select>

      <button type="button" class="btn" onclick="buatCaption()">Buatkan 3 Caption</button>
      <div id="out"></div>
    </div>
    <h2>Riwayat</h2>
    ${h.map((x) => `<div class="card">${x}</div>`).join('')}
  `;
}

function buatCaption() {
  const p = ($('#p').value || 'Produk UMKM').trim();
  const h = ($('#h').value || 'terjangkau').trim();
  const u = ($('#u').value || 'kualitas terbaik').trim();
  const kc = $('#kc').value;

  const caps = [
    `Warga ${kc}, merapat! ${p} cuma Rp${h}. ${u}. Stok terbatas, chat sekarang ya! #UMKMDepok #${kc.replaceAll(' ', '')}`,
    `Bismillah, ${p} siap nemenin hari kamu. Rp${h} aja, ${u}. Order via WA, beres!`,
    `Yang ditunggu-tunggu! ${p} Rp${h}. ${u}. Tag tetangga kamu yang wajib coba!`
  ];

  store('captions', [...caps, ...store('captions')]);
  $('#out').innerHTML = caps
    .map(
      (c) => `
      <div class="card">
        <p>${c}</p>
        <button type="button" class="btn" onclick="navigator.clipboard.writeText(this.previousElementSibling.innerText);alert('Tersalin!')">Salin</button>
        <a class="btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(c)}">Kirim WA</a>
      </div>
    `
    )
    .join('');
}

function rt() {
  const d = store('pengajuan');
  muhyiApp.innerHTML = `
    <h1>Info RT/RW &amp; Warga</h1>
    <div class="grid">
      ${[
        ['Posyandu', 'Sabtu 09.00'],
        ['Pengajian', 'Kamis ba’da Isya'],
        ['Karang Taruna', 'Minggu 16.00'],
        ['Ronda', 'Tiap malam 22.00']
      ]
        .map((x) => `<div class="card"><h3>${x[0]}</h3><p>${x[1]}</p></div>`)
        .join('')}
    </div>
    <div class="card">
      <h2>Ajukan Izin / Laporan</h2>
      <input id="nama" placeholder="Nama">
      <select id="jenis">
        <option>Izin Keramaian</option>
        <option>Laporan Warga</option>
      </select>
      <textarea id="isi" placeholder="Keperluan / laporan"></textarea>
      <button type="button" class="btn" onclick="ajukan()">Kirim Pengajuan</button>
    </div>
    <h2>Pengajuan Saya</h2>
    ${d.map((x) => `<div class="card"><b>${x.jenis}</b> — ${x.nama}<p>${x.isi}</p></div>`).join('')}
  `;
}

function ajukan() {
  const nama = $('#nama').value.trim();
  const jenis = $('#jenis').value;
  const isi = $('#isi').value.trim();
  if (!nama || !isi) {
    alert('Lengkapi nama dan keperluan/laporan terlebih dahulu.');
    return;
  }
  store('pengajuan', [{ nama, jenis, isi }, ...store('pengajuan')]);
  rt();
}

const tempat = [
  ['Taman Limo', 'Limo', 'Belajar'],
  ['Kuliner Pagi Limo', 'Limo', 'Kuliner'],
  ['Kopi Margonda', 'Beji', 'Belajar'],
  ['Ayam Geprek Margonda', 'Beji', 'Kuliner'],
  ['Seblak Sawangan', 'Sawangan', 'Kuliner'],
  ['Service HP Cimanggis', 'Cimanggis', 'Jasa'],
  ['Soto Cinere', 'Cinere', 'Kuliner']
];

function jelajah() {
  muhyiApp.innerHTML = `
    <h1>Jelajah Depok</h1>
    <div class="row">
      <input id="cari" placeholder="Cari lokasi atau kecamatan..." oninput="renderTempat()">
      <select id="fk" onchange="renderTempat()">
        <option>Semua</option>
        <option>Kuliner</option>
        <option>Belajar</option>
        <option>Jasa</option>
      </select>
    </div>
    <div class="grid" id="list"></div>
  `;
  renderTempat();
}

function renderTempat() {
  const q = ($('#cari')?.value || '').toLowerCase();
  const f = $('#fk')?.value || 'Semua';
  $('#list').innerHTML = tempat
    .filter((t) => (f === 'Semua' || t[2] === f) && t.join(' ').toLowerCase().includes(q))
    .map((t) => `<div class="card"><h3>${t[0]}</h3><p>${t[2]} • ${t[1]}, Depok</p></div>`)
    .join('');
}

function umkm() {
  const d = [
    ...store('produk'),
    ['Keripik Singkong Bu RT', 'Kuliner', '12.000'],
    ['Hijab Rumahan Neng Sari', 'Fashion', '45.000'],
    ['Les Privat Mahasiswa', 'Jasa', '50.000/jam']
  ];

  muhyiApp.innerHTML = `
    <h1>UMKM Warga</h1>
    <div class="grid">
      ${d
        .map(
          (p) => `
          <div class="card">
            <h3>${p[0]}</h3>
            <p>${p[1]} • Rp${p[2]}</p>
            <a class="btn" target="_blank" rel="noopener" href="https://wa.me/${WA_ADMIN}?text=${encodeURIComponent('Halo, saya mau pesan ' + p[0])}">Chat Penjual</a>
          </div>
        `
        )
        .join('')}
    </div>
    <div class="card">
      <h2>Tambah Produk Saya</h2>
      <input id="pn" placeholder="Nama produk">
      <input id="pk" placeholder="Kategori (Kuliner / Fashion / Jasa)">
      <input id="ph" placeholder="Harga (contoh: 15.000)">
      <button type="button" class="btn" onclick="tambahProduk()">Tampilkan</button>
    </div>
  `;
}

function tambahProduk() {
  const pn = $('#pn').value.trim();
  const pk = ($('#pk').value || 'UMKM').trim();
  const ph = ($('#ph').value || 'Hubungi penjual').trim();
  if (!pn) {
    alert('Masukkan nama produk terlebih dahulu.');
    return;
  }
  store('produk', [[pn, pk, ph], ...store('produk')]);
  umkm();
}

function launch() {
  const steps = [
    'Hari 1-2: Setup WhatsApp Business + auto-responder (Fonnte/Wablas)',
    'Hari 3-4: Pilot 1 grup RT/RW / UMKM',
    'Hari 5-6: Evaluasi pertanyaan gagal',
    'Hari 7: Launching poster + status WA + grup Info Depok'
  ];
  const done = store('checklist');

  muhyiApp.innerHTML = `
    <h1>Prompt Master &amp; Launching 7 Hari</h1>
    <div class="card">
      <p id="prompt">Bertindaklah sebagai Abang/Eneng Muhyi, asisten AI lokal warga Depok dan Kecamatan Limo yang ramah, santai, solutif. Bahasa akrab, to the point, konteks Limo/Margonda/Sawangan/Cimanggis/Beji, selalu tawarkan langkah selanjutnya.</p>
      <button type="button" class="btn" onclick="navigator.clipboard.writeText(document.querySelector('#prompt').innerText);alert('Prompt tersalin!')">Salin Prompt</button>
    </div>
    ${steps
      .map(
        (s, i) => `
        <div class="card">
          <label>
            <input type="checkbox" style="width:auto" ${done.includes(i) ? 'checked' : ''} onchange="cek(${i},this.checked)">
            ${s}
          </label>
        </div>
      `
      )
      .join('')}
  `;
}

function cek(i, v) {
  const d = store('checklist');
  store('checklist', v ? [...d, i] : d.filter((x) => x !== i));
}

go(0);