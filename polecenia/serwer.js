/* Mały serwer plików strony. Słucha tylko na tym komputerze (127.0.0.1), chyba że ktoś świadomie poda inny adres. */
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPY = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.csv': 'text/csv; charset=utf-8',
};
const KORZEN = path.join(__dirname, '..');
const WOLNO = ['index.html', 'strona', 'silnik']; // reszta projektu nie jest wystawiana

// ścieżka z adresu → plik na dysku albo null, gdy wychodzi poza dozwolone katalogi
function plikZAdresu(adres, korzen = KORZEN, wolno = WOLNO) {
  let p;
  try {
    p = decodeURIComponent(new URL(adres, 'http://x').pathname);
  } catch {
    return null;
  }
  const wzgledna = path.normalize(p === '/' ? 'index.html' : p.slice(1));
  if (wzgledna.includes('\0') || wzgledna.startsWith('..') || path.isAbsolute(wzgledna)) return null;
  if (!wolno.includes(wzgledna.split(path.sep)[0])) return null;
  const pelna = path.join(korzen, wzgledna);
  return fs.existsSync(pelna) && fs.statSync(pelna).isFile() ? pelna : null;
}

/* trasy: { '/stan.json': () => obiekt albo tekst } — dodatkowe adresy, tylko do odczytu */
function serwer({ trasy = {}, korzen = KORZEN, wolno = WOLNO } = {}) {
  return http.createServer((q, o) => {
    const wyslij = (kod, typ, tresc) => {
      o.writeHead(kod, { 'content-type': typ, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      o.end(q.method === 'HEAD' ? undefined : tresc);
    };
    if (q.method !== 'GET' && q.method !== 'HEAD') return wyslij(405, 'text/plain', 'Tylko odczyt');
    const adres = q.url.split('?')[0];
    if (Object.hasOwn(trasy, adres)) {
      const t = trasy[adres]();
      return typeof t === 'string'
        ? wyslij(200, TYPY[path.extname(adres)] || TYPY['.html'], t)
        : wyslij(200, TYPY['.json'], JSON.stringify(t));
    }
    const plik = plikZAdresu(q.url, korzen, wolno);
    if (!plik) return wyslij(404, 'text/plain; charset=utf-8', 'Nie ma takiej strony');
    wyslij(200, TYPY[path.extname(plik)] || 'application/octet-stream', fs.readFileSync(plik));
  });
}

// zajęty port → następny, najwyżej 20 prób
function sluchaj(s, port, adres = '127.0.0.1', prob = 20) {
  return new Promise((ok, zle) => {
    const probuj = (p, n) => {
      s.once('error', (e) => (e.code === 'EADDRINUSE' && n > 1 ? probuj(p + 1, n - 1) : zle(e)));
      s.listen(p, adres, () => {
        s.removeAllListeners('error');
        ok(s.address().port);
      });
    };
    probuj(port, port ? prob : 1);
  });
}
module.exports = { serwer, sluchaj, plikZAdresu };
