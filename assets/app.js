"use strict";

(() => {
  const repo = document.body.dataset.repo;
  const bekuldesUrl = `https://github.com/${repo}/issues/new?template=submit-game.yml`;
  const SZINEK = ["sarga", "korall", "zold", "kek", "lila", "feher"];
  const BONGESZO = "Browser";

  const $ = (sel) => document.querySelector(sel);
  const racs = $("#racs");
  const ures = $("#ures");
  const talalat = $("#talalat");
  const kereses = $("#kereses");
  const rendezes = $("#rendezes");
  const mufajSor = $("#mufajok");
  const platformSor = $("#platformok");
  const sablon = $("#kazetta-sablon");

  document.querySelectorAll("[data-bekuldes]").forEach((a) => {
    a.href = bekuldesUrl;
    a.target = "_blank";
    a.rel = "noopener";
  });
  document.querySelectorAll("[data-forras]").forEach((a) => { a.href = `https://github.com/${repo}`; });

  const szamFormatum = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const teljesSzam = new Intl.NumberFormat("en-US");
  const ekezetNelkul = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  const allapot = { jatekok: [], q: "", mufaj: new Set(), platform: new Set(), rend: "uj" };

  function szinFor(jatek) {
    if (SZINEK.includes(jatek.color)) return jatek.color;
    let h = 0;
    for (const c of jatek.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return SZINEK[h % SZINEK.length];
  }

  function licencSzoveg(spdx) {
    if (!spdx || spdx === "NOASSERTION" || spdx === "other") return "Other open license";
    return spdx;
  }

  function kazetta(j) {
    const li = sablon.content.firstElementChild.cloneNode(true);
    const k = li.querySelector(".kazetta");
    k.dataset.szin = szinFor(j);

    const cim = li.querySelector(".cimke-cim");
    const kepCim = li.querySelector(".kepernyo-cim");
    cim.textContent = kepCim.textContent = j.title;
    const hossz = Math.max(...j.title.split(/\s+/).map((w) => w.length));
    const meret = j.title.length > 22 || hossz > 11 ? "hosszu" : j.title.length > 12 || hossz > 8 ? "kozepes" : "";
    if (meret) cim.dataset.hossz = kepCim.dataset.hossz = meret;

    li.querySelector(".cimke-szerzo").textContent = `by ${j.repo.split("/")[0]}`;

    if (j.image) {
      const kep = li.querySelector(".cimke-kep");
      const img = kep.querySelector("img");
      img.src = j.image;
      img.addEventListener("error", () => { kep.hidden = true; });
      kep.hidden = false;
    }

    const licenc = li.querySelector(".licenc");
    if (j.sourceAvailable) {
      licenc.textContent = "Source available";
      licenc.title = "The source code is public, but its license doesn't allow reuse.";
    } else {
      licenc.textContent = licencSzoveg(j.license);
    }
    const csillag = li.querySelector(".csillag");
    if (typeof j.stars === "number") {
      csillag.textContent = `★ ${szamFormatum.format(j.stars)}`;
      csillag.setAttribute("aria-label", `${teljesSzam.format(j.stars)} stars on GitHub`);
      csillag.title = `${teljesSzam.format(j.stars)} stars on GitHub`;
    }

    li.querySelector(".leiras").textContent = j.description;
    li.querySelector(".mufaj").textContent = (j.genres || []).join(", ");

    const pl = li.querySelector(".platform-lista");
    for (const p of j.platforms || []) {
      const e = document.createElement("li");
      e.textContent = p;
      pl.append(e);
    }
    if (j.archived) {
      const e = document.createElement("li");
      e.className = "figyelem";
      e.textContent = "Archived repo";
      e.title = "No longer actively developed.";
      pl.append(e);
    }
    if (!pl.children.length) pl.remove();

    const jatekGomb = li.querySelector(".jatek");
    const forras = li.querySelector(".forras");
    forras.href = `https://github.com/${j.repo}`;
    forras.setAttribute("aria-label", `Source code of ${j.title} on GitHub`);
    if (j.playUrl) {
      const bongeszos = (j.platforms || []).includes(BONGESZO);
      jatekGomb.textContent = bongeszos ? "Play" : "Download";
      jatekGomb.href = j.playUrl;
      jatekGomb.setAttribute("aria-label", `${bongeszos ? "Play" : "Download"} ${j.title}`);
    } else {
      jatekGomb.hidden = true;
      forras.classList.add("gomb-tele");
    }
    return li;
  }

  function szuro(nev, set, sor) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "szuro";
    b.textContent = nev;
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      const be = !set.has(nev);
      be ? set.add(nev) : set.delete(nev);
      b.setAttribute("aria-pressed", String(be));
      rajzol();
    });
    sor.append(b);
  }

  function szurokEpitese() {
    const mufajok = new Map();
    const platformok = new Map();
    for (const j of allapot.jatekok) {
      for (const g of j.genres || []) mufajok.set(g, (mufajok.get(g) || 0) + 1);
      for (const p of j.platforms || []) platformok.set(p, (platformok.get(p) || 0) + 1);
    }
    const rendez = (m) => [...m.keys()].sort((a, b) => m.get(b) - m.get(a) || a.localeCompare(b, "en"));
    if (mufajok.size > 1) {
      rendez(mufajok).forEach((g) => szuro(g, allapot.mufaj, mufajSor));
      mufajSor.hidden = false;
    }
    if (platformok.size > 1) {
      rendez(platformok).forEach((p) => szuro(p, allapot.platform, platformSor));
      platformSor.hidden = false;
    }
  }

  function egyezik(j) {
    if (allapot.mufaj.size && !(j.genres || []).some((g) => allapot.mufaj.has(g))) return false;
    if (allapot.platform.size && ![...allapot.platform].every((p) => (j.platforms || []).includes(p))) return false;
    if (allapot.q) {
      const szoveg = ekezetNelkul([j.title, j.description, j.repo, j.language || "", ...(j.genres || [])].join(" "));
      return allapot.q.split(/\s+/).every((szo) => szoveg.includes(szo));
    }
    return true;
  }

  const rendezok = {
    uj: (a, b) => (b.addedAt || "").localeCompare(a.addedAt || "") || a.title.localeCompare(b.title, "en"),
    csillag: (a, b) => (b.stars || 0) - (a.stars || 0),
    nev: (a, b) => a.title.localeCompare(b.title, "en"),
  };

  function uresAllapot(cim, szoveg, gomb) {
    ures.replaceChildren();
    const h = document.createElement("h2");
    h.textContent = cim;
    const p = document.createElement("p");
    p.textContent = szoveg;
    ures.append(h, p);
    if (gomb) ures.append(gomb);
    ures.hidden = false;
  }

  function szellemKazetta() {
    const li = document.createElement("li");
    li.className = "hely";
    li.innerHTML = `<article class="kazetta szellem">
        <div class="marki"><h3 class="cimke-cim">Your game here</h3></div>
        <div class="kepernyo-keret"><div class="kepernyo"><span class="kepernyo-cim" aria-hidden="true">Free cabinet</span></div></div>
        <div class="test"><p class="leiras">The arcade is empty. Submit the first open-source game, and this cabinet is yours.</p></div>
        <div class="panel"><div class="muveletek"><a class="gomb jatek" target="_blank" rel="noopener">Submit a game</a></div></div>
      </article>`;
    li.querySelector("a").href = bekuldesUrl;
    return li;
  }

  let elsoRajz = true;
  function rajzol() {
    const lista = allapot.jatekok.filter(egyezik).sort(rendezok[allapot.rend]);
    const elemek = lista.map(kazetta);
    elemek.forEach((li, i) => li.querySelector(".kazetta").style.setProperty("--i", Math.min(i, 12)));
    if (!allapot.jatekok.length) elemek.push(szellemKazetta());
    racs.replaceChildren(...elemek);
    if (elsoRajz) {
      elsoRajz = false;
      racs.classList.add("erkezik");
      const vege = Math.min(elemek.length, 13) * 140 + 1400;
      setTimeout(() => racs.classList.remove("erkezik"), vege);
    }
    const osszes = allapot.jatekok.length;
    talalat.textContent = lista.length === osszes
      ? `${osszes} ${osszes === 1 ? "game" : "games"} in the arcade`
      : `${lista.length} of ${osszes} games`;

    if (!osszes) {
      talalat.textContent = "";
      ures.hidden = true;
    } else if (!lista.length) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gomb";
      b.textContent = "Clear filters";
      b.addEventListener("click", torol);
      uresAllapot("No games match.", "Nothing in the arcade matches these filters. Try fewer filters or a different search.", b);
    } else {
      ures.hidden = true;
    }
  }

  function torol() {
    allapot.q = "";
    kereses.value = "";
    allapot.mufaj.clear();
    allapot.platform.clear();
    document.querySelectorAll(".szuro").forEach((b) => b.setAttribute("aria-pressed", "false"));
    rajzol();
    kereses.focus();
  }

  let idozito;
  kereses.addEventListener("input", () => {
    clearTimeout(idozito);
    idozito = setTimeout(() => {
      allapot.q = ekezetNelkul(kereses.value.trim());
      rajzol();
    }, 120);
  });
  rendezes.addEventListener("change", () => {
    allapot.rend = rendezes.value;
    rajzol();
  });

  fetch("data/games.json", { cache: "no-cache" })
    .then((r) => {
      if (!r.ok) throw new Error(r.status);
      return r.json();
    })
    .then((adat) => {
      allapot.jatekok = (adat.games || []).filter((j) => !j.unavailable);
      szurokEpitese();
      rajzol();
    })
    .catch(() => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gomb";
      b.textContent = "Reload";
      b.addEventListener("click", () => location.reload());
      uresAllapot("The game list didn't load.", "data/games.json couldn't be reached. Reload the page, and if it still fails, check back later.", b);
    });
})();
