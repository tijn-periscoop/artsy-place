// Studio Bakker – gedeelde opbouw en effecten
(async function () {
  // Content comes from /content/*.json (edited with Pages CMS); data.js is only a fallback
  const S = { studio: {}, projects: [] };
  try {
    const get = (u) => fetch(u, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(u); return r.json(); });
    const [studio, projects] = await Promise.all([get("/content/studio.json"), get("/content/projects.json")]);
    S.studio = studio || {};
    S.projects = Array.isArray(projects) ? projects : (projects && projects.projects) || [];
  } catch (e) {
    if (window.SITE) Object.assign(S, window.SITE);
  }
  // tidy up what comes out of the CMS: empty fields, full YouTube links, split photos
  const ytId = (v) => { const s = String(v || "").trim(); const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)([\w-]{11})/); return m ? m[1] : s; };
  // every project lives at /project/<title-in-lowercase-with-dashes>; "slug" is only kept for old ?p= links
    const slugify = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\b([a-z])[’'`´]/g, "$1-").replace(/[’'`´]/g, "").replace(/[×&+]/g, " x ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    S.projects = (S.projects || []).filter((p) => p && p.title);
    S.projects.forEach((p) => { p.oldSlug = p.slug; p.slug = slugify(p.title); });
  // uploads are saved as img/uploads/... ; older projects keep their photos in hidden "...Link" fields
  const abs = (u) => (u && !/^(https?:)?\//.test(u) ? "/" + u : u);
  S.projects.forEach((p) => {
    p.hero = abs(p.hero || p.heroLink);
    p.heroPage = abs(p.heroPage || p.heroPageLink);
    p.flip = (p.flip && p.flip.length ? p.flip : p.flipLinks || []).map(abs);
    p.gallery = (p.gallery || []).map((g) => (g && typeof g === "object" && !g.crop ? { ...g, image: abs(g.image || g.link), video: abs(g.video), youtube: g.youtube ? ytId(g.youtube) : "", story: !!(g.story || /\/shorts\//.test(g.youtube || "")) } : g));
    if (p.youtube) p.youtube = ytId(p.youtube);
    ["tagline", "heroPage", "video", "youtube"].forEach((k) => { if (!p[k]) delete p[k]; });
    if (!p.flip || !p.flip.length) delete p.flip;
    p.partners = (p.partners || []).filter(Boolean);
    p.intro = (p.intro || []).filter(Boolean);
    p.gallery = (p.gallery || []).flatMap((g) =>
      typeof g === "string" ? [g]
      : g && g.crop ? [g]
      : g && (g.video || g.youtube) ? [{ video: g.video, youtube: g.youtube, story: g.story, poster: g.image }]
      : g && g.image ? (g.split ? [{ src: g.image, half: "l" }, { src: g.image, half: "r" }] : g.row ? [{ src: g.image, row: true }] : [g.image])
      : []);
  });
  window.SITE = S;
  const page = document.body.dataset.page;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const projectUrl = (p) => `/project/${p.slug}`;
  const img = (u, w) => (w && /framerusercontent\.com\/images\//.test(u) ? `${u.split("?")[0]}?scale-down-to=${w}` : u);
  const ytSrc = (id) =>
    `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&disablekb=1&iv_load_policy=3&cc_load_policy=0&fs=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  // ---------- Flipbook (after From Form): photos cut into strips that flip separately, spiral binding in the middle ----------
  const FLIP_ROWS = 3;
  const flipbook = (imgs, cls = "") => {
    const strip = (src, r) => `<span class="flip__strip" style="--r:${r}"><b style="background-image:url('${esc(src)}')"></b></span>`;
    const page = (side, start) =>
      `<div class="flip__page flip__page--${side}">${Array.from({ length: FLIP_ROWS }, (_, r) => strip(imgs[start % imgs.length], r)).join("")}</div>`;
    return `<div class="flip ${cls}" data-flip="${esc(JSON.stringify(imgs))}">${page("l", 0)}${page("r", 1)}<div class="flip__spine" aria-hidden="true">${"<i></i>".repeat(14)}</div></div>`;
  };
  // Videos and YouTube players only load while they are on screen (see "Media loading")
  const media = (p, cls = "", w = 0) =>
    p.flip
      ? flipbook(p.flip, cls)
      : p.video
      ? `<video class="${cls}" data-src="${esc(p.video)}" poster="${esc(img(p.hero, w))}" muted loop playsinline preload="none"></video>`
      : p.youtube
      ? `<div class="yt ${cls}" style="background-image:url('${esc(img(p.hero, w))}')"><iframe data-src="${ytSrc(p.youtube)}" title="${esc(p.title)}" allow="autoplay; encrypted-media; picture-in-picture" tabindex="-1" aria-hidden="true"></iframe></div>`
      : p.hero ? `<img class="${cls}" src="${esc(img(p.hero, w))}" alt="${esc(p.title)}" loading="lazy">` : "";

  // ---------- Media loading: videos and YouTube only load and play while visible ----------
  const players = new Map();
  const ytWaiting = [];
  let ytLoading = false;
  const canPlay = (p) => [-1, YT.PlayerState.PAUSED, YT.PlayerState.CUED].includes(p.getPlayerState());
  const makePlayer = (f) => {
    const wrap = f.closest(".yt");
    let loop, hide;
    const hidePlayer = () => { clearTimeout(wrap._show); wrap.classList.remove("is-playing"); };
    // Show the video only when YouTube's own overlays are gone: at least 4 s into the video
    // and 2.6 s after the site itself last pressed play (YouTube shows icons right after that)
    const showWhenClean = (p) => {
      clearTimeout(wrap._show);
      const t = p.getCurrentTime ? p.getCurrentTime() : 0;
      const sinceCall = Date.now() - (wrap._playCall || 0);
      const wait = Math.max(wrap.classList.contains("was-shown") ? 900 : (2.5 - t) * 1000, 2600 - sinceCall, 300);
      wrap._show = setTimeout(() => {
        if (wrap.dataset.off === "1" || p.getPlayerState() !== YT.PlayerState.PLAYING) return;
        if (Date.now() - (wrap._playCall || 0) < 2600) return showWhenClean(p);
        wrap.classList.add("is-playing", "was-shown");
      }, wait);
    };
    const press = (p) => { wrap._playCall = Date.now(); p.playVideo(); };
    const onPlaying = (p) => {
      if (wrap.dataset.off === "1") return p.pauseVideo();
      showWhenClean(p);
      clearInterval(loop);
      loop = setInterval(() => {
        const d = p.getDuration(), t = p.getCurrentTime();
        if (d && t > d - 0.6) p.seekTo(0, true);
      }, 200);
    };
    players.set(f, new YT.Player(f, {
      events: {
        onReady: (e) => {
          const p = e.target;
          p.mute();
          if (wrap.dataset.off === "1") return p.pauseVideo();
          // the video may already be playing (autoplay) before the player was connected
          if (p.getPlayerState() === YT.PlayerState.PLAYING) return onPlaying(p);
          // otherwise only step in if it has not started (calling play while loading shows a YouTube icon)
          setTimeout(() => { if (wrap.dataset.off !== "1" && canPlay(p)) press(p); }, 1000);
        },
        onStateChange: (e) => {
          const p = e.target;
          clearTimeout(hide);
          if (e.data === YT.PlayerState.PLAYING) {
            onPlaying(p);
          } else if (e.data === YT.PlayerState.BUFFERING) {
            hide = setTimeout(hidePlayer, 300);
          } else {
            // paused, stopped or not started: show the photo (no play button) and restart unless it is off screen
            hidePlayer();
            clearInterval(loop);
            if (wrap.dataset.off === "1") return;
            if (e.data === YT.PlayerState.ENDED) p.seekTo(0, true);
            p.mute();
            setTimeout(() => { if (wrap.dataset.off !== "1" && canPlay(p)) press(p); }, 400);
          }
        },
      },
    }));
  };
  const ensureYT = (f) => {
    if (window.YT && window.YT.Player) return makePlayer(f);
    ytWaiting.push(f);
    if (ytLoading) return;
    ytLoading = true;
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); ytWaiting.splice(0).forEach(makePlayer); };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  };
  const mediaOn = (el) => {
    if (!el) return;
    if (el.tagName === "VIDEO") {
      if (!el.getAttribute("src")) el.src = el.dataset.src;
      el.muted = true;
      const pr = el.play();
      if (pr) pr.catch(() => {});
    } else {
      el.dataset.off = "0";
      const f = el.querySelector("iframe");
      if (!f.getAttribute("src")) {
        // connect the player only once the iframe has loaded, otherwise it never starts
        f.addEventListener("load", () => ensureYT(f), { once: true });
        f.src = f.dataset.src;
      }
      else { const p = players.get(f); if (p && p.playVideo) { el._playCall = Date.now(); p.playVideo(); } }
    }
  };
  const mediaOff = (el) => {

  // Warm up YouTube right away (connections + player API) so videos start sooner
  if (["home", "work", "project"].includes(page)) {
    ["https://www.youtube-nocookie.com", "https://www.youtube.com", "https://i.ytimg.com"].forEach((h) => {
      const l = document.createElement("link");
      l.rel = "preconnect";
      l.href = h;
      l.crossOrigin = "";
      document.head.appendChild(l);
    });
    if (!(window.YT && window.YT.Player) && !ytLoading) {
      ytLoading = true;
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); ytWaiting.splice(0).forEach(makePlayer); };
      const s = document.createElement("script");
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    }
  }
    if (!el) return;
    if (el.tagName === "VIDEO") return el.pause();
    el.dataset.off = "1";
    clearTimeout(el._show);
    el.classList.remove("is-playing");
    const p = players.get(el.querySelector("iframe"));
    if (p && p.pauseVideo) p.pauseVideo();
  };
  const mediaOf = (box) => box && box.querySelector("video[data-src], .yt");

  // ---------- Header, menu en footer ----------
  const links = [
    ["Work", "/work", "work"],
    ["Index", "/projects", "index"],
    ["About", "/about", "about"],
    ["Contact", `mailto:${S.studio.email}`, "contact"],
  ];
  const navLinks = links.map(([l, h, k]) => `<a href="${h}"${k === page ? ' class="is-current" aria-current="page"' : ""}>${l}</a>`).join("");
  const logo = `<a class="logo" href="/" aria-label="${esc(S.studio.name)} home">Studio Bakker</a>`;

  document.body.insertAdjacentHTML(
    "afterbegin",
    `<header class="site-header">${logo}<nav class="nav" aria-label="Main menu">${navLinks}</nav><span class="clock" title="Local time in Amsterdam" aria-label="Local time in Amsterdam"></span><button class="theme-toggle" type="button" aria-label="Switch to light mode"></button>
      <button class="burger" aria-label="Open menu" aria-expanded="false"><span></span><span></span><span></span></button></header>
     <div class="menu" aria-hidden="true">
       <div class="menu__top">${logo}<span class="clock" title="Local time in Amsterdam" aria-label="Local time in Amsterdam"></span><button class="menu__close" aria-label="Close menu"><span></span><span></span></button></div>
       <nav class="menu__links t-menu">${links.map(([l, h]) => `<a href="${h}">${l}</a>`).join("")}</nav>
     </div>`
  );
  document.body.insertAdjacentHTML(
    "beforeend",
    `<footer class="site-footer">
       <p class="t-statement" data-aos>We’d love to hear from you. Email
       <a class="u-link" href="mailto:${esc(S.studio.email)}">${esc(S.studio.email)}</a>.</p>
       <div class="site-footer__row"><a href="${esc(S.studio.instagram)}" target="_blank" rel="noopener">Instagram</a>
       <span class="t-grey">© ${new Date().getFullYear()} ${esc(S.studio.name)}</span></div>
     </footer>`
  );

  // ---------- Clock: local time in Amsterdam (switches between UTC+1 and UTC+2 by itself) ----------
  const clockFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZoneName: "shortOffset" });
  const tick = () => {
    const parts = clockFmt.formatToParts(new Date());
    const part = (t) => (parts.find((x) => x.type === t) || {}).value || "";
    const zone = part("timeZoneName").replace("GMT", "UTC") || "CET";
    document.querySelectorAll(".clock").forEach((c) => (c.textContent = `${part("hour")}:${part("minute")} ${zone}`));
  };
  tick();
  setInterval(tick, 10000);

  const menu = document.querySelector(".menu");
  const burger = document.querySelector(".burger");
  const setMenu = (open) => {
    menu.classList.toggle("is-open", open);
    menu.setAttribute("aria-hidden", String(!open));
    burger.setAttribute("aria-expanded", String(open));
    window.__lenis && (open ? window.__lenis.stop() : window.__lenis.start());
  };
  burger.addEventListener("click", () => setMenu(true));
  menu.querySelector(".menu__close").addEventListener("click", () => setMenu(false));
  document.addEventListener("keydown", (e) => e.key === "Escape" && setMenu(false));

  // ---------- Pagina-inhoud ----------
  const main = document.querySelector("main");

  if (page === "home") {
    const list = S.projects.filter((p) => p.home);
    main.innerHTML = `<div class="home-stage">${list
      .map(
        (p, i) => `<section class="home-slot">
          <a class="home-project" href="${projectUrl(p)}">${media(p)}
          <span class="home-project__title t-large">${esc(p.title)}</span></a></section>`
      )
      .join("")}</div>`;
    const slots = [...main.querySelectorAll(".home-slot")];
    // Scroll position as small squares on the right (after KesselsKramer); click to jump to a project
    const dots = document.createElement("nav");
    dots.className = "home-dots";
    dots.setAttribute("aria-label", "Projects");
    dots.innerHTML = list.map((p) => `<button type="button" aria-label="${esc(p.title)}"></button>`).join("");
    document.body.appendChild(dots);
    const dotEls = [...dots.children];
    dotEls.forEach((b, i) =>
      b.addEventListener("click", () => {
        const top = slots[i].getBoundingClientRect().top + window.scrollY;
        if (window.__homeGo) window.__homeGo(i);
        else if (window.__lenis) window.__lenis.scrollTo(top);
        else window.scrollTo({ top, behavior: "smooth" });
      })
    );
    const swap = () => {
      const mid = window.innerHeight / 2;
      slots.forEach((s, i) => {
        const r = s.getBoundingClientRect();
        const active = r.top <= mid && r.bottom > mid;
        dotEls[i].classList.toggle("is-active", active);
        // sharpen only once the slide has landed, so the blur never runs during the scroll
        if (!window.__homeBusy) s.firstElementChild.classList.toggle("is-active", active);
        // also run the slots just above and below, so the next video is already playing when you get there
        const near = r.top < window.innerHeight * 2 && r.bottom > -window.innerHeight;
        if (s._on !== near) { s._on = near; (near ? mediaOn : mediaOff)(mediaOf(s)); }
      });
    };
    window.addEventListener("scroll", swap, { passive: true });
    window.addEventListener("resize", swap);
    // wait two frames so the first project also sharpens from blurred on load (after Slaps)
    requestAnimationFrame(() => requestAnimationFrame(swap));
  }

  if (page === "work") {
    main.innerHTML = `<div class="page"><div class="work-grid">${S.projects
      .map(
        (p) => `<a class="card" href="${projectUrl(p)}" data-aos>
          <div class="card__media">${media(p, "", 1024)}<div class="card__hover" aria-hidden="true"><span class="card__hover-title">${esc(p.title)}</span><span>${p.year} ${esc(String(p.disciplines || "").split(",")[0])}</span></div></div><h2 class="card__title t-body">${esc(p.title)}</h2></a>`
      )
      .join("")}</div></div>`;
  }

  if (page === "index") {
    main.innerHTML = `<div class="page">${[...S.projects]
      .sort((a, b) => b.year - a.year)
      .map(
        (p) => `<a class="index-row t-large" href="${projectUrl(p)}" data-thumb="${esc(img(p.hero, 640))}">
          <span class="index-row__main"><span style="display:block">${esc(p.title)}</span><span>${esc(p.disciplines)}</span></span>
          <span class="index-row__year">${p.year}</span></a>`
      )
      .join("")}</div>`;
  }

  if (page === "about" || page === "information") {
    // Layout after Mouthwash Studio: name + large statement, information column, approach
    const name = S.studio.name;
    const paras = [].concat(S.studio.about);
    const lead = paras[0].startsWith(name) ? paras[0].slice(name.length).trim() : paras[0];
    const intro = [lead, ...paras.slice(1, paras.length > 2 ? -1 : undefined)].join(" ");
    const approach = paras.length > 2 ? paras[paras.length - 1] : "";
    const phoneOk = S.studio.phone && !/00 00 00 00/.test(S.studio.phone);
    const contact = [
      ["Email", `<a href="mailto:${esc(S.studio.email)}">${esc(S.studio.email)}</a>`],
      phoneOk ? ["Phone", `<a href="tel:${esc(S.studio.phone.replace(/[^+\d]/g, ""))}">${esc(S.studio.phone)}</a>`] : null,
      ["Instagram", `<a href="${esc(S.studio.instagram)}" target="_blank" rel="noopener">Instagram</a>`],
    ].filter(Boolean);

    main.innerHTML = `<div class="ab">
      <section class="ab-intro">
        <h1 class="ab-name" data-aos>${esc(name)}</h1>
        <p class="ab-statement" data-aos>${esc(intro)}</p>
      </section>
      <section class="ab-row">
        <h2 class="ab-heading" data-aos>Information</h2>
        <div class="ab-col">
          <div class="ab-block" data-aos><h3>Contact</h3>${contact.map(([l, val]) => `<p class="ab-sub">${l}</p><p>${val}</p>`).join("")}</div>
          ${S.studio.lists
            .map((l) => `<div class="ab-block" data-aos><h3>${esc(l.title)}</h3>${l.items.map((i) => `<p>${esc(i)}</p>`).join("")}</div>`)
            .join("")}
        </div>
      </section>
      ${approach ? `<section class="ab-row ab-approach"><h2 class="ab-heading" data-aos>Approach</h2><p class="ab-statement" data-aos>${esc(approach)}</p></section>` : ""}
    </div>`;
  }


  if (page === "project") {
    // the project comes from the address (/project/<slug>); old links (?p=...) are moved to the new address
    const old = new URLSearchParams(location.search).get("p");
    const slug = (location.pathname.match(/^\/project\/([^/]+?)(?:\.html)?\/?$/) || [])[1] || document.body.dataset.slug || "";
    const found = S.projects.findIndex((p) => p.slug === slug || (old && (p.oldSlug === old || p.slug === old)));
    const idx = Math.max(0, found);
    if (found >= 0 && location.pathname !== `/project/${S.projects[idx].slug}`) history.replaceState(null, "", `/project/${S.projects[idx].slug}`);
    const p = S.projects[idx];
    const next = S.projects[(idx + 1) % S.projects.length];
    document.title = `${p.title} – ${S.studio.name}`;

    // The first sentence of the intro becomes the large statement, the rest sits behind "Read more"
    const intro = p.intro || [];
    const first = intro[0] || "";
    const m = first.match(/^.+?[.!?](?=\s|$)/);
    const statement = m ? m[0] : first;
    const rest = [first.slice(statement.length).trim(), ...intro.slice(1)].filter(Boolean);
    const roles = String(p.disciplines || "").split(/,\s*/).filter(Boolean);
    // videos (uploaded and YouTube) always come first, each in its own shape, in rows of at most three
    // (4 = 2 + 2, 5 = 3 + 2); then the photos
    const isVid = (g) => g && (g.video || g.youtube);
    const items = [];
    const vids = p.gallery.filter(isVid);
    const vrows = Math.ceil(vids.length / 3);
    for (let r = 0, k = 0; r < vrows; r++) {
      const len = Math.ceil((vids.length - k) / (vrows - r));
      items.push({ run: vids.slice(k, k + len) });
      k += len;
    }
    // photos marked "side by side" that follow each other form a row too (at most three), in their own shape
    p.gallery.forEach((g) => {
      if (isVid(g)) return;
      const last = items[items.length - 1];
      if (g && g.row) { if (last && last.prow && last.prow.length < 3) last.prow.push(g); else items.push({ prow: [g] }); }
      else items.push(g);
    });
    const n = items.filter((g) => !(g && (g.run || g.prow))).length; // number of photos in the normal rhythm
    let pi = -1;
    const hasPieces = p.gallery.some((g) => g && (g.crop || g.half));

    main.innerHTML = `
      <div class="pj">
        <header class="pj-head">
          <h1 class="pj-title" data-aos>${esc(p.title)}${p.tagline ? `<span class="pj-tagline">${esc(p.tagline)}</span>` : ""}</h1>
          <dl class="pj-meta" data-aos>
            <div><dt>Client:</dt><dd>${String(p.client || "").split(/,\s*/).filter(Boolean).map((c) => `<span>${esc(c)}</span>`).join("")}</dd></div>
            <div><dt>Year:</dt><dd>${p.year}</dd></div>
            <div><dt>Role:</dt><dd>${roles.map((r) => `<span>${esc(r)}</span>`).join("")}</dd></div>
            ${p.partners && p.partners.length ? `<div><dt>Partners:</dt><dd>${p.partners.map((x) => `<span>${esc(x)}</span>`).join("")}</dd></div>` : ""}
          </dl>
        </header>
        <div class="pj-hero">${media(p.heroPage ? { ...p, flip: null, video: null, youtube: null, hero: p.heroPage } : p)}</div>
        ${statement ? `<section class="pj-intro">
          <p class="pj-statement" data-aos>${esc(statement)}</p>
          ${rest.length ? `<button class="pj-more" aria-expanded="false"><span class="pj-more__label">Read more</span><span class="pj-more__icon">+</span></button>
          <div class="pj-body">${rest.map((t) => `<p>${esc(t)}</p>`).join("")}</div>` : ""}
        </section>` : ""}
        ${p.flip ? `<section class="pj-flipduo">${[2, 5].map((k) => `<div class="pj-flipduo__item">${flipbook(p.flip.slice(k).concat(p.flip.slice(0, k)))}</div>`).join("")}</section>` : ""}
        <section class="pj-gallery">${items
          .map((g, i) => {
            if (g && g.run) {
              return `<div class="pj-vrow${g.run.length === 1 ? " is-single" : ""}" data-aos>${g.run.map((v) => v.youtube
                ? `<figure class="is-video" style="--ar:${v.story ? "0.5625" : "1.7778"}"><div class="yt" style="background-image:url('${esc(v.poster || `https://i.ytimg.com/vi/${encodeURIComponent(v.youtube)}/hqdefault.jpg`)}')"><iframe data-src="${ytSrc(v.youtube)}" title="${esc(p.title)}" allow="autoplay; encrypted-media; picture-in-picture" tabindex="-1" aria-hidden="true"></iframe></div></figure>`
                : `<figure class="is-video" style="--ar:0.5625"${v.story ? " data-story" : ""}><video data-src="${esc(v.video)}"${v.poster ? ` poster="${esc(v.poster)}"` : ""} muted loop playsinline preload="none"></video></figure>`).join("")}</div>`;
            }
            if (g && g.prow) {
              return `<div class="pj-vrow${g.prow.length === 1 ? " is-single" : ""}" data-aos>${g.prow.map((x) => `<figure class="is-photo" style="--ar:0.5625"><img src="${esc(x.src)}" alt="${esc(p.title)}" loading="lazy"></figure>`).join("")}</div>`;
            }
            i = ++pi; // count normal photos only, so the wide/pair rhythm of the photos stays the same
            // a gallery item can be { src, crop: [x0, x1, width, height] }: only that part of the image is shown
            // one photo of a pair that was joined with a white bar: show only the left or right part
            if (g && g.half) {
              return `<figure class="is-piece is-half" style="aspect-ratio:3 / 4" data-aos><img src="${esc(g.src)}" alt="${esc(p.title)}" loading="lazy" style="width:204.082%;left:${g.half === "l" ? "0" : "-104.082"}%"></figure>`;
            }
            if (g && g.crop) {
              const [x0, x1, W, H] = g.crop;
              const w = x1 - x0;
              return `<figure class="is-piece" style="aspect-ratio:${w} / ${H}" data-aos><img src="${esc(g.src)}" alt="${esc(p.title)}" loading="lazy" style="width:${((W / w) * 100).toFixed(3)}%;left:${((-x0 / w) * 100).toFixed(3)}%"></figure>`;
            }
            // with split photos, every whole photo spans the full width so the halves always pair up
            const wide = hasPieces || i % 3 === 0 || (i === n - 1 && i % 3 === 1);
            return `<figure class="${wide ? "is-wide" : ""}" data-aos><img src="${esc(wide ? g : img(g, 1024))}" alt="${esc(p.title)}" loading="lazy"></figure>`;
          })
          .join("")}</section>
        <section class="project-next">
          <div class="project-next__head"><p class="project-next__label">Next projects</p><a class="project-next__all" href="/work">All projects</a></div>
          <div class="work-grid">${[1, 2, 3]
            .map((k) => S.projects[(idx + k) % S.projects.length])
            .filter((q, i, arr) => q && q !== p && arr.indexOf(q) === i)
            .map((q) => `<a class="card" href="${projectUrl(q)}" data-aos><div class="card__media">${media(q, "", 1024)}<div class="card__hover" aria-hidden="true"><span class="card__hover-title">${esc(q.title)}</span><span>${q.year} ${esc(String(q.disciplines || "").split(",")[0])}</span></div></div><h2 class="card__title t-body">${esc(q.title)}</h2></a>`)
            .join("")}</div>
        </section>
      </div>`;

    // every video keeps its own shape: read it from the file (vertical 9:16 until it is known)
    main.querySelectorAll(".pj-vrow video").forEach((v) => {
      // "story format" videos stay 9:16 (the sides are cropped), all others take the shape of the file
      const set = () => { if (v.videoWidth && !v.parentElement.hasAttribute("data-story")) v.parentElement.style.setProperty("--ar", (v.videoWidth / v.videoHeight).toFixed(4)); };
      if (v.readyState >= 1) set(); else v.addEventListener("loadedmetadata", set, { once: true });
    });
    main.querySelectorAll(".pj-vrow img").forEach((im) => {
      const set = () => { if (im.naturalWidth) im.parentElement.style.setProperty("--ar", (im.naturalWidth / im.naturalHeight).toFixed(4)); };
      if (im.complete) set(); else im.addEventListener("load", set, { once: true });
    });
    main.querySelectorAll(".is-half img").forEach((im) => {
      const set = () => { if (im.naturalWidth) im.parentElement.style.aspectRatio = `${im.naturalWidth * 0.49} / ${im.naturalHeight}`; };
      if (im.complete) set(); else im.addEventListener("load", set, { once: true });
    });
    const more = main.querySelector(".pj-more");
    if (more) {
      more.addEventListener("click", () => {
        const open = more.getAttribute("aria-expanded") !== "true";
        more.setAttribute("aria-expanded", String(open));
        more.querySelector(".pj-more__label").textContent = open ? "Read less" : "Read more";
        main.querySelector(".pj-body").classList.toggle("is-open", open);
      });
    }
  }


  // Outside the homepage: start media when it comes on screen, pause it when it leaves
  if (page !== "home") {
    const els = document.querySelectorAll("video[data-src], .yt");
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((entries) => entries.forEach((en) => (en.isIntersecting ? mediaOn : mediaOff)(en.target)), { rootMargin: "100% 0px" });
      els.forEach((el) => io.observe(el));
    } else els.forEach(mediaOn);
  }

  // ---------- Koto-style menu: logo + links on the left, collapses into a small box when scrolling ----------
  {
    const hdr = document.querySelector(".site-header");
    const lg = hdr && hdr.querySelector(".logo");
    const nv = hdr && hdr.querySelector(".nav");
    if (lg && nv) {
      const pill = document.createElement("div");
      pill.className = "hdr-pill";
      const names = { home: "Home", work: "Work", index: "Index", about: "About", project: "Project" };
      const here = document.createElement("span");
      here.className = "nav__here";
      here.textContent = names[page] || "Menu";
      pill.append(lg, nv, here);
      hdr.after(pill);
      // folds away when scrolling down, unfolds again as soon as you scroll up a little
        let lastY = window.scrollY;
        const upd = () => {
          const y = window.scrollY, d = y - lastY;
          if (y <= 60) pill.classList.remove("is-collapsed");
          else if (d > 6) pill.classList.add("is-collapsed");
          else if (d < -6) pill.classList.remove("is-collapsed");
          if (Math.abs(d) > 6 || y <= 60) lastY = y;
        };
      window.addEventListener("scroll", upd, { passive: true });
      upd();
      // click the small page label to unfold the whole menu
      here.addEventListener("click", () => pill.classList.remove("is-collapsed", "is-open"));
    }
  }

  // ---------- Flipbook animation: every beat one strip flips to another photo, in steps like a GIF ----------
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.querySelectorAll(".flip").forEach((fb) => {
      let imgs;
      try { imgs = JSON.parse(fb.dataset.flip); } catch (e) { return; }
      if (!imgs || imgs.length < 2) return;
      imgs.forEach((s) => { const im = new Image(); im.src = s; });
      const strips = [...fb.querySelectorAll(".flip__strip")];
      const state = strips.map((s, i) => (i < FLIP_ROWS ? 0 : 1));
      let visible = true, last = -1, beat = 0;
      if ("IntersectionObserver" in window) new IntersectionObserver((en) => { visible = en[0].isIntersecting; }).observe(fb);
      const flipTo = (i, n) => {
        state[i] = n;
        const s = strips[i];
        const nb = document.createElement("b");
        nb.style.backgroundImage = `url('${imgs[n]}')`;
        nb.className = "is-in";
        s.appendChild(nb);
        setTimeout(() => { while (s.children.length > 1) s.firstElementChild.remove(); nb.classList.remove("is-in"); }, 450);
      };
      setInterval(() => {
        if (!visible || document.hidden) return;
        beat++;
        if (beat % 9 === 0) {
          // now and then a whole page lines up again into one complete photo
          const side = Math.random() < 0.5 ? 0 : 1;
          const n = Math.floor(Math.random() * imgs.length);
          for (let r = 0; r < FLIP_ROWS; r++) setTimeout(() => flipTo(side * FLIP_ROWS + r, n), r * 110);
          return;
        }
        let i;
        do { i = Math.floor(Math.random() * strips.length); } while (i === last && strips.length > 1);
        last = i;
        flipTo(i, (state[i] + 1 + Math.floor(Math.random() * (imgs.length - 1))) % imgs.length);
      }, 560);
    });
  }

  // ---------- Day/night switch next to the clock: light grey or dark grey background ----------
  {
    const sun = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="3.2" fill="currentColor"/><path stroke="currentColor" stroke-width="1.3" stroke-linecap="round" d="M8 1v1.6M8 13.4V15M1 8h1.6M13.4 8H15M3.05 3.05l1.13 1.13M11.82 11.82l1.13 1.13M3.05 12.95l1.13-1.13M11.82 4.18l1.13-1.13"/></svg>';
    const moon = '<svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M13.8 10.2A6.2 6.2 0 0 1 5.8 2.2a6.2 6.2 0 1 0 8 8z"/></svg>';
    const btn = document.querySelector(".theme-toggle");
    const setTheme = (light, save) => {
      document.documentElement.dataset.theme = light ? "light" : "dark";
      if (btn) {
        btn.innerHTML = light ? moon : sun;
        btn.setAttribute("aria-label", light ? "Switch to dark mode" : "Switch to light mode");
        btn.title = light ? "Night" : "Day";
      }
      if (save) { try { localStorage.setItem("theme", light ? "light" : "dark"); } catch (e) {} }
    };
    setTheme(document.documentElement.dataset.theme === "light", false);
    if (btn) btn.addEventListener("click", () => setTheme(document.documentElement.dataset.theme !== "light", true));
  }

  // ---------- Index: hovering a project shows its thumbnail next to the cursor ----------
  if (page === "index" && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const th = document.createElement("div");
    th.className = "index-thumb";
    th.setAttribute("aria-hidden", "true");
    th.innerHTML = '<img alt="">';
    document.body.appendChild(th);
    const im = th.firstChild;
    document.querySelectorAll(".index-row[data-thumb]").forEach((r) => { const pre = new Image(); pre.src = r.dataset.thumb; });
    let x = 0, y = 0, cx = 0, cy = 0, raf = 0, on = false;
    const loop = () => {
      cx += (x - cx) * 0.2;
      cy += (y - cy) * 0.2;
      th.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = Math.abs(x - cx) + Math.abs(y - cy) > 0.3 ? requestAnimationFrame(loop) : 0;
    };
    const show = (state) => { on = state; th.classList.toggle("is-on", state); document.body.classList.toggle("index-thumb-on", state); };
    document.addEventListener("mousemove", (e) => {
      x = e.clientX;
      y = e.clientY;
      const row = e.target.closest && e.target.closest(".index-row[data-thumb]");
      if (row) {
        if (!on) { cx = x; cy = y; }
        if (im.getAttribute("src") !== row.dataset.thumb) im.src = row.dataset.thumb;
      }
      show(!!row);
      if (!raf) raf = requestAnimationFrame(loop);
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => show(false));
  }

  // ---------- Scale-in when coming into view ----------
  const io = new IntersectionObserver(
    (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add("is-in"), io.unobserve(e.target))),
    { rootMargin: "0px 0px -10% 0px" }
  );
  document.querySelectorAll("[data-aos]").forEach((el) => io.observe(el));

  // ---------- Photos fade in softly once they have loaded ----------
  {
    const loaded = (im) => im.classList.add("is-loaded");
    document.querySelectorAll("main img").forEach((im) => {
      if (im.complete && im.naturalWidth) loaded(im);
      else { im.addEventListener("load", () => loaded(im), { once: true }); im.addEventListener("error", () => loaded(im), { once: true }); }
    });
    document.documentElement.classList.add("img-fade");
  }

  // ---------- Homepage: one scroll moves to the next project (full-screen slide) ----------
  if (page === "home") {
    const slots = [...document.querySelectorAll(".home-slot")];
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    let busy = false, armed = true, lastWheel = 0;
    const current = () => {
      let best = 0, d = Infinity;
      slots.forEach((s, i) => { const x = Math.abs(s.offsetTop - window.scrollY); if (x < d) { d = x; best = i; } });
      return best;
    };
    const go = (i) => {
      i = Math.max(0, Math.min(slots.length - 1, i));
      const from = window.scrollY, to = slots[i].offsetTop;
      if (Math.abs(to - from) < 2) return;
      if (reduce) { window.scrollTo(0, to); return; }
      busy = window.__homeBusy = true;
      const t0 = performance.now(), dur = 900;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        window.scrollTo(0, from + (to - from) * ease(p));
        if (p < 1) requestAnimationFrame(step); else { busy = window.__homeBusy = false; window.dispatchEvent(new Event("scroll")); }
      };
      requestAnimationFrame(step);
    };
    window.__homeGo = go;
    window.addEventListener("wheel", (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now();
      if (now - lastWheel > 200) armed = true; // a new gesture, not the tail of a trackpad swipe
      lastWheel = now;
      if (busy || !armed || Math.abs(e.deltaY) < 3) return;
      armed = false;
      go(current() + (e.deltaY > 0 ? 1 : -1));
    }, { passive: false });
    window.addEventListener("keydown", (e) => {
      if (e.target.closest && e.target.closest("input, textarea")) return;
      const k = e.key;
      let dir = 0;
      if (k === "ArrowDown" || k === "PageDown" || (k === " " && !e.shiftKey)) dir = 1;
      else if (k === "ArrowUp" || k === "PageUp" || (k === " " && e.shiftKey)) dir = -1;
      else if (k === "Home") { e.preventDefault(); return go(0); }
      else if (k === "End") { e.preventDefault(); return go(slots.length - 1); }
      if (!dir) return;
      e.preventDefault();
      if (!busy) go(current() + dir);
    });
    let ty = null;
    window.addEventListener("touchstart", (e) => { ty = e.touches[0].clientY; }, { passive: true });
    window.addEventListener("touchmove", (e) => { if (ty !== null) e.preventDefault(); }, { passive: false });
    window.addEventListener("touchend", (e) => {
      if (ty === null) return;
      const dy = ty - e.changedTouches[0].clientY;
      ty = null;
      if (Math.abs(dy) > 40 && !busy) go(current() + (dy > 0 ? 1 : -1));
    });
    let rt;
    window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { if (!busy) window.scrollTo(0, slots[current()].offsetTop); }, 150); });
  }

  // ---------- Vloeiend scrollen (Lenis) ----------
  if (page !== "home" && window.Lenis && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const lenis = new Lenis({ lerp: 0.075, smoothWheel: true, wheelMultiplier: 0.95, touchMultiplier: 1.3 });
    window.__lenis = lenis;
    const raf = (t) => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }

  // ---------- Custom cursor (after Koto): "View case" label on links to a project ----------
  if (window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    const cur = document.createElement("div");
    cur.className = "cursor";
    cur.setAttribute("aria-hidden", "true");
    cur.innerHTML = "<span>[ View case ]</span>";
    document.body.appendChild(cur);
    let x = -100, y = -100, cx = -100, cy = -100, raf = 0;
    const follow = () => {
      cx += (x - cx) * 0.3;
      cy += (y - cy) * 0.3;
      cur.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
      raf = Math.abs(x - cx) + Math.abs(y - cy) > 0.2 ? requestAnimationFrame(follow) : 0;
    };
    document.addEventListener("mousemove", (e) => {
      if (!cur.classList.contains("is-on")) { cx = e.clientX; cy = e.clientY; }
      x = e.clientX;
      y = e.clientY;
      // never show the label in or near the menu
      const inMenu = e.clientY < 90 || (e.target.closest && e.target.closest(".site-header, .hdr-pill, .menu, .home-dots"));
      const onCase = !inMenu && !!(e.target.closest && e.target.closest('a[href^="/project/"]'));
      cur.classList.toggle("is-on", onCase);
      document.documentElement.classList.toggle("cur-on", onCase);
      if (!raf) raf = requestAnimationFrame(follow);
    }, { passive: true });
    document.documentElement.addEventListener("mouseleave", () => { cur.classList.remove("is-on"); document.documentElement.classList.remove("cur-on"); });
  }

  // ---------- Page transitions ----------
  // Browsers with cross-document View Transitions use the CSS transition (slide-up into a project, like thonik);
  // other browsers keep the simple fade below.
  const nativeVT = "PageRevealEvent" in window && window.CSS && CSS.supports("selector(:active-view-transition-type(slide))");
  requestAnimationFrame(() => document.body.classList.add("is-ready"));
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a");
    if (!a || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || url.protocol === "mailto:") return;
    if (nativeVT) return;
    e.preventDefault();
    document.body.classList.add("is-leaving");
    setTimeout(() => (location.href = url.href), 350);
  });
  window.addEventListener("pageshow", (e) => e.persisted && document.body.classList.remove("is-leaving"));
})();
