/* 16.00 · Regla de Jaime: la app abre al instante. La página y los archivos hjm-*.js (su nombre cambia con el contenido) salen de la copia guardada en el equipo;
   en segundo plano se busca la versión nueva, se guarda completa y se avisa a la página, que se cambia sola cuando nadie la está usando.
   Al recargar a mano se pide a la red. No toca el enlace /exec de Drive ni ninguna petición a otros dominios. */
const CACHE = "hjm-shell-v1", RAIZ = new URL("./", self.registration.scope).href;
const esFijo = p => /\/hjm-(formatos|fuentes)\.[0-9a-f]{8}\.js$/.test(p);
const espera = ms => new Promise(r => setTimeout(r, ms));
let EN = null;
/* 16.06 · versión guardada en el equipo: se contesta siempre a la página que pregunta. Antes, si otra pestaña ya había traído la versión nueva, esta nunca se enteraba */
async function verGuardada() { const c = await caches.open(CACHE), a = await c.match(RAIZ); return a ? (/name="application-version" content="([\d.]+)"/.exec((await a.text()).slice(0, 300000)) || [])[1] || "" : ""; }
async function guardaPagina(c, res) {
  const t = await res.clone().text(), v = (/name="application-version" content="([\d.]+)"/.exec(t) || [])[1] || "";
  const js = [...new Set(t.match(/hjm-(?:formatos|fuentes)\.[0-9a-f]{8}\.js/g) || [])].map(n => RAIZ + n);
  if (!v || js.length < 2 || !/<\/html>\s*$/i.test(t)) return "";   /* página incompleta: se conserva la copia buena */
  for (const u of js) if (!(await c.match(u))) { const r = await fetch(u); if (!r.ok) return ""; await c.put(u, r); }
  await c.put(RAIZ, res);
  for (const k of await c.keys()) if (esFijo(new URL(k.url).pathname) && !js.includes(k.url)) await c.delete(k);
  return v;
}
function revisa() {
  return EN = EN || (async () => {
    const c = await caches.open(CACHE), a = await c.match(RAIZ), r = await fetch(RAIZ, { cache: "no-cache" });
    if (!r.ok) return;
    const e = r.headers.get("etag"); if (a && e && a.headers.get("etag") === e) return;
    const v = await guardaPagina(c, r); if (!v) return;
    for (const w of await self.clients.matchAll({ type: "window", includeUncontrolled: true })) w.postMessage({ hjmVer: v });
  })().catch(() => {}).finally(() => { EN = null; });
}
self.addEventListener("install", e => { self.skipWaiting(); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("message", e => { if (e.data && e.data.hjm === "revisa") e.waitUntil(revisa().then(verGuardada).then(v => { if (v && e.source) e.source.postMessage({ hjmVer: v }); }).catch(() => {})); });
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (esFijo(url.pathname)) {
    e.respondWith(caches.match(req).then(r => r || fetch(req).then(n => { if (n.ok) { const k = n.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req, k)).catch(() => {})); } return n; })));
    return;
  }
  if (req.mode === "navigate" && (url.href.split(/[?#]/)[0] === RAIZ || url.pathname === new URL(RAIZ).pathname + "index.html")) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE), a = await c.match(RAIZ), manual = req.cache === "reload" || req.cache === "no-cache";
      if (a && !manual) { e.waitUntil(espera(4000).then(revisa)); return a; }
      const red = fetch(req).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(guardaPagina(c, k).catch(() => {})); } return r; });
      if (!a) return red;
      return Promise.race([red.catch(() => a), espera(6000).then(() => a)]);
    })());
    return;
  }
  e.respondWith(
    fetch(req).then(res => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => caches.match(req).then(r => r || Response.error()))
  );
});
