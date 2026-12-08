(function () {
  const NAV_ITEMS = [
    { label: "Beranda", href: "/index.html" },
    { label: "Kreasi AI Studio", href: "/kreasi.html" },
    { label: "Studio Drama", href: "/drama.html" },
    { label: "Studio Animasi", href: "/animasi.html" },
    { label: "Studio Music Lab", href: "/musik.html" },
    { label: "Marketplace UMKM Limo", href: "/marketplace-limo.html" },
    { label: "Arsitek Keajaiban", href: "/arsitek-keajaiban.html" }
  ];

  function renderStudioNav() {
    const existingNav = document.getElementById("portalUnifiedNav");
    if (existingNav) existingNav.remove();

    const existingWelcome = document.getElementById("portalWelcomeBanner");
    if (existingWelcome) existingWelcome.remove();

    const currentPath = window.location.pathname.toLowerCase();
    const isHome =
      currentPath === "/" ||
      currentPath.endsWith("/index.html") ||
      currentPath.endsWith("/beranda.html");

    const targetContainer = document.querySelector(".portal-shell") || document.body;

    if (isHome) {
      const welcome = document.createElement("section");
      welcome.id = "portalWelcomeBanner";
      welcome.className = "portal-welcome-top";
      welcome.innerHTML = `
        <p class="portal-welcome-kicker">Selamat Datang di Portal Digital UMKM Kecamatan Limo</p>
        <h1 class="portal-welcome-title">Assalamu'alaikum &amp; Salam Karya untuk Warga Limo, Meruyung, Grogol, dan Krukut</h1>
        <p class="portal-welcome-desc">Silakan pilih menu di bawah ini untuk mulai meracik ide konten, naskah iklan, animasi, musik promosi, maupun etalase produk usaha Anda dengan langkah yang sederhana dan terarah.</p>
      `;
      targetContainer.insertBefore(welcome, targetContainer.firstChild);
    }

    const nav = document.createElement("nav");
    nav.id = "portalUnifiedNav";
    nav.className = "portal-unified-nav";
    nav.setAttribute("aria-label", "Navigasi Utama Portal UMKM Kecamatan Limo");

    const linksHtml = NAV_ITEMS.map((item) => {
      const target = item.href.toLowerCase();
      const isActive =
        (item.href === "/index.html" && isHome) ||
        (!isHome && currentPath.endsWith(target));

      return `<a href="${item.href}" class="portal-nav-link${isActive ? " is-active" : ""}"${isActive ? ' aria-current="page"' : ""}>${item.label}</a>`;
    }).join("");

    const backButtonHtml = isHome
      ? ""
      : `<a href="/index.html" class="portal-nav-back">← Beranda</a>`;

    nav.innerHTML = `
      <div class="portal-nav-inner">
        <div class="portal-nav-brand">Portal UMKM Kecamatan Limo</div>
        <div class="portal-nav-links">${linksHtml}</div>
        ${backButtonHtml}
      </div>
    `;

    if (isHome && document.getElementById("portalWelcomeBanner")) {
      const welcomeEl = document.getElementById("portalWelcomeBanner");
      welcomeEl.insertAdjacentElement("afterend", nav);
    } else {
      targetContainer.insertBefore(nav, targetContainer.firstChild);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", renderStudioNav);
  } else {
    renderStudioNav();
  }
})();