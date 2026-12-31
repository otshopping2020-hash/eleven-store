(() => {
  const S = window.STORE || {}, P = window.PRODUCT || null;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ar = () => document.documentElement.lang !== "en";
  const t = (a, e) => (ar() ? a : e);
  const money = n => `${Number(n).toLocaleString("en-US")} ${t("ج.م", "EGP")}`;
  const COLOR_AR = { black: "أسود", white: "أبيض", burgundy: "برجندي", "emerald green": "أخضر زمردي", green: "أخضر", "dark green": "أخضر غامق", navy: "كحلي", red: "أحمر", beige: "بيج", brown: "بني", indigo: "أزرق غامق", blue: "أزرق", grey: "رمادي", gray: "رمادي", rose: "روز", "rose gold": "روز جولد", limestone: "كريمي", olive: "زيتي", pink: "بينك", purple: "موف" };
  const cName = c => (ar() ? COLOR_AR[String(c).toLowerCase()] || c : c);
  const fbq = (...a) => { try { window.fbq && window.fbq(...a); } catch (e) {} };
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  let cart = store.get("eleven-cart2", []);
  const saveCart = () => { store.set("eleven-cart2", cart); $("#cartCount").textContent = cart.reduce((s, i) => s + i.qty, 0); };
  function toast(m) { const el = $("#toast"); el.textContent = m; el.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2000); }

  /* language */
  function setLang(l) { document.documentElement.lang = l; document.documentElement.dir = l === "ar" ? "rtl" : "ltr"; store.set("eleven-lang", l); try { localStorage.setItem("eleven-lang", l); } catch (e) {} if (P) renderProduct(); }
  $("#langBtn").onclick = () => setLang(ar() ? "en" : "ar");
  saveCart();

  /* product page */
  let sel = { c: "", s: "" }, qty = 1;
  if (P) {
    if (P.colors.length === 1) sel.c = P.colors[0];
    if (P.sizes.length === 1) sel.s = P.sizes[0];
    $$(".val").forEach(b => b.onclick = () => { const k = b.dataset.k; sel[k] = sel[k] === b.dataset.v ? "" : b.dataset.v; renderProduct(); });
    $$(".thumbs button").forEach(b => b.onclick = () => showImg(+b.dataset.i));
    $("#qm").onclick = () => { if (qty > 1) { qty--; renderProduct(); } };
    $("#qp").onclick = () => { qty++; renderProduct(); };
    $("#addBtn").onclick = () => { if (addToCart()) toast(t("اتضافت للسلة", "Added to cart")); };
    $("#nowBtn").onclick = () => { if (addToCart()) openCart(true); };
    fbq("track", "ViewContent", { content_ids: [P.h], content_type: "product_group", currency: "EGP", value: Math.min(...P.v.map(v => v.p)) });
    renderProduct();
    if (S.api) fetch(S.api + "?action=stock&h=" + encodeURIComponent(P.h)).then(r => r.json()).then(list => {
      if (!Array.isArray(list)) return;
      P.v.forEach(v => { const x = list.find(l => l.color === v.c && l.size === v.s); v.q = x ? x.qty : 0; if (x && x.price) v.p = x.price; });
      renderProduct();
    }).catch(() => {});
  }
  function current() { return P.v.find(v => v.c === (sel.c || (P.colors.length ? null : "")) && v.s === (sel.s || (P.sizes.length ? null : ""))); }
  function avail(k, val) { return P.v.some(v => v.q > 0 && v[k] === val && (k === "c" ? (!sel.s || v.s === sel.s) : (!sel.c || v.c === sel.c))); }
  function showImg(i) { const im = P.img[i]; if (!im) return; $("#mainImg").src = im.src; $$(".thumbs button").forEach(b => b.setAttribute("aria-pressed", +b.dataset.i === i)); }
  function renderProduct() {
    $$(".val").forEach(b => { const k = b.dataset.k; b.setAttribute("aria-pressed", sel[k] === b.dataset.v); b.disabled = !avail(k, b.dataset.v); });
    if ($("#selS")) $("#selS").textContent = sel.s ? ": " + sel.s : "";
    if ($("#selC")) $("#selC").textContent = sel.c ? ": " + cName(sel.c) : "";
    $("#qv").textContent = qty;
    const v = current();
    const pool = P.v.filter(x => x.q > 0 && (!sel.c || x.c === sel.c) && (!sel.s || x.s === sel.s));
    const show = v || pool.reduce((m, x) => (!m || x.p < m.p ? x : m), null) || P.v[0];
    $("#priceBox").innerHTML = `<div class="price"><span class="now">${money(show.p)}</span>${show.cp > show.p ? `<s>${money(show.cp)}</s>` : ""}</div>`;
    if (sel.c) { const i = P.img.findIndex(im => im.c === sel.c); if (i >= 0) showImg(i); }
    const note = $("#stockNote");
    if (!P.v.some(x => x.q > 0)) note.textContent = t("المنتج ده خلص حاليًا", "This item is sold out");
    else if (v && v.q <= 0) note.textContent = t("الاختيار ده خلص، جرّب مقاس أو لون تاني", "This option is sold out");
    else if (v && v.q < qty) note.textContent = t(`متاح ${v.q} بس`, `Only ${v.q} left`);
    else note.textContent = "";
  }
  function addToCart() {
    const v = current();
    if (!v) { toast(t("اختار المقاس واللون الأول", "Choose your size and colour first")); return false; }
    if (v.q <= 0) { toast(t("الاختيار ده خلص", "This option is sold out")); return false; }
    const key = [P.h, v.c, v.s].join("|");
    const ex = cart.find(i => i.key === key);
    const n = Math.min(v.q, (ex ? ex.qty : 0) + qty);
    if (ex) ex.qty = n; else cart.push({ key, h: P.h, c: v.c, s: v.s, p: v.p, qty: n, ta: P.ta, t: P.t, img: (P.img.find(i => i.c && i.c === v.c) || P.img[0] || {}).src });
    saveCart();
    fbq("track", "AddToCart", { content_ids: [P.h], content_type: "product_group", currency: "EGP", value: v.p * qty });
    return true;
  }

  /* cart + checkout */
  const count = () => cart.reduce((s, i) => s + i.qty, 0);
  const subtotal = () => cart.reduce((s, i) => s + i.qty * i.p, 0);
  const fee = gov => { if (S.freeQty && count() >= S.freeQty) return 0; const r = (S.shipping || []).find(x => x.g === gov); return r ? r.p : null; };
  function openCart(focus) {
    const d = $("#drawer"), n = count(), sum = subtotal();
    d.innerHTML = `<div class="dr-h"><h2>${t("السلة", "Cart")} (${n})</h2><button type="button" class="icon-btn" id="closeCart" aria-label="Close">✕</button></div>
<div class="dr-b">${cart.length ? cart.map((i, k) => `<div class="li">${i.img ? `<img src="${esc(i.img)}" alt="">` : "<span></span>"}<div><h4>${esc(ar() ? i.ta : i.t)}</h4><small>${esc([cName(i.c), i.s].filter(Boolean).join(" / "))} × ${i.qty}</small><div class="price"><span class="now">${money(i.p * i.qty)}</span></div></div><button type="button" class="rm" data-k="${k}">${t("شيل", "Remove")}</button></div>`).join("") : `<p class="empty">${t("السلة فاضية لسه.", "Your cart is empty.")}</p>`}
${cart.length ? `<form class="co" id="co" style="margin-top:16px"><label>${t("الاسم", "Name")}<input name="name" required autocomplete="name"></label><label>${t("رقم الموبايل", "Mobile number")}<input name="phone" required inputmode="tel" autocomplete="tel" dir="ltr" pattern="[0-9+ ]{10,15}"></label><label>${t("المحافظة", "Governorate")}<select name="gov" required><option value=""></option>${(S.shipping || []).map(g => `<option>${esc(g.g)}</option>`).join("")}</select></label><label>${t("العنوان بالتفصيل", "Full address")}<textarea name="addr" rows="2" required autocomplete="street-address"></textarea></label><label>${t("ملاحظات (اختياري)", "Notes (optional)")}<input name="notes"></label></form>` : ""}</div>
${cart.length ? `<div class="dr-f"><div class="progress">${S.freeQty ? (n >= S.freeQty ? t("الشحن مجاني على طلبك 🎉", "Shipping on this order is free 🎉") : t(`ضيف ${S.freeQty - n} ${S.freeQty - n === 1 ? "قطعة" : "قطع"} كمان والشحن يبقى مجاني`, `Add ${S.freeQty - n} more for free shipping`)) : ""}</div>
<div class="sum-row"><span>${t("المنتجات", "Items")}</span><span>${money(sum)}</span></div><div class="sum-row"><span>${t("الشحن", "Shipping")}</span><span id="shipLine">${n >= S.freeQty && S.freeQty ? t("مجاني", "Free") : "—"}</span></div>
<div class="tot"><span>${t("الإجمالي", "Total")}</span><span id="totLine">${money(sum)}</span></div><p class="err" id="coErr" role="alert"></p>
<button class="btn" id="sendSite" form="co" type="submit" value="site">${t("تأكيد الطلب", "Place order")}</button><button class="btn wa" id="sendWa" form="co" type="submit" value="wa">${t("أو كمّل الطلب على واتساب", "Or complete on WhatsApp")}</button></div>` : ""}`;
    d.classList.add("on"); d.setAttribute("aria-hidden", "false"); $("#scrim").classList.add("on");
    $("#closeCart").onclick = closeCart;
    d.querySelectorAll(".rm").forEach(b => b.onclick = () => { cart.splice(+b.dataset.k, 1); saveCart(); openCart(); });
    const f = $("#co");
    if (!f) return;
    f.gov.onchange = () => { const x = fee(f.gov.value); $("#shipLine").textContent = x === null ? "—" : x === 0 ? t("مجاني", "Free") : money(x); $("#totLine").textContent = money(sum + (x || 0)); };
    f.onsubmit = e => { e.preventDefault(); submit(f, (e.submitter && e.submitter.value) || "site"); };
    fbq("track", "InitiateCheckout", { currency: "EGP", value: sum, num_items: n });
    if (focus) f.name.focus();
  }
  async function submit(f, mode) {
    const btns = [$("#sendSite"), $("#sendWa")]; btns.forEach(b => b.disabled = true);
    const btn = mode === "wa" ? $("#sendWa") : $("#sendSite"), label = btn.textContent;
    btn.textContent = t("جاري إرسال الطلب...", "Sending...");
    const fd = Object.fromEntries(new FormData(f));
    const payload = { ...fd, notes: (mode === "wa" ? "[كمّل على واتساب] " : "") + (fd.notes || ""), items: cart.map(i => ({ h: i.h, color: i.c, size: i.s, qty: i.qty })) };
    let res = null;
    if (S.api) {
      try { const r = await fetch(S.api, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) }); res = await r.json(); } catch (e) { res = null; }
    }
    const fail = msg => { $("#coErr").textContent = msg; btns.forEach(b => b.disabled = false); btn.textContent = label; };
    if (res && !res.ok && res.error === "stock") return fail(t(`للأسف خلص من: ${res.items.join("، ")}. شيله من السلة وجرّب تاني.`, `Sold out: ${res.items.join(", ")}. Remove it and try again.`));
    if (mode === "site" && !(res && res.ok)) return fail(t("حصلت مشكلة في إرسال الطلب. جرّب تاني، أو كمّل الطلب على واتساب.", "Something went wrong. Try again, or complete on WhatsApp."));
    const ship = res && res.ok ? res.shipping : (fee(fd.gov) || 0), sub = res && res.ok ? res.subtotal : subtotal(), n = count();
    const lines = cart.map((i, k) => `${k + 1}) ${i.ta}\n   ${[i.c && "اللون: " + (COLOR_AR[i.c.toLowerCase()] || i.c), i.s && "المقاس: " + i.s].filter(Boolean).join(" - ")} × ${i.qty} = ${i.p * i.qty} ج.م`).join("\n");
    fbq("track", "Purchase", { currency: "EGP", value: sub + ship, num_items: n });
    const items = cart.slice();
    cart = []; saveCart();
    if (mode === "wa") {
      const msg = `طلب جديد من موقع Eleven${res && res.ok ? ` رقم ${res.order}` : ""}\n\n${lines}\n\nعدد القطع: ${n}\nالمنتجات: ${sub} ج.م\nالشحن: ${ship ? ship + " ج.م" : "مجاني"}\nالإجمالي: ${sub + ship} ج.م\n\nالاسم: ${fd.name}\nالموبايل: ${fd.phone}\nالمحافظة: ${fd.gov}\nالعنوان: ${fd.addr}${fd.notes ? "\nملاحظات: " + fd.notes : ""}`;
      location.href = `https://wa.me/${S.wa}?text=${encodeURIComponent(msg)}`;
      return;
    }
    const d = $("#drawer");
    d.innerHTML = `<div class="dr-h"><h2>${t("تم استلام طلبك", "Order received")}</h2><button type="button" class="icon-btn" id="closeCart" aria-label="Close">✕</button></div>
<div class="dr-b"><div class="box" style="margin-bottom:14px"><h3>${t("رقم الطلب", "Order number")}: ${res.order}</h3><p>${t(`شكرًا ${esc(fd.name)}! هنتواصل معاك على ${esc(fd.phone)} لتأكيد الطلب، والتوصيل من 2 لـ 5 أيام عمل.`, `Thanks ${esc(fd.name)}! We'll call ${esc(fd.phone)} to confirm. Delivery in 2 to 5 business days.`)}</p></div>
${items.map(i => `<div class="li">${i.img ? `<img src="${esc(i.img)}" alt="">` : "<span></span>"}<div><h4>${esc(ar() ? i.ta : i.t)}</h4><small>${esc([cName(i.c), i.s].filter(Boolean).join(" / "))} × ${i.qty}</small></div><span></span></div>`).join("")}
<div class="sum-row" style="margin-top:12px"><span>${t("المنتجات", "Items")}</span><span>${money(sub)}</span></div><div class="sum-row"><span>${t("الشحن", "Shipping")}</span><span>${ship ? money(ship) : t("مجاني", "Free")}</span></div><div class="tot" style="margin-top:6px"><span>${t("الإجمالي", "Total")}</span><span>${money(sub + ship)}</span></div></div>
<div class="dr-f"><a class="btn" href="/">${t("كمّل تسوّق", "Continue shopping")}</a></div>`;
    $("#closeCart").onclick = closeCart;
  }
  function closeCart() { const d = $("#drawer"); d.classList.remove("on"); d.setAttribute("aria-hidden", "true"); $("#scrim").classList.remove("on"); }
  $("#cartBtn").onclick = () => openCart();
  $("#scrim").onclick = closeCart;
  document.addEventListener("keydown", e => { if (e.key === "Escape") closeCart(); });
})();
