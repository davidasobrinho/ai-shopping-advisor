/* Shopping advisor: storefront snippet.
   Install: <script src="https://<advisor-host>/widget.js" data-shop="store.myshopify.com" defer></script>
   Renders inside Shadow DOM so it never clashes with the theme. The shopper's photo stays in this browser. */
(() => {
  if (window.__advisorLoaded) return;
  window.__advisorLoaded = true;

  const script = document.currentScript;
  const API = new URL(script.src).origin;
  const SHOP = script.dataset.shop || location.hostname;
  const COUNTRY = script.dataset.country || 'US';
  const handle = script.dataset.handle || (location.pathname.match(/\/products\/([^/?#]+)/) || [])[1] || null;
  const DELAY = Number(script.dataset.delay || 3500);
  const KEY = script.dataset.key || '';
  // The brand's own name, never another brand's: the snippet's setting, the theme's site name, or the shop domain.
  const BRAND = (script.dataset.brand || document.querySelector('meta[property="og:site_name"]')?.content || SHOP.split('.')[0]).trim().slice(0, 40);
  const HEADERS = { 'content-type': 'application/json', ...(KEY ? { 'x-advisor-key': KEY } : {}) };
  const getJSON = (path) => fetch(API + path + (path.includes('?') ? '&' : '?') + 'shop=' + encodeURIComponent(SHOP), { headers: HEADERS }).then((r) => r.json());

  if (/[?&]advisor=fresh\b/.test(location.search)) { try { Object.keys(sessionStorage).filter((k) => k.startsWith('adv:')).forEach((k) => sessionStorage.removeItem(k)); } catch {} }
  // Each store keeps its own visit.
  const SAVED = 'adv:' + SHOP.toLowerCase() + ':';
  const store = {
    get(k, d) { try { return JSON.parse(sessionStorage.getItem(SAVED + k)) ?? d; } catch { return d; } },
    set(k, v) { try { sessionStorage.setItem(SAVED + k, JSON.stringify(v)); } catch {} },
  };
  const memory = store.get('memory', { offers: 0, dismissed: false });
  const history = store.get('history', []);
  let photo = null; // data URL, kept in memory only
  let photoAspect = null; // closest supported image shape, so the result keeps the shopper's framing
  let busy = false;
  let focus = null; // the product being discussed, which is not always the page's

  // ---- Brand skin: read the theme, so it feels native without a designer ----
  function skin() {
    const cs = getComputedStyle(document.body);
    const btn = document.querySelector('button[type=submit], .button, .btn, button');
    const bcs = btn ? getComputedStyle(btn) : null;
    const accent = bcs && bcs.backgroundColor && !/rgba\(0, 0, 0, 0\)|transparent/.test(bcs.backgroundColor) ? bcs.backgroundColor : cs.color;
    return {
      font: script.dataset.font || cs.fontFamily || 'Georgia, serif',
      fg: script.dataset.fg || cs.color || '#2c2c2a',
      bg: script.dataset.bg || (/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) ? '#ffffff' : cs.backgroundColor),
      accent: script.dataset.accent || accent || '#2c2c2a',
      radius: script.dataset.radius || (bcs ? bcs.borderRadius : '2px') || '2px',
      // The advisor speaks in the brand's own heading typeface, like a person from the house.
      voice: script.dataset.voiceFont || (() => { const h = document.querySelector('h1, h2, .h1, .h2'); return h ? getComputedStyle(h).fontFamily : ''; })() || cs.fontFamily,
      voiceSize: script.dataset.voiceSize || '15.5px',
    };
  }

  // Its own element name, forced visible: themes like Shopify's Dawn hide every empty div (div:empty),
  // and a Shadow DOM host looks empty to the page.
  const host = document.createElement('advisor-root');
  host.id = 'sobri-advisor';
  host.style.setProperty('display', 'block', 'important');
  host.style.setProperty('position', 'static', 'important');
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: 'open' });
  const s = skin();

  root.innerHTML = `
<style>
:host{all:initial}
*{box-sizing:border-box}
.w{--f:${s.font};--fg:${s.fg};--bg:${s.bg};--ac:${s.accent};--r:${s.radius};--rb:min(var(--r),14px);--v:${s.voice};--vs:${s.voiceSize};font-family:var(--f);color:var(--fg);font-size:15px;line-height:1.5}
.line{position:fixed;right:20px;bottom:20px;z-index:2147483000;max-width:min(440px,calc(100vw - 40px));display:flex;align-items:center;gap:12px;background:var(--bg);color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 18%,transparent);border-radius:var(--rb);padding:12px 14px;cursor:pointer;opacity:0;transform:translateY(8px);transition:opacity .8s ease,transform .8s ease}
.line.on{opacity:1;transform:none}
.line .t{flex:1;font-family:var(--v);font-size:var(--vs)}
.line .x{border:0;background:none;color:var(--fg);opacity:.5;cursor:pointer;font-size:18px;line-height:1;padding:0 2px}
.dot{width:7px;height:7px;border-radius:50%;background:var(--ac);flex:none}
.p{position:fixed;z-index:2147483001;right:0;top:0;height:100%;width:min(420px,100vw);background:var(--bg);border-left:1px solid color-mix(in srgb,var(--fg) 14%,transparent);display:flex;flex-direction:column;transform:translateX(100%);opacity:0;transition:transform .65s cubic-bezier(.16,1,.3,1),opacity .5s ease}
.p.on{transform:none;opacity:1}
@keyframes rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.m>.a:not(.past),.m>.u:not(.past),.m>.cards,.m>.cart,.m>.tasting{animation:rise .6s cubic-bezier(.16,1,.3,1) both}
.chips>*{animation:rise .45s cubic-bezier(.16,1,.3,1) both}
.chips>:nth-child(2){animation-delay:.09s}.chips>:nth-child(3){animation-delay:.18s}.chips>:nth-child(4){animation-delay:.27s}.chips>:nth-child(5){animation-delay:.36s}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
@media (max-width:640px){.p{top:auto;bottom:0;height:88vh;height:88dvh;width:100vw;border-left:0;border-top:1px solid color-mix(in srgb,var(--fg) 14%,transparent);transform:translateY(100%)}.p.on{transform:none}.line{right:12px;bottom:12px}}
.h{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid color-mix(in srgb,var(--fg) 10%,transparent)}
.h b{font-weight:500;letter-spacing:.06em;font-size:13px;text-transform:uppercase}
.h small{opacity:.55;font-size:12px;margin-left:8px}
.h button{border:0;background:none;color:var(--fg);font-size:22px;cursor:pointer;opacity:.6}
.m{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:18px;display:flex;flex-direction:column;gap:14px}
.m>*{flex-shrink:0}
.a{max-width:92%;font-family:var(--v);font-size:var(--vs);line-height:1.55}
.u{align-self:flex-end;max-width:85%;background:color-mix(in srgb,var(--fg) 6%,transparent);padding:8px 12px;border-radius:var(--rb);font-size:14px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{font:inherit;font-size:13px;color:var(--fg);background:none;border:1px solid color-mix(in srgb,var(--fg) 30%,transparent);border-radius:var(--r);padding:7px 12px;cursor:pointer}
.chip:hover{border-color:var(--fg)}
.chip.more{border-color:transparent;padding:7px 4px;text-decoration:underline;text-underline-offset:3px;opacity:.7}
.chip.more:hover{opacity:1;border-color:transparent}
.chip.pri{background:var(--ac);color:var(--bg);border-color:var(--ac)}
.cards{display:flex;gap:10px;overflow-x:auto;overflow-y:hidden;padding-bottom:4px;flex:none}
.card{flex:0 0 140px;font-size:13px}
.card img{width:140px;height:170px;object-fit:cover;border-radius:var(--rb);display:block;background:color-mix(in srgb,var(--fg) 5%,transparent)}
.card .n{margin-top:6px}.card .pr{opacity:.65}
.card .c2{display:flex;gap:6px;margin-top:6px}
.lnk{font:inherit;font-size:12px;background:none;border:0;padding:0;color:var(--fg);text-decoration:underline;text-underline-offset:3px;cursor:pointer;opacity:.8}
.typing{display:flex;gap:5px;padding:6px 0}.typing i{width:5px;height:5px;border-radius:50%;background:var(--fg);opacity:.25;animation:b 1.2s infinite}.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
@keyframes b{0%,100%{opacity:.2}50%{opacity:.7}}
.tasting{border:1px solid color-mix(in srgb,var(--fg) 12%,transparent);border-radius:var(--rb);overflow:hidden}
.tasting .frame{position:relative;aspect-ratio:3/4;background:color-mix(in srgb,var(--fg) 5%,transparent);overflow:hidden}
.tasting .frame.wide{aspect-ratio:3/2}
.tasting img{width:100%;height:100%;object-fit:contain;display:block;cursor:zoom-in}
.zoom{position:fixed;inset:0;z-index:2147483002;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;cursor:zoom-out;padding:16px}
.zoom img{max-width:100%;max-height:100%;object-fit:contain}
.dev img{filter:blur(18px) saturate(.6) brightness(1.08);transform:scale(1.08);animation:dev 16s ease-out forwards}
@keyframes dev{to{filter:blur(6px) saturate(.85) brightness(1.02);transform:scale(1.02)}}
.reveal img{animation:rv 1.4s ease-out}
@keyframes rv{from{filter:blur(10px);opacity:.4}to{filter:none;opacity:1}}
.cap{font-size:12px;opacity:.6;padding:8px 12px 0}
.tools{display:flex;flex-wrap:wrap;gap:14px;margin:6px 12px 10px}
.gone{padding:18px 12px;font-size:13px;opacity:.6}
.zoom .shut{position:absolute;top:14px;right:18px;border:0;background:none;color:#fff;font-size:30px;line-height:1;cursor:pointer}
.tbody{padding:12px;display:flex;flex-direction:column;gap:10px;font-size:14px}
.bphoto{display:flex;flex-direction:column;gap:8px}.bopen{padding:0;border:0;background:none;cursor:zoom-in;display:block}.bopen img{display:block;width:100%;max-height:300px;object-fit:cover;border-radius:var(--rb);background:color-mix(in srgb,var(--fg) 5%,transparent)}.bopen:focus-visible{outline:2px solid var(--ac);outline-offset:2px}
.consent{font-size:12px;opacity:.7}
.f{display:flex;gap:8px;padding:12px 14px;border-top:1px solid color-mix(in srgb,var(--fg) 10%,transparent)}
.f input{flex:1;font:inherit;font-size:14px;color:var(--fg);background:none;border:1px solid color-mix(in srgb,var(--fg) 22%,transparent);border-radius:var(--r);padding:10px 12px;outline:none}
.f input:focus{border-color:var(--fg)}
.f button{font:inherit;font-size:13px;background:var(--ac);color:var(--bg);border:0;border-radius:var(--r);padding:0 16px;cursor:pointer}
.cart{border:1px solid color-mix(in srgb,var(--fg) 12%,transparent);border-radius:var(--rb);padding:12px;font-size:14px;display:flex;flex-direction:column;gap:8px}
.foot{font-size:11px;opacity:.5;text-align:center;padding:0 0 10px}
.launch{position:fixed;right:20px;bottom:20px;z-index:2147482999;display:flex;align-items:center;gap:8px;font:inherit;font-size:14px;background:var(--bg);color:var(--fg);border:1px solid color-mix(in srgb,var(--fg) 22%,transparent);border-radius:999px;padding:10px 16px;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.08);opacity:0;pointer-events:none;transition:opacity .5s ease}
.launch.on{opacity:1;pointer-events:auto}
@media (max-width:640px){.launch{right:12px;bottom:12px}}
.past{opacity:.6}
.note{font-size:12px;opacity:.55;text-align:center}
.thumbs{display:flex;gap:6px;padding:8px 12px 0;overflow-x:auto}
.thumbs img{width:54px;height:54px;object-fit:cover;border-radius:var(--rb);cursor:pointer;opacity:.55;border:1px solid transparent;flex:none}
.thumbs img.on{opacity:1;border-color:var(--fg)}
</style>
<div class="w">
  <button class="launch" aria-label="Open the advisor"><span class="dot"></span><span class="lt"></span></button>
  <div class="line" role="button" tabindex="0" aria-label="Open the advisor"><span class="dot"></span><span class="t"></span><button class="x" aria-label="Dismiss">×</button></div>
  <section class="p" role="dialog" aria-label="Advisor">
    <div class="h"><div><b class="bn"></b><small>Advisor · AI</small></div><button class="close" aria-label="Close">×</button></div>
    <div class="m" aria-live="polite"></div>
    <form class="f"><input name="q" autocomplete="off" placeholder="Ask anything"><button>Send</button></form>
    <div class="foot"></div>
  </section>
</div>`;

  const $ = (q) => root.querySelector(q);
  const line = $('.line'), panel = $('.p'), msgs = $('.m'), launch = $('.launch');
  $('.lt').textContent = 'Ask ' + BRAND;
  // A permanent, quiet way in: always there when the panel and the arrival line are not.
  // A page with its own way in can turn it off with data-launcher="off".
  const showLaunch = () => launch.classList.toggle('on', script.dataset.launcher !== 'off' && !panel.classList.contains('on') && !line.classList.contains('on'));
  $('.bn').textContent = BRAND;
  $('.foot').textContent = 'An AI advisor for ' + BRAND + '. It can make mistakes, and it never takes payment.';
  const abs = (u) => (u && u.startsWith('/') ? API + u : u);

  function log(type, data = {}) {
    fetch(API + '/api/event', { method: 'POST', headers: HEADERS, body: JSON.stringify({ shop: SHOP, type, handle, ...data }), keepalive: true }).catch(() => {});
  }
  async function api(path, body) {
    const r = await fetch(API + path, { method: 'POST', headers: HEADERS, body: JSON.stringify({ shop: SHOP, country: COUNTRY, handle, ...body }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.status);
    return r.json();
  }
  // On the brand's own Shopify store, items go in the store's own bag. Anywhere else, such as a preview page, Shopify creates a separate cart.
  const ROOT = window.Shopify?.routes?.root || '/';
  const onStore = () => !!window.Shopify?.shop && [String(window.Shopify.shop).toLowerCase(), location.hostname.toLowerCase()].includes(SHOP.toLowerCase());
  async function addToBag(item) {
    try {
      const r = await fetch(ROOT + 'cart/add.js', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ items: [{ id: item.variant_id, quantity: item.quantity }], sections: ['cart-icon-bubble', 'cart-drawer'], sections_url: location.pathname }) });
      const added = await r.json().catch(() => ({}));
      if (!r.ok) return { ok: false };
      const bag = await fetch(ROOT + 'cart.js', { headers: { accept: 'application/json' } }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      refreshBag(added.sections || {});
      const checkout = item.code ? ROOT + 'discount/' + encodeURIComponent(item.code) + '?redirect=' + encodeURIComponent(ROOT + 'checkout') : ROOT + 'checkout';
      return { ok: true, title: item.title, size: item.size, code: item.code, bag, checkout_url: new URL(checkout, location.origin).href };
    } catch { return { ok: false }; }
  }
  // Themes based on Dawn draw the bag icon and drawer again. On other themes, they catch up on the next page.
  function refreshBag(sections) {
    for (const [id, from, to] of [['cart-icon-bubble', '.shopify-section', '#cart-icon-bubble'], ['cart-drawer', '#CartDrawer', '#CartDrawer']]) {
      try {
        const next = sections[id] && new DOMParser().parseFromString(sections[id], 'text/html').querySelector(from);
        const old = document.querySelector(to);
        if (next && old) { old.innerHTML = next.innerHTML; if (id === 'cart-drawer') document.querySelector('cart-drawer')?.classList.remove('is-empty'); }
      } catch { /* the item is already in the bag */ }
    }
  }
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const scroll = () => requestAnimationFrame(() => (msgs.scrollTop = msgs.scrollHeight));
  // Show a new block from its top, so a long reply or a tall image is never hidden above the fold.
  const reveal = (node) => requestAnimationFrame(() => { if (!node || !node.isConnected) return scroll(); msgs.scrollTop = Math.max(0, node.offsetTop - msgs.offsetTop - 12); });
  // Images load after layout: when the shopper is near the end, keep the newest content in view.
  // The shopper is in charge of the scroll: auto-scroll never fights a hand that just moved it.
  let handAt = 0;
  ['wheel', 'touchmove', 'keydown'].forEach((t) => msgs.addEventListener(t, () => (handAt = Date.now()), { passive: true }));
  msgs.addEventListener('load', (e) => { if (e.target.tagName === 'IMG' && Date.now() - handAt > 2000 && msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 400) scroll(); }, true);
  // The wheel always scrolls the conversation, never the store page behind it, whatever the theme does.
  panel.addEventListener('wheel', (e) => {
    if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return; // pinch-zoom and sideways card scrolling stay native
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * msgs.clientHeight : e.deltaY;
    e.preventDefault();
    msgs.scrollTop += dy;
    handAt = Date.now();
  }, { passive: false });
  // While the advisor is open on a phone, the page behind it stays still.
  let pageOverflow = null;
  const lockPage = (on) => {
    if (!matchMedia('(max-width:640px)').matches) return;
    const h = document.documentElement;
    if (on && pageOverflow === null) { pageOverflow = h.style.overflow; h.style.overflow = 'hidden'; }
    if (!on && pageOverflow !== null) { h.style.overflow = pageOverflow; pageOverflow = null; }
  };
  // Share the look with a friend: the phone's own share sheet, or a download on a computer.
  async function shareLook(src, title, url) {
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], 'my-look.jpg', { type: blob.type || 'image/jpeg' });
      const text = title + (url ? ' · ' + url : '');
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title, text }); log('share', { via: 'share_sheet' }); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'my-look.jpg'; a.click();
      log('share', { via: 'download' });
    } catch {}
  }
  // The shopper's photo and every image made from it leave this conversation at once.
  function forgetPhoto() {
    photo = null; photoAspect = null; photoKind = null;
    if (lastTasting?.ph) lastTasting = null; // every copy of the photo goes, including the ones kept for changes and another try
    if (lastTry?.ph) lastTry = null;
    msgs.querySelectorAll('.tasting.mine .tools .lnk').forEach((b) => { if (b.textContent === 'Forget my photo') b.remove(); });
    log('photo_forgotten');
    tastingAsk('Done. Your photo is forgotten, and nothing of it was saved by ' + BRAND + '. Should I also remove the images made from it?', [
      ['Keep the images', () => { msgs.appendChild(el('div', 'a', 'They stay in this conversation until you close the page.')); scroll(); }],
      ['Remove them too', () => { msgs.querySelectorAll('.tasting.mine').forEach((b) => { b.replaceChildren(el('div', 'gone', 'Image removed.')); b.classList.remove('mine'); }); log('images_removed'); }],
    ]);
  }
  function zoom(src) {
    const z = el('div', 'zoom'); const i = el('img'); i.src = src; i.alt = 'Full size preview';
    const x = el('button', 'shut', '×'); x.setAttribute('aria-label', 'Close');
    const close = () => { z.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    z.append(i, x); z.onclick = close; document.addEventListener('keydown', esc);
    root.querySelector('.w').appendChild(z);
  }

  function remember(role, text, extra = {}) { history.push({ role, text, ...extra }); store.set('history', history.slice(-20)); }
  const clearChips = () => msgs.querySelectorAll('.chips').forEach((c) => c.remove());

  function addAdvisor(out) {
    clearChips();
    const first = msgs.childElementCount;
    if (out.courtesy) { memory.courtesy_used = true; memory.courtesy_code = out.courtesy.code; store.set('memory', memory); log('courtesy', out.courtesy); }
    if (out.remember) { Object.assign(memory, out.remember); store.set('memory', memory); }
    if (out.show && out.show.length === 1) focus = out.show[0].handle;
    (out.show || []).forEach((p) => { if (p.tryon_mode) modes[p.handle] = p.tryon_mode; titles[p.handle] = p.title; });
    if (out.tasting) focus = out.tasting;
    if (out.say) { msgs.appendChild(el('div', 'a', out.say)); remember('advisor', out.say); }
    if (out.photo) msgs.appendChild(brandPhoto(out.photo));
    if (out.show && out.show.length) msgs.appendChild(cards(out.show));
    if (out.cart) msgs.appendChild(cartCard(out.cart));
    if (out.refine && lastTasting && lastTasting.h === out.refine.handle) runTasting(lastTasting.h, lastTasting.ph, { refine: { base: lastTasting.url, instruction: out.refine.instruction }, checked: true });
    else if (out.refine) msgs.appendChild(tastingOffer(out.refine.handle)); // the image is gone, for example on a new page
    else if (out.retry) {
      const from = out.retry.own ? lastTry : lastTasting;
      const same = from && from.ph && kindOf(out.retry.handle) === kindOf(from.h) ? from.ph : null;
      if (out.retry.own && !same) askPhoto(out.retry.handle); // the photo is gone, for example on a new page
      else runTasting(out.retry.handle, same, { checked: true, person: from && same ? from.person : undefined });
    }
    else if (out.tasting && out.tasting_brand) runTasting(out.tasting, null);
    else if (out.tasting && out.tasting_photo) askPhoto(out.tasting);
    else if (out.tasting) msgs.appendChild(tastingOffer(out.tasting));
    if (out.chips && out.chips.length) msgs.appendChild(chips(out.chips));
    reveal(msgs.children[first]);
  }

  // The brand's own photo, shown with the details. It never replaces them.
  function brandPhoto(p) {
    const box = el('div', 'bphoto');
    const open = el('button', 'bopen'); open.type = 'button'; open.setAttribute('aria-label', 'View the photo of ' + p.title + ' full size');
    const img = el('img'); img.src = abs(p.url); img.alt = p.title; img.loading = 'lazy';
    img.onerror = () => box.remove();
    open.appendChild(img); open.onclick = () => zoom(img.src);
    box.append(open, el('div', 'cap', p.title + (p.checked ? '. Real photo from ' + BRAND + '.' : ". Photo from the store's product page.") + ' It shows how it looks, not how it feels.'));
    return box;
  }

  function chips(list) {
    const box = el('div', 'chips');
    const short = list.every((c) => String(c).length <= 9); // sizes and other short choices stay as buttons
    list.forEach((c, i) => {
      const b = el('button', 'chip' + (i === 0 ? ' pri' : '') + (!short && i >= 2 ? ' more' : ''), c);
      b.onclick = () => { box.remove(); onChip(c); };
      box.appendChild(b);
    });
    return box;
  }

  function onChip(text) {
    // One tap to the Tasting: start on the brand's model or room, offer the shopper's own photo after the reveal.
    if (/^see it (on you|in your hand|in your space|on a model|in a hand|in a real space)/i.test(text) && (focus || handle)) { log('chip', { text, variant: memory.ab || null }); runTasting(focus || handle, null); return; }
    log('chip', { text, variant: memory.ab || null });
    if (/^choose another photo$/i.test(text) && (focus || handle)) { askPhoto(focus || handle); return; }
    send(text);
  }

  function cards(list) {
    const box = el('div', 'cards');
    list.forEach((p) => {
      const c = el('div', 'card');
      const img = el('img'); img.src = p.image; img.alt = p.title; img.loading = 'lazy';
      c.append(img, el('div', 'n', p.title), el('div', 'pr', `$${p.price}${p.price_max && p.price_max !== p.price ? '–' + p.price_max : ''}`));
      const row = el('div', 'c2');
      if (p.tryon_mode && p.tryon_mode !== 'none') { const t = el('button', 'lnk', 'See it'); t.onclick = () => { msgs.appendChild(tastingOffer(p.handle)); scroll(); }; row.appendChild(t); }
      if (p.url) { const v = el('button', 'lnk', 'View'); v.onclick = () => (location.href = p.url); row.appendChild(v); }
      c.appendChild(row);
      box.appendChild(c);
    });
    return box;
  }

  function cartCard(cart) {
    const c = el('div', 'cart');
    if (cart.ok) {
      const total = cart.bag ? ' · Bag total ' + new Intl.NumberFormat('en', { style: 'currency', currency: cart.bag.currency || 'USD' }).format(cart.bag.total_price / 100) : cart.total != null ? ' · $' + cart.total : '';
      c.append(el('div', null, `${cart.title}, ${cart.size}`), el('div', null, 'In your bag' + total));
      if (cart.bag !== undefined && cart.code) c.append(el('div', null, 'Your courtesy is added when you tap Go to checkout.'));
      const b = el('button', 'chip pri', 'Go to checkout');
      b.onclick = () => { if (!/^https:\/\//.test(cart.checkout_url || '')) return; log('checkout', { title: cart.title }); window.open(cart.checkout_url, '_top'); };
      c.appendChild(b);
    } else c.append(el('div', null, cart.messages?.[0] || 'That could not be added right now.'));
    return c;
  }

  // ---- The Tasting ----
  const MODE = { 'on-body': ['On a model', 'On you'], 'in-hand': ['In a hand', 'In your hand'], 'in-space': ['In a real space', 'In your space'] };
  const modes = {}, hints = {}, titles = {};
  const info = {}; // what each product gets: its first two buttons, and whether the brand has its own models or rooms
  const ownOnly = (h) => info[h] && info[h].brand_view === false;
  const brandLabel = (h) => (ownOnly(h) ? "See the store's photos" : (MODE[modeOf(h)] || MODE['on-body'])[0]);
  function modeOf(h) { return modes[h] || (h === handle ? script.dataset.mode : null) || 'on-body'; }
  // Know the product before talking about it: its Tasting mode, the photo it needs, its name.
  async function ensure(h) {
    if (info[h] && modes[h] && titles[h]) return;
    const p = await getJSON('/api/catalog?handle=' + encodeURIComponent(h)).catch(() => ({}));
    if (p.tryon_mode) modes[h] = p.tryon_mode;
    if (p.photo_hint) hints[h] = p.photo_hint;
    if (p.title) { titles[h] = p.title; info[h] = { see: p.see_chip || null, help: p.help_chip || null, brand_view: p.brand_view }; }
  }
  // A photo of a person and a photo of a place are not interchangeable.
  const kindOf = (h) => (modeOf(h) === 'in-space' ? 'space' : 'person');
  let photoKind = null;
  let lastTasting = null; // { h, ph, url }: the last image shown, so "make it looser" edits that image
  let lastTry = null; // { h, ph, person }: the last image asked for, even if it failed, so it can be tried again

  function tastingOffer(h) {
    focus = h;
    const box = el('div', 'tasting');
    const body = el('div', 'tbody');
    box.appendChild(body);
    ensure(h).then(() => {
      body.appendChild(el('div', null, 'How would you like to see it?'));
      const row = el('div', 'chips');
      const b1 = el('button', 'chip pri', brandLabel(h)), b2 = el('button', 'chip', (MODE[modeOf(h)] || MODE['on-body'])[1]);
      b1.onclick = () => { box.remove(); runTasting(h, null); };
      b2.onclick = () => { box.remove(); askPhoto(h); };
      row.append(b1, b2); body.appendChild(row);
      reveal(box);
    });
    log('tasting_offer', { tasting: h });
    return box;
  }

  // What photo works depends on the product: you for clothes, a hand for small things, the right spot for home pieces.
  function photoAsk(h) {
    const m = modeOf(h);
    if (m === 'in-space') return `One photo of ${hints[h] || 'the spot where it would go'}, in daylight.`;
    if (m === 'in-hand') return 'One photo from the chest up, or of a hand, in good light.';
    return 'One photo from the waist up, with one person, in good light.';
  }

  async function askPhoto(h, why) {
    focus = h;
    await ensure(h);
    const box = el('div', 'tasting');
    const body = el('div', 'tbody');
    if (why) body.appendChild(el('div', null, why));
    body.appendChild(el('div', null, photoAsk(h)));
    body.appendChild(el('div', 'consent', 'It stays in your browser, is used only to make this image, and is not saved by ' + BRAND + '. You can forget it at any time. Our image provider may keep a temporary copy for safety checks.' + (kindOf(h) === 'person' ? ' If someone else is in it, make sure they are happy for you to use it.' : '') + ''));
    const input = el('input'); input.type = 'file'; input.accept = 'image/*'; input.style.display = 'none';
    const row = el('div', 'chips');
    const reuse = photo && photoKind === kindOf(h);
    if (reuse) { const same = el('button', 'chip pri', 'Use the same photo'); same.onclick = () => { box.remove(); runTasting(h, photo); }; row.appendChild(same); }
    const pick = el('button', 'chip' + (reuse ? '' : ' pri'), reuse ? 'Choose another photo' : 'Choose a photo');
    pick.onclick = () => input.click();
    const alt = el('button', 'chip', brandLabel(h) + ' instead');
    alt.onclick = () => { box.remove(); runTasting(h, null); };
    input.onchange = async () => { const f = input.files[0]; if (!f) return; photo = await shrink(f); photoKind = kindOf(h); box.remove(); log('photo_given', { mode: modeOf(h) }); runTasting(h, photo); };
    row.append(pick, alt); body.append(row, input); box.appendChild(body);
    msgs.appendChild(box); reveal(box);
  }

  function shrink(file) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const r = c.width / c.height;
        const SHAPES = [['9:16', 9 / 16], ['2:3', 2 / 3], ['3:4', 3 / 4], ['4:5', 4 / 5], ['1:1', 1], ['5:4', 5 / 4], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9]];
        photoAspect = SHAPES.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0];
        res(c.toDataURL('image/jpeg', 0.88));
      };
      img.src = URL.createObjectURL(file);
    });
  }

  function cropTo(dataUrl, box) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => {
        const [y0, x0, y1, x1] = box.map((v) => Math.max(0, Math.min(1000, Number(v) || 0)) / 1000);
        const padX = (x1 - x0) * 0.15, padY = (y1 - y0) * 0.1;
        const sx = Math.max(0, x0 - padX) * img.width, sy = Math.max(0, y0 - padY) * img.height;
        const sw = Math.min(1, x1 + padX) * img.width - sx, sh = Math.min(1, y1 + padY) * img.height - sy;
        if (sw < 64 || sh < 64) return res(dataUrl);
        const c = document.createElement('canvas'); c.width = Math.round(sw); c.height = Math.round(sh);
        c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        const r = c.width / c.height;
        const SHAPES = [['9:16', 9 / 16], ['2:3', 2 / 3], ['3:4', 3 / 4], ['4:5', 4 / 5], ['1:1', 1], ['5:4', 5 / 4], ['4:3', 4 / 3], ['3:2', 3 / 2], ['16:9', 16 / 9]];
        photoAspect = SHAPES.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0];
        res(c.toDataURL('image/jpeg', 0.9));
      };
      img.src = dataUrl;
    });
  }

  // A question from the Tasting itself (which model, which person, does this photo fit), answered with one tap.
  function tastingAsk(text, options) {
    msgs.appendChild(el('div', 'a', text));
    const box = el('div', 'chips');
    options.forEach(([label, fn], i) => { const b = el('button', 'chip' + (i === 0 ? ' pri' : '') + (i >= 2 ? ' more' : ''), label); b.onclick = () => { box.remove(); fn(); }; box.appendChild(b); });
    msgs.appendChild(box); scroll();
  }

  // When an image fails: what they can do next. Never "Love it", and never the cart.
  function afterFailure(h, ph, opts, why) {
    const own = ph ? [['Try again with this photo', () => runTasting(h, ph, { checked: true, person: opts.person })], ['Choose another photo', () => askPhoto(h)]] : [['Try again', () => runTasting(h, null, opts)]];
    const list = [...(why === 'resting' || why === 'declined' ? [] : own), ...(ph && why !== 'declined' ? [[brandLabel(h), () => runTasting(h, null)]] : [])];
    if (!list.length) return;
    const box = el('div', 'chips');
    list.forEach(([label, fn], i) => { const b = el('button', 'chip' + (i === 0 ? ' pri' : '') + (i >= 2 ? ' more' : ''), label); b.onclick = () => { box.remove(); log('reaction', { tasting: h, reaction: label }); fn(); }; box.appendChild(b); });
    msgs.appendChild(box); scroll();
  }
  function failedEvent(h, title, ph, why) {
    lastTasting = null; // never edit an older image in its place
    remember('event', `Tasting failed: ${title}, ${ph ? "on the shopper's own photo" : 'on a model'}. Reason: ${why}. No new image was shown`, { handle: h });
  }

  async function runTasting(h, ph, opts = {}) {
    focus = h;
    lastTry = { h, ph, person: opts.person };
    clearChips();
    await ensure(h);
    const box = el('div', 'tasting dev' + (ph ? ' mine' : ''));
    const frame = el('div', 'frame' + (modeOf(h) === 'in-space' ? ' wide' : ''));
    const img = el('img'); img.alt = '';
    img.onload = () => { if (img.naturalWidth) frame.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight}`; };
    img.onclick = () => { if (box.classList.contains('reveal')) zoom(img.src); };
    if (ph) img.src = ph; // an image with no address shows as broken
    img.onerror = () => frame.remove();
    frame.appendChild(img);
    const cap = el('div', 'cap', ph ? 'Preparing your Tasting…' : 'Preparing it for you…');
    box.append(frame, cap);
    msgs.appendChild(box); reveal(box);
    const t0 = Date.now();
    const title = titles[h] || h;
    try {
      const out = await api('/api/tryon', { handle: h, photo: ph || undefined, aspect: ph ? photoAspect : undefined, model: memory.model, ...opts });

      // The Tasting asks before it spends: which model, which person, or a better photo.
      if (out.status === 'choose_model') {
        box.remove();
        tastingAsk('Which model would you like to see it on?', out.options.map((o) => [o.label, () => { memory.model = o.key; store.set('memory', memory); log('model_chosen', { model: o.key }); runTasting(h, null); }]));
        return;
      }
      if (out.status === 'which_person') {
        box.remove();
        tastingAsk(out.message, [...out.options.map((o) => [o.who.charAt(0).toUpperCase() + o.who.slice(1), async () => { const cut = o.box ? await cropTo(ph, o.box) : ph; runTasting(h, cut, { checked: true }); }]), ['Choose another photo', () => askPhoto(h)]]);
        return;
      }
      if (out.status === 'photo_mismatch') {
        box.remove();
        tastingAsk(out.message, [['Choose another photo', () => askPhoto(h)], [brandLabel(h) + ' instead', () => runTasting(h, null)], ['Use it anyway', () => runTasting(h, ph, { anyway: true, person: opts.person })]]);
        return;
      }

      box.classList.remove('dev'); box.classList.add('reveal');
      const images = (out.images && out.images.length ? out.images : [{ url: out.image }]).filter((x) => x && x.url);
      if (ph && photo && ph !== photo && out.status === 'ok') images.push({ url: photo, label: 'Your photo' });
      const show = (i) => { if (images[i]) img.src = abs(images[i].url); thumbs.querySelectorAll('img').forEach((t, j) => t.classList.toggle('on', j === i)); };
      const thumbs = el('div', 'thumbs');
      if (images.length > 1) images.forEach((x, i) => { const t = el('img'); t.src = abs(x.url); t.alt = ''; t.onclick = () => show(i); thumbs.appendChild(t); });
      show(0);
      if (images.length > 1) box.insertBefore(thumbs, cap);
      const CAPTION = { 'on-body': 'AI preview. Only this product was added. It shows the look, not the exact fit. Small details may differ.', 'in-hand': 'AI preview. It shows the look and the scale, not exact dimensions. Small details may differ.', 'in-space': 'AI preview. It shows the look in a space, not the exact size. Small details may differ.' };
      cap.textContent = out.status === 'ok'
        ? (out.real ? 'Real photos from ' + BRAND + '.' : out.refined ? 'Adjusted preview. It shows the look, not how a size fits.' : CAPTION[modeOf(h)] || CAPTION['on-body']) + (out.note ? ' ' + out.note : '') + (ph && photo && ph !== photo ? ' Cropped to you; your original photo is in the strip.' : '')
        : out.message || '';
      const tools = el('div', 'tools');
      if (images.length) { const full = el('button', 'lnk', 'View full size'); full.onclick = () => zoom(img.src); tools.appendChild(full); }
      if (out.status === 'ok') { const sh = el('button', 'lnk', 'Share'); sh.onclick = () => shareLook(img.src, title, null); tools.appendChild(sh); }
      if (ph) {
        const rm = el('button', 'lnk', 'Remove this image'); rm.onclick = () => { box.replaceChildren(el('div', 'gone', 'Image removed.')); box.classList.remove('mine'); log('image_removed'); }; tools.appendChild(rm);
        const fg = el('button', 'lnk', 'Forget my photo'); fg.onclick = forgetPhoto; tools.appendChild(fg);
      }
      box.appendChild(tools);
      const failed = !['ok'].includes(out.status) && (!!ph || !!opts.refine || (out.attempts || []).length > 0 || out.resting || out.status === 'error' || out.status === 'declined');
      const why = out.resting ? 'resting' : out.status === 'declined' ? 'declined' : out.status === 'error' ? 'error' : 'quality';
      if (!images.length) frame.remove();
      if (out.status === 'ok') lastTasting = { h, ph, url: images[0].url.startsWith('/') ? API + images[0].url : images[0].url };
      log('tasting_shown', { tasting: h, status: out.status, ms: Date.now() - t0, source: ph ? 'shopper' : 'brand', real: !!out.real, refined: !!out.refined });
      if (failed) { failedEvent(h, title, ph, why); afterFailure(h, ph, opts, why); return; }
      remember('event', `Tasting shown: ${title}, ${ph ? "on the shopper's own photo" : out.real ? 'real brand photos' : 'on a model'}${out.status === 'ok' ? '' : ' (fallback to the brand photos)'}`, { handle: h });
      setTimeout(() => {
        const youLabel = { 'on-body': 'Try it on my photo', 'in-hand': 'Try it in my hand', 'in-space': 'Try it in my space' }[modeOf(h)];
        const r = chips(['Love it', 'Not quite', ph ? 'Show me another piece' : youLabel]);
        r.querySelectorAll('.chip').forEach((b) => {
          b.onclick = () => {
            r.remove();
            log('reaction', { tasting: h, reaction: b.textContent });
            if (/^Try it/.test(b.textContent)) { askPhoto(h); return; }
            if (b.textContent === 'Not quite') {
              msgs.appendChild(el('div', 'a', "What's not quite right?"));
              const nq = chips(['Something in the image is off', "The product's color", 'The shape', 'Just not for me']);
              nq.querySelectorAll('.chip').forEach((x) => (x.onclick = () => {
                nq.remove();
                log('reaction', { tasting: h, reaction: 'Not quite: ' + x.textContent });
                if (x.textContent === 'Something in the image is off') {
                  const base = lastTasting && lastTasting.h === h ? lastTasting.url : null;
                  const edit = (instruction) => () => runTasting(h, ph, { refine: { base, instruction }, checked: true });
                  tastingAsk('What should I change in the image? Pick one, or tell me in your own words.', [
                    ...(base ? [['Match the colours to the product', edit('Make every colour on the product match the real product exactly, especially the small details.')], ['A bit looser', edit('Show the garment with a slightly looser, more relaxed drape.')], ['A bit closer', edit('Show the garment with a slightly closer fit.')]] : []),
                    ["See the brand's photos", () => runTasting(h, null)],
                  ]);
                  return;
                }
                send(x.textContent, `Not quite, after the Tasting of ${title}: ${x.textContent.toLowerCase()}`, 'reaction');
              }));
              msgs.appendChild(nq); scroll();
            } else send(b.textContent, `${b.textContent}, after the Tasting of ${title}`, 'reaction');
          };
        });
        msgs.appendChild(r); scroll();
      }, 1200);
    } catch (e) {
      // No empty frame: say what happened, then give a way forward.
      box.classList.remove('dev');
      frame.remove();
      cap.textContent = "I'm sorry, something went wrong while I was making this image.";
      failedEvent(h, title, ph, 'error');
      log('tasting_failed', { tasting: h, source: ph ? 'shopper' : 'brand' });
      afterFailure(h, ph, opts, 'error');
    }
  }

  // ---- Conversation ----
  // shown: what the shopper sees. message: what the advisor receives (can carry context).
  async function send(shown, message = shown, event = 'message') {
    if (busy || !shown) return;
    busy = true;
    clearChips();
    msgs.appendChild(el('div', 'u', shown));
    const past = history.slice(-12);
    remember('shopper', message, shown !== message ? { shown } : {});
    const t = el('div', 'typing'); t.append(el('i'), el('i'), el('i')); msgs.appendChild(t); scroll();
    try {
      const out = await api('/api/advisor', { event, message, history: past, memory, focus: focus || undefined, store_cart: onStore() });
      if (out.cart?.pending) {
        const done = await addToBag(out.cart);
        log(done.ok ? 'bag_added' : 'bag_failed', { text: out.cart.title });
        if (done.ok) out.cart = done;
        else Object.assign(out, { say: "I couldn't add that to your bag. You can try adding it on the product page.", cart: null, courtesy: null, chips: [] });
      }
      t.remove();
      addAdvisor(out);
    } catch (e) {
      t.remove();
      msgs.appendChild(el('div', 'a', 'Something went wrong on my side. Could you try again?'));
    }
    busy = false; scroll();
  }

  $('.f').onsubmit = (e) => { e.preventDefault(); const q = e.target.q.value.trim(); e.target.q.value = ''; send(q); };
  $('.close').onclick = () => { panel.classList.remove('on'); lockPage(false); showLaunch(); log('close'); };
  line.querySelector('.x').onclick = (e) => { e.stopPropagation(); line.classList.remove('on'); memory.dismissed = true; store.set('memory', memory); showLaunch(); log('dismiss', { from: 'line' }); };

  let opening = null;
  let asking = false; // opened with a question, so there is no greeting first
  function open(from) {
    line.classList.remove('on');
    panel.classList.add('on');
    lockPage(true);
    showLaunch();
    if (!msgs.childElementCount && !asking) {
      const past = history.filter((x) => x.role === 'shopper' || x.role === 'advisor').slice(-8);
      if (past.length) {
        // The conversation follows the shopper from page to page, like an advisor walking the floor with them.
        msgs.appendChild(el('div', 'note', 'Earlier in this visit'));
        past.forEach((x) => msgs.appendChild(el('div', (x.role === 'shopper' ? 'u' : 'a') + ' past', x.shown || x.text)));
        if (handle && handle !== memory.last_page) continueHere();
        else addAdvisor({ say: 'Welcome back. Where were we?', chips: [] });
      } else if (opening) addAdvisor({ ...opening, tasting: null });
      else openingFor();
    }
    if (handle) { memory.last_page = handle; store.set('memory', memory); }
    log('open', { variant: memory.ab || null, from: from === 'line' || from === 'button' ? from : 'page' });
    setTimeout(() => $('.f input').focus({ preventScroll: true }), 400);
  }
  // A new page in the middle of a conversation: say where we are, and offer the natural next step.
  async function continueHere() {
    await ensure(handle);
    const t = titles[handle] || 'this piece';
    const see = (info[handle] || {}).see;
    addAdvisor({ say: 'Now the ' + t + '. Should we keep going from where we were, or look at this one?', chips: [see, 'Keep going'].filter(Boolean) });
    remember('event', 'The shopper moved to the page of ' + t, { handle });
  }

  // Opening buttons: a small A/B test, one variant per visit, logged with every open and tap.
  // A leads with seeing the piece; B leads with the shopper's need.
  const OPENINGS = {
    product: {
      A: (t, see) => ({ say: 'Hello. Anything I can help with on the ' + t + '?', chips: [see, 'Help me with size'] }),
      B: (t, see) => ({ say: 'Hello. Is it for you, or a gift?', chips: ["It's for me", "It's a gift"] }),
    },
    none: {
      A: () => ({ say: 'Hello. How can I help?', chips: ['Help me choose', 'Find a gift'] }),
      B: () => ({ say: 'Hello. What are you looking for today?', chips: ['Something for me', 'A gift'] }),
    },
  };
  async function openingFor() {
    if (!memory.ab) { memory.ab = Math.random() < 0.5 ? 'A' : 'B'; store.set('memory', memory); }
    if (!handle) return addAdvisor(OPENINGS.none[memory.ab]());
    await ensure(handle);
    // Both buttons come from the product's own category, so a lipstick is never asked where it would go.
    const { see, help, brand_view: ready } = info[handle] || {};
    const o = OPENINGS.product[memory.ab](titles[handle] || 'this piece', see);
    if (memory.ab === 'A') o.chips = [...new Set((ready === false ? [help, see] : [see, help]).filter(Boolean))];
    if (!o.chips.length) o.chips = ['Tell me more'];
    addAdvisor(o);
  }

  line.onclick = () => open('line');
  launch.onclick = () => open('button');
  line.onkeydown = (e) => { if (e.key === 'Enter') open('line'); };
  // A button on the page can ask a question. Returns false while another answer is on its way.
  function ask(question) {
    if (busy || !question) return false;
    asking = true; open(); asking = false;
    send(question);
    return true;
  }
  window.sobriAdvisor = { open, ask };

  // ---- Arrival: one quiet gesture, or silence ----
  setTimeout(async () => {
    try {
      const out = await api('/api/advisor', { event: 'arrive', memory });
      log('arrive', { silent: !!out.silent, rule: out.decision?.rule });
      if (out.silent) { showLaunch(); return; }
      opening = out;
      if (out.tasting && script.dataset.mode == null) { const p = await getJSON('/api/catalog?handle=' + encodeURIComponent(handle)).catch(() => ({})); if (p.tryon_mode) modes[handle] = p.tryon_mode; }
      if (panel.classList.contains('on')) return; // already talking: the quiet line would only repeat it
      line.querySelector('.t').textContent = out.say;
      line.classList.add('on');
      showLaunch();
      log('line_shown');
      memory.offers += 1; store.set('memory', memory);
    } catch { showLaunch(); }
  }, DELAY);
})();
