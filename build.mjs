import crypto from "node:crypto";
// Builds the Eleven static store into ./dist from the Google Sheet (API_URL) or data/snapshot.json.
import fs from "node:fs";
import path from "node:path";

const OUT = "dist";
const V = Date.now().toString(36);
const API_URL = process.env.API_URL || "";

async function loadData() {
  if (API_URL) {
    try {
      const r = await fetch(API_URL + (API_URL.includes("?") ? "&" : "?") + "action=data", { redirect: "follow" });
      if (r.ok) { const d = await r.json(); if (d.products && d.products.length) { console.log("data: sheet"); return d; } }
      console.warn("sheet fetch failed", r.status);
    } catch (e) { console.warn("sheet fetch error", e.message); }
  }
  console.log("data: snapshot");
  return JSON.parse(fs.readFileSync("data/snapshot.json", "utf8"));
}

const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const strip = s => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const truthy = v => v === true || /^(true|yes|1|نعم|ايوه|أيوه|✓)$/i.test(String(v).trim());
const num = v => Number(String(v).replace(/[^\d.]/g, "")) || 0;
const COLOR_AR = { black: "أسود", white: "أبيض", burgundy: "برجندي", "emerald green": "أخضر زمردي", green: "أخضر", "dark green": "أخضر غامق", navy: "كحلي", red: "أحمر", beige: "بيج", brown: "بني", indigo: "أزرق غامق", blue: "أزرق", grey: "رمادي", gray: "رمادي", rose: "روز", "rose gold": "روز جولد", limestone: "كريمي", olive: "زيتي", pink: "بينك", purple: "موف" };
const colorAr = c => COLOR_AR[String(c).toLowerCase().trim()] || c;
const imgUrl = u => { u = String(u || "").trim(); const m = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]+)/); return m ? `https://lh3.googleusercontent.com/d/${m[1]}` : (u.startsWith("http") || u.startsWith("/") ? u : "/" + u); };

function model(d) {
  const S = d.settings || {};
  const site = String(S.site_url || "https://eleven-eg.pages.dev").replace(/\/$/, "");
  const cols = d.collections.map(c => ({ h: String(c.handle).trim(), ar: c["الاسم بالعربي"], en: c["الاسم بالإنجليزي"] || c["الاسم بالعربي"], order: num(c["الترتيب"]), home: truthy(c["في الرئيسية"]), menu: truthy(c["في القائمة"]), menuOrder: num(c["ترتيب القائمة"]) }))
    .filter(c => c.h).sort((a, b) => a.order - b.order);
  const products = d.products.filter(p => p.handle && truthy(p["ظاهر في الموقع"])).map(p => {
    const h = String(p.handle).trim();
    const v = d.variants.filter(x => String(x.handle).trim() === h).map(x => ({ c: String(x["اللون"] ?? "").trim(), s: String(x["المقاس"] ?? "").trim(), p: num(x["السعر"]), cp: num(x["السعر قبل الخصم"]), q: num(x["المخزون"]) })).filter(x => x.p > 0);
    const img = d.images.filter(x => String(x.handle).trim() === h && x["رابط الصورة"]).sort((a, b) => num(a["الترتيب"]) - num(b["الترتيب"])).map(x => ({ src: imgUrl(x["رابط الصورة"]), c: String(x["اللون"] ?? "").trim() }));
    const avail = v.filter(x => x.q > 0);
    const min = (avail.length ? avail : v).reduce((m, x) => (!m || x.p < m.p ? x : m), null);
    return { h, ta: p["الاسم بالعربي"] || h, t: p["الاسم بالإنجليزي"] || p["الاسم بالعربي"] || h, c: String(p["الأقسام"] || "").split(/[,،]/).map(s => s.trim()).filter(Boolean), da: p["الوصف بالعربي"] || "", d: p["الوصف بالإنجليزي"] || "", order: num(p["الترتيب"]) || 999, v, img, min, inStock: avail.length > 0, colors: [...new Set(v.map(x => x.c).filter(Boolean))], sizes: [...new Set(v.map(x => x.s).filter(Boolean))] };
  }).filter(p => p.v.length).sort((a, b) => a.order - b.order);
  const shipping = d.shipping.map(r => ({ g: String(r["المحافظة"]).trim(), p: num(r["سعر الشحن"]) })).filter(r => r.g);
  return { S, site, cols, menu: cols.filter(c => c.menu).sort((a, b) => a.menuOrder - b.menuOrder), products, shipping, mq1: String(S.marquee_1 || "").trim(), mq1l: String(S.marquee_1_link || "").trim(), mq2: String(S.marquee_2 || "").trim(), mq2l: String(S.marquee_2_link || "").trim(), heroText: String(S.hero_text || "").trim(), heroVideos: String(S.hero_videos || "").split(",").map(x => x.trim()).filter(Boolean).map(imgUrl), wa: String(S.whatsapp || "201055462277").replace(/\D/g, ""), freeQty: num(S.free_shipping_qty), pixel: String(S.meta_pixel_id || "").replace(/\D/g, ""), gtag: String(S.google_tag_id || "").split(",").map(x => x.trim()).filter(x => /^(AW|G|GT)-[A-Z0-9]+$/i.test(x)) };
}

const money = n => `${Number(n).toLocaleString("en-US")} ج.م`;
const price = (v) => `<div class="price"><span class="now">${money(v.p)}</span>${v.cp > v.p ? `<s>${money(v.cp)}</s>` : ""}</div>`;
const T = (ar, en) => `<span class="ar">${ar}</span><span class="en">${en}</span>`;

function marquee(items, link, cls) {
  if (!items.length) return "";
  const one = items.flatMap(t => String(t).split("•")).map(t => t.trim()).filter(Boolean).map(t => `<span class="mq-item" dir="auto">${esc(t)}</span><span class="mq-dot">•</span>`).join("");
  const inner = `<div class="mq-track">${one.repeat(4)}</div><div class="mq-track" aria-hidden="true">${one.repeat(4)}</div>`;
  return link ? `<a class="marquee ${cls}" href="${esc(link)}">${inner}</a>` : `<div class="marquee ${cls}">${inner}</div>`;
}
function carousel(title, href, list, count) {
  return `<section class="sec"><div class="sec-h"><h2>${title}</h2><div class="car-nav"><a href="${href}">${T("عرض الكل", "View all")} (${count})</a><button type="button" class="arrow" data-dir="prev" aria-label="السابق">‹</button><button type="button" class="arrow" data-dir="next" aria-label="التالي">›</button></div></div><div class="carousel">${list.map(card).join("")}</div></section>`;
}
function card(p) {
  const im = p.img[0];
  const byColor = p.colors.map(c => p.img.find(i => i.c === c)).filter(Boolean);
  const list = [...new Set([...byColor, ...p.img].map(i => i.src))].slice(0, 5);
  const imgs = list.map((s, i) => `<img src="${esc(s)}" alt="${i ? "" : esc(p.ta)}" loading="lazy"${i ? ' aria-hidden="true"' : ""}>`).join("");
  return `<a class="card" href="/products/${p.h}/"><div class="ph"${list.length > 1 ? " data-slides" : ""}>${im ? `<div class="slides">${imgs}</div>` : ""}${p.min.cp > p.min.p ? `<span class="badge">${T("خصم", "Sale")}</span>` : ""}${!p.inStock ? `<span class="badge" style="background:#6E6A63">${T("خلصت", "Sold out")}</span>` : `<button type="button" class="qa" data-h="${p.h}" aria-label="أضف للسلة"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/><path d="M12 12v5M9.5 14.5h5"/></svg></button>`}</div><h3>${T(esc(p.ta), esc(p.t))}</h3>${price(p.min)}</a>`;
}

function layout(M, { title, desc, canonical, body, head = "", active = "", og = "", full = false }) {
  const gtagJs = M.gtag.length ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${M.gtag[0]}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());${M.gtag.map(id => `gtag('config','${id}');`).join("")}</script>` : "";
  const pixel = M.pixel ? `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${M.pixel}');fbq('track','PageView');</script>` : "";
  const store = { wa: M.wa, freeQty: M.freeQty, api: API_URL, shipping: M.shipping };
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${M.site}${canonical}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Eleven">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${M.site}${canonical}">${og}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;900&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/style.css?v=${V}">
<script>try{var l=localStorage.getItem("eleven-lang");if(l)l=l.replace(/"/g,"");if(!l&&!/bot|crawl|spider|slurp|inspection|lighthouse|facebookexternalhit/i.test(navigator.userAgent)){var b=(navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||"ar"]).join(",");l=/(^|,)ar/i.test(b)?"ar":"en"}if(l==="en"){document.documentElement.lang="en";document.documentElement.dir="ltr"}}catch(e){}</script>
${gtagJs}${pixel}${head}
</head>
<body>
<header><div class="wrap"><div class="hd">
<button class="icon-btn plain" id="menuBtn" type="button" aria-label="Menu"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
<button class="icon-btn plain" id="searchBtn" type="button" aria-label="Search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></button>
<div class="sp"></div><a class="logo" href="/" aria-label="Eleven">ELEVEN</a><div class="sp"></div>
<button class="icon-btn plain" id="langBtn" type="button">${T("EN", "ع")}</button>
<button class="icon-btn" id="cartBtn" type="button" aria-label="Cart"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 8h14l-1.2 11.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 8Z"/><path d="M9 10V7a3 3 0 0 1 6 0v3"/></svg><span class="cart-count" id="cartCount">0</span></button>
</div>
<nav class="mainnav" aria-label="القائمة"><a href="/" aria-current="${active === "home"}">${T("الرئيسية", "Home")}</a>${M.menu.map(c => `<a href="/collections/${c.h}/" aria-current="${active === c.h}">${T(esc(c.ar), esc(c.en))}</a>`).join("")}</nav>
</div></header>
${marquee(M.mq1 ? [M.mq1, M.freeQty ? `اشترِ ${M.freeQty} قطع والشحن عليك مجاني` : ""].filter(Boolean) : (M.freeQty ? [`اشترِ ${M.freeQty} قطع والشحن عليك مجاني`, "توصيل لكل مصر"] : []), M.mq1l, "mq-top")}
<nav class="menu-drawer" id="menuDrawer" aria-hidden="true" aria-label="Menu"><div class="dr-h"><span class="logo">ELEVEN</span><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div>
<ul><li><a href="/"><span class="mi-img mi-home">E</span><span>${T("الرئيسية", "Home")}</span><span class="chev">‹</span></a></li>${M.menu.map(c => { const p = M.products.find(x => x.c.includes(c.h) && x.img[0]); return `<li><a href="/collections/${c.h}/" aria-current="${active === c.h}">${p ? `<img class="mi-img" src="${esc(p.img[0].src)}" alt="" loading="lazy">` : `<span class="mi-img"></span>`}<span>${T(esc(c.ar), esc(c.en))}</span><span class="chev">‹</span></a></li>`; }).join("")}</ul>
<p class="menu-sub">${T("كل الأقسام", "All collections")}</p><div class="menu-chips">${M.cols.filter(c => !c.menu).map(c => `<a class="chip" href="/collections/${c.h}/">${T(esc(c.ar), esc(c.en))}</a>`).join("")}</div>
<p class="menu-sub"><a href="https://wa.me/${M.wa}" target="_blank" rel="noopener">${T("كلّمنا على واتساب", "Chat on WhatsApp")}</a></p></nav>
<div class="search-panel" id="searchPanel" aria-hidden="true"><div class="wrap"><div class="search-row"><input type="search" id="searchInput" placeholder="ابحث عن منتج... / Search" autocomplete="off"><button type="button" class="icon-btn" data-close aria-label="Close">✕</button></div><div id="searchResults" class="search-results"></div></div></div>
<main${full ? ' class="home"' : ' class="wrap"'}>${body}</main>
<footer><div class="wrap cols">
<div><span class="logo f-logo">ELEVEN</span><p>${T("ستايل بيتكلم. وجودة بتعيش. هوديز قطن 100% بخامة وتقفيل الأوريجنال.", "Style that speaks. Quality that lasts. 100% cotton hoodies with original-grade fabric and finishing.")}</p><p class="f-tag">ELEVEN — Wear Your Identity.</p></div>
<div><h4>${T("تسوّق", "Shop")}</h4><ul class="f-links">${[...M.menu, ...M.cols.filter(c => ["men-winter-collection", "women-winter-collection"].includes(c.h))].map(c => `<li><a href="/collections/${c.h}/">${T(esc(c.ar), esc(c.en))}</a></li>`).join("")}</ul></div>
<div><h4>${T("عن Eleven", "About us")}</h4><ul class="f-links"><li><a href="/pages/about-us/">${T("عن Eleven", "About us")}</a></li><li><a href="/pages/send-e-mail/">${T("تواصل معانا", "Contact us")}</a></li><li><a href="/pages/exchange-policy/">${T("سياسة الشحن والاستبدال", "Shipping policy")}</a></li><li><a href="/pages/privacy-policy/">${T("سياسة الخصوصية", "Privacy policy")}</a></li><li><a href="/pages/sizing-chart/">${T("جدول المقاسات", "Size chart")}</a></li></ul></div>
<div><h4>${T("تواصل معانا", "Contact us")}</h4><ul class="f-links"><li><a href="https://wa.me/${M.wa}" target="_blank" rel="noopener">${T("واتساب", "WhatsApp")}: <bdo dir="ltr">+${M.wa.replace(/^20/, "20 ")}</bdo></a></li><li><a href="mailto:${PG.contact.email}" dir="ltr">${PG.contact.email}</a></li><li>${T(PG.contact.hours_ar, PG.contact.hours_en)}</li><li>${T(PG.contact.addr_ar, PG.contact.addr_en)}</li></ul></div>
</div>
<div class="wrap f-bottom"><span>© ${new Date().getFullYear()} Eleven</span><span class="f-pol"><a href="/policies/refund-policy/">${T("الاستبدال والاسترجاع", "Refund policy")}</a><a href="/pages/privacy-policy/">${T("الخصوصية", "Privacy policy")}</a><a href="/pages/exchange-policy/">${T("الشحن", "Shipping policy")}</a><a href="/pages/send-e-mail/">${T("بيانات التواصل", "Contact information")}</a><a href="/policies/legal-notice/">${T("بيانات قانونية", "Legal notice")}</a></span></div></footer>
<a class="wa-float" href="https://wa.me/${M.wa}?text=${encodeURIComponent("أهلاً Eleven، عايز أسأل عن منتج")}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg width="30" height="30" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.7 14.9L2 22l5.3-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3.1.8.8-3-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3Z"/></svg></a>
<div class="scrim" id="scrim"></div><aside class="drawer" id="drawer" aria-hidden="true"></aside><div class="toast" id="toast" role="status"></div>
<script>window.STORE=${JSON.stringify(store).replace(/</g, "\\u003c")};</script>
<script src="/assets/products.js?v=${V}" defer></script>
<script src="/assets/app.js?v=${V}" defer></script>
</body></html>`;
}

function splitDesc(html) {
  if (!strip(html)) return "";
  const parts = String(html).split(/<h3[^>]*>/i);
  return parts.map((part, i) => {
    if (i === 0) return strip(part) ? `<div class="box">${part}</div>` : "";
    const [h, ...rest] = part.split(/<\/h3>/i);
    return `<div class="box"><h3>${h}</h3>${rest.join("")}</div>`;
  }).join("");
}

function home(M) {
  const vids = M.heroVideos.length ? M.heroVideos : [];
  const fallbackImgs = M.products.filter(p => p.img[0]).slice(0, 2);
  const media = vids.length ? vids.map((v, i) => `<div class="hv${i ? " hv2" : ""}"><video src="${esc(v)}" autoplay muted loop playsinline preload="${i ? "none" : "metadata"}"></video></div>`).join("") : fallbackImgs.map((p, i) => `<div class="hv${i ? " hv2" : ""}"><img src="${esc(p.img[0].src)}" alt="${esc(p.ta)}"></div>`).join("");
  const firstMenu = M.menu[0] || M.cols[0];
  let html = `<section class="hero2"><div class="hero-media">${media}</div><div class="hero-over">
  ${M.heroText ? `<a class="marquee mq-hero" href="https://wa.me/${M.wa}?text=${encodeURIComponent("أهلاً، عايز أطلب تصميم خاص")}" target="_blank" rel="noopener"><div class="mq-track">${`<span class="mq-item">${esc(M.heroText)}</span>`.repeat(6)}</div><div class="mq-track" aria-hidden="true">${`<span class="mq-item">${esc(M.heroText)}</span>`.repeat(6)}</div></a>` : ""}
  ${firstMenu ? `<a class="btn hero-btn" href="/collections/${firstMenu.h}/">${T("تسوّق الآن", "Shop now")}</a>` : ""}</div>
  <h1 class="sr-only">Eleven | هوديز قطن 100% بخامة وتقفيل الأوريجنال</h1></section>`;
  if (M.mq2) html += marquee([M.mq2], M.mq2l, "mq-second");
  for (const c of M.cols.filter(c => c.home)) {
    const list = M.products.filter(p => p.c.includes(c.h));
    if (!list.length) continue;
    html += carousel(T(esc(c.ar), esc(c.en)), `/collections/${c.h}/`, list.slice(0, 12), list.length);
  }
  return layout(M, { title: "Eleven | هوديز قطن 100% بخامة وتقفيل الأوريجنال", desc: "Eleven: هوديز رجالي وحريمي وأطفال قطن 100%، تصميمات جديدة وأندية رياضية وعربيات. توصيل لكل مصر.", canonical: "/", body: html, full: true, active: "home" });
}

function collection(M, c) {
  const list = M.products.filter(p => p.c.includes(c.h));
  const body = `<p class="crumb"><a href="/">${T("الرئيسية", "Home")}</a> / ${T(esc(c.ar), esc(c.en))}</p><section class="sec"><div class="sec-h"><h1 style="margin:0;font-size:clamp(22px,5vw,30px)">${T(esc(c.ar), esc(c.en))}</h1><span class="note">${list.length}</span></div>${list.length ? `<div class="grid">${list.map(card).join("")}</div>` : `<p class="empty">${T("مفيش منتجات هنا دلوقتي.", "No products here yet.")}</p>`}</section>`;
  return layout(M, { title: `${c.ar} | Eleven`, desc: `${c.ar} من Eleven: هوديز قطن 100% بخامة وتقفيل الأوريجنال. توصيل لكل مصر.`, canonical: `/collections/${c.h}/`, body, active: c.h });
}

function product(M, p) {
  const desc = strip(p.da).slice(0, 155) || `${p.ta} من Eleven، قطن 100%.`;
  const url = `${M.site}/products/${p.h}/`;
  const abs = s => s.startsWith("http") ? s : M.site + s;
  const ld = { "@context": "https://schema.org", "@type": "ProductGroup", name: p.ta, description: strip(p.da || p.d).slice(0, 5000), url, brand: { "@type": "Brand", name: "Eleven" }, productGroupID: p.h, image: p.img.map(i => abs(i.src)), variesBy: [p.colors.length ? "https://schema.org/color" : null, p.sizes.length ? "https://schema.org/size" : null].filter(Boolean),
    hasVariant: p.v.map(v => ({ "@type": "Product", name: `${p.ta} ${[v.c, v.s].filter(Boolean).join(" ")}`.trim(), sku: [p.h, v.c, v.s].filter(Boolean).join("-"), color: v.c || undefined, size: v.s || undefined, image: abs((p.img.find(i => i.c && i.c === v.c) || p.img[0] || { src: "" }).src), offers: { "@type": "Offer", url, priceCurrency: "EGP", price: v.p, availability: v.q > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", itemCondition: "https://schema.org/NewCondition" } })) };
  const data = { h: p.h, ta: p.ta, t: p.t, v: p.v, img: p.img, colors: p.colors, sizes: p.sizes };
  const main = p.img[0];
  const body = `<p class="crumb"><a href="/">${T("الرئيسية", "Home")}</a>${p.c[0] && M.cols.find(c => c.h === p.c[0]) ? ` / <a href="/collections/${p.c[0]}/">${T(esc(M.cols.find(c => c.h === p.c[0]).ar), esc(M.cols.find(c => c.h === p.c[0]).en))}</a>` : ""}</p>
<div class="pd"><div><div class="gal-main">${main ? `<img id="mainImg" src="${esc(main.src)}" alt="${esc(p.ta)}">` : ""}</div>${p.img.length > 1 ? `<div class="thumbs">${p.img.map((im, i) => `<button type="button" aria-pressed="${i === 0}" data-i="${i}"><img src="${esc(im.src)}" alt="${esc(p.ta)} ${i + 1}" loading="lazy"></button>`).join("")}</div>` : ""}</div>
<div class="info"><h1>${T(esc(p.ta), esc(p.t))}</h1><div id="priceBox">${price(p.min)}</div>
${p.sizes.length ? `<div class="opt"><div class="opt-l">${T("المقاس", "Size")} <span id="selS"></span></div><div class="vals" id="sizes">${p.sizes.map(s => `<button type="button" class="val" data-k="s" data-v="${esc(s)}" aria-pressed="false">${esc(s)}</button>`).join("")}</div></div>` : ""}
${p.colors.length ? `<div class="opt"><div class="opt-l">${T("اللون", "Colour")} <span id="selC"></span></div><div class="vals" id="colors">${p.colors.map(c => `<button type="button" class="val" data-k="c" data-v="${esc(c)}" aria-pressed="false">${T(esc(colorAr(c)), esc(c))}</button>`).join("")}</div></div>` : ""}
<div class="opt"><div class="opt-l">${T("الكمية", "Quantity")}</div><div class="qty"><button type="button" id="qm" aria-label="-">−</button><span id="qv">1</span><button type="button" id="qp" aria-label="+">+</button></div></div>
<div class="stock-note" id="stockNote">${p.inStock ? "" : T("المنتج ده خلص حاليًا", "This item is sold out")}</div>
<div class="buy"><button type="button" class="btn" id="addBtn">${T("أضف للسلة", "Add to cart")}</button><button type="button" class="btn wa" id="nowBtn">${T("اطلب الآن", "Order now")}</button></div>
<div class="ship"><div class="box"><h3>${T("التوصيل", "Delivery")}</h3><p>${T(`لكل محافظات مصر، والشحن مجاني لما تشتري ${M.freeQty} قطع`, `To every governorate in Egypt, free shipping on ${M.freeQty} pieces`)} <a href="/pages/exchange-policy/">${T("أسعار الشحن", "Shipping prices")}</a></p></div><div class="box"><h3>${T("الاستبدال", "Exchanges")}</h3><p>${T("الاستبدال خلال 48 ساعة من الاستلام، والاسترجاع وقت الاستلام مع المندوب", "Exchange within 48 hours of delivery; returns while checking the order with the courier")}</p></div></div>
<div class="boxes"><div class="ar">${splitDesc(p.da)}</div><div class="en">${splitDesc(p.d || p.da)}</div></div>
</div></div>
${(() => { const rel = M.products.filter(x => x.h !== p.h && x.c.some(c => p.c.includes(c))).slice(0, 10); return rel.length ? carousel(T("ممكن يعجبك كمان", "You may also like"), `/collections/${p.c[0] || ""}/`, rel, rel.length) : ""; })()}
<script>window.PRODUCT=${JSON.stringify(data).replace(/</g, "\\u003c")};</script>`;
  const og = main ? `<meta property="og:image" content="${esc(abs(main.src))}"><meta property="product:price:amount" content="${p.min.p}"><meta property="product:price:currency" content="EGP">` : "";
  return layout(M, { title: `${p.ta} | Eleven`, desc, canonical: `/products/${p.h}/`, body, og, head: `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` });
}

function page(M, pg) {
  let extra = "";
  if (pg.contact) extra = `<ul class="contact-list"><li><b>${T("واتساب", "WhatsApp")}:</b> <a href="https://wa.me/${M.wa}" target="_blank" rel="noopener" dir="ltr">+${M.wa.replace(/^20/, "20 ")}</a></li><li><b>${T("الإيميل", "E-mail")}:</b> <a href="mailto:${PG.contact.email}" dir="ltr">${PG.contact.email}</a></li><li><b>${T("مواعيد العمل", "Open hours")}:</b> ${T(PG.contact.hours_ar, PG.contact.hours_en)}</li><li><b>${T("العنوان", "Address")}:</b> ${T(PG.contact.addr_ar, PG.contact.addr_en)}</li></ul><p><a class="btn" href="https://wa.me/${M.wa}" target="_blank" rel="noopener">${T("كلّمنا على واتساب", "Chat on WhatsApp")}</a></p>`;
  if (pg.shipping) extra = `<h3>${T("أسعار الشحن", "Shipping prices")}</h3><table class="ship-t"><thead><tr><th>${T("المحافظة", "Governorate")}</th><th>${T("سعر الشحن", "Shipping")}</th></tr></thead><tbody>${M.shipping.map(r => `<tr><td>${esc(r.g)}</td><td>${r.p} ${T("ج.م", "EGP")}</td></tr>`).join("")}</tbody></table>${M.freeQty ? `<p><strong>${T(`الشحن مجاني لما تشتري ${M.freeQty} قطع أو أكتر.`, `Free shipping when you buy ${M.freeQty} or more pieces.`)}</strong></p>` : ""}`;
  const html = pg.shipping ? extra + T(pg.ar_html, pg.en_html) : T(pg.ar_html || "", pg.en_html || "") + extra;
  const body = `<p class="crumb"><a href="/">${T("الرئيسية", "Home")}</a> / ${T(esc(pg.ar), esc(pg.en))}</p><article class="rte"><h1>${T(esc(pg.ar), esc(pg.en))}</h1>${html}</article>`;
  return layout(M, { title: `${pg.ar} | Eleven`, desc: strip(pg.ar_html || pg.ar).slice(0, 155), canonical: pg.path, body });
}

function csvCell(s) { s = String(s ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
function feed(M) {
  const head = ["id", "item_group_id", "title", "description", "availability", "condition", "price", "sale_price", "link", "image_link", "additional_image_link", "brand", "color", "size", "gender", "age_group", "google_product_category"];
  const rows = [head];
  for (const p of M.products) for (const v of p.v) {
    const img = (p.img.find(i => i.c && i.c === v.c) || p.img[0] || { src: "" }).src;
    const abs = s => s.startsWith("http") ? s : M.site + s;
    const rawId = [p.h, v.c, v.s].filter(Boolean).join("-").replace(/\s+/g, "_");
    const fid = rawId.length <= 50 ? rawId : rawId.slice(0, 41) + "-" + crypto.createHash("md5").update(rawId).digest("hex").slice(0, 8);
    rows.push([fid, p.h.length <= 50 ? p.h : p.h.slice(0, 41) + "-" + crypto.createHash("md5").update(p.h).digest("hex").slice(0, 8), `${p.ta}${v.c ? " - " + colorAr(v.c) : ""}${v.s ? " - " + v.s : ""}`, strip(p.da || p.d).slice(0, 4900) || p.ta, v.q > 0 ? "in stock" : "out of stock", "new", `${v.cp > v.p ? v.cp : v.p}.00 EGP`, v.cp > v.p ? `${v.p}.00 EGP` : "", `${M.site}/products/${p.h}/`, img ? abs(img) : "", p.img.filter(i => i.src !== img).slice(0, 5).map(i => abs(i.src)).join(","), "Eleven", v.c ? colorAr(v.c) : "", v.s, p.c.includes("kids-fashion") ? "unisex" : p.c.some(h => /women/.test(h)) ? "female" : p.c.some(h => /^men-/.test(h)) ? "male" : "unisex", p.c.includes("kids-fashion") ? "kids" : "adult", "Apparel & Accessories > Clothing"]);
  }
  return rows.map(r => r.map(csvCell).join(",")).join("\n");
}

function write(f, s) { const p = path.join(OUT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); }

const M = model(await loadData());
const PG = JSON.parse(fs.readFileSync("data/pages.json", "utf8"));
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync("static", OUT, { recursive: true });
fs.mkdirSync(path.join(OUT, "assets"), { recursive: true });
fs.copyFileSync("src/style.css", path.join(OUT, "assets/style.css"));
fs.copyFileSync("src/app.js", path.join(OUT, "assets/app.js"));
fs.writeFileSync(path.join(OUT, "assets/products.js"), "window.PDATA=" + JSON.stringify(Object.fromEntries(M.products.map(p => [p.h, { h: p.h, ta: p.ta, t: p.t, v: p.v, img: p.img.slice(0, 6), colors: p.colors, sizes: p.sizes }]))).replace(/</g, "\\u003c") + ";");
write("index.html", home(M));
for (const c of M.cols) write(`collections/${c.h}/index.html`, collection(M, c));
for (const p of M.products) write(`products/${p.h}/index.html`, product(M, p));
for (const pg of PG.pages) write(pg.path.replace(/^\//, "") + "index.html", page(M, pg));
write("404.html", layout(M, { title: "الصفحة مش موجودة | Eleven", desc: "", canonical: "/404", body: `<p class="empty">${T("الصفحة دي مش موجودة.", "Page not found.")} <a href="/">${T("ارجع للرئيسية", "Back home")}</a></p>` }));
const urls = ["/", ...M.cols.map(c => `/collections/${c.h}/`), ...M.products.map(p => `/products/${p.h}/`), ...PG.pages.map(p => p.path)];
write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${M.site}${u}</loc></url>`).join("")}</urlset>`);
write("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${M.site}/sitemap.xml\n`);
write("feed.csv", feed(M));
write("_redirects", ["/collections/all / 301", "/collections/:c/products/:p /products/:p/ 301", "/policies/privacy-policy /pages/privacy-policy/ 301", "/policies/shipping-policy /pages/exchange-policy/ 301", "/policies/contact-information /pages/send-e-mail/ 301", "/policies/terms-of-service /policies/refund-policy/ 302", "/pages/reviews / 302", "/pages/women /collections/women-winter-collection/ 301", "/pages/men-collection /collections/men-winter-collection/ 301", "/pages/best-selling /collections/best-selling/ 301", "/pages/oversize / 302", "/cart / 302", "/account / 302", "/account/* / 302", "/search / 302"].join("\n") + "\n");
write("_headers", "/feed.csv\n  Content-Type: text/csv; charset=utf-8\n  Cache-Control: max-age=600\n/assets/*\n  Cache-Control: public, max-age=3600\n/images/*\n  Cache-Control: public, max-age=604800\n");
console.log(`built ${M.products.length} products, ${M.cols.length} collections`);
