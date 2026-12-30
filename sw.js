/* Service worker — Apoteka v70 (opšte smernice §7, uzor Zakazivanje v107): SAČUVANA KOPIJA PRVO.
   - Otvaranje sa ikone: odmah sačuvana kopija (bez čekanja mreže), a nova verzija se u pozadini preuzme
     i vidi se od SLEDEĆEG otvaranja.
   - Link sa ?v=N (posle objave): uvek prvo mreža → odmah najnovija verzija (i ona postaje sačuvana kopija).
   - Nema sačuvane kopije → mreža; nema mreže → sačuvana kopija.
   - activate briše samo SVOJ stari keš (prefiks apoteka-cache-), tuđi ne dira.
   Nova verzija sw.js (novi CACHE_NAME) pri instalaciji uzima sveže fajlove mimo HTTP keša (cache:'reload'). */
const PREFIKS = 'apoteka-cache-';
const CACHE_NAME = 'apoteka-cache-v70';
const IZD = 'apoteka-izdvoji-1';   // alat za „Ukloni pozadinu“ (oko 8 MB): nova verzija aplikacije ga NE briše
const FILES_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];
const STRANA = './index.html';   // jedna sačuvana kopija aplikacije, bez obzira na adresu kojom je otvorena

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(FILES_TO_CACHE.map((u) => new Request(u, { cache: 'reload' }))))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => (k.startsWith(PREFIKS) && k !== CACHE_NAME) || (k.startsWith('apoteka-izdvoji-') && k !== IZD)).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

/* sa mreže (mimo HTTP keša); dobar odgovor se čuva pod ključem `kljuc` */
function saMreze(req, kljuc) {
  return fetch(req, { cache: 'no-store' }).then((resp) => {
    if (resp && resp.ok) {
      const copy = resp.clone();
      return caches.open(CACHE_NAME).then((cache) => cache.put(kljuc, copy)).catch(() => {}).then(() => resp);
    }
    return resp;
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // samo GET zahtevi ka samoj aplikaciji; sve ostalo (npr. Gemini API) ide direktno, bez service workera
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    if (url.searchParams.has('v')) {
      // link posle objave: mreža prvo
      event.respondWith(saMreze(req, STRANA).catch(() => caches.match(STRANA).then((c) => c || Response.error())));
      return;
    }
    // ikona: sačuvana kopija odmah, osvežavanje u pozadini
    event.respondWith(
      caches.match(STRANA).then((cached) => {
        if (cached) {
          event.waitUntil(saMreze(new Request(STRANA), STRANA).catch(() => {}));
          return cached;
        }
        return saMreze(req, STRANA);
      })
    );
    return;
  }

  // alat za Izdvoji (oko 8 MB, v34): svoj keš koji nova verzija aplikacije NE briše; menja se samo sa IZD
  if (url.pathname.includes('/izdvoji/')) {
    event.respondWith(caches.open(IZD).then((c) => c.match(req.url).then((h) => h || fetch(req).then((r) => {
      if (r.ok) event.waitUntil(c.put(req.url, r.clone()).catch(() => {}));
      return r;
    }))));
    return;
  }

  // ostali fajlovi aplikacije (ikonice, manifest): sačuvana kopija, inače mreža
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => cached || saMreze(req, req))
  );
});
