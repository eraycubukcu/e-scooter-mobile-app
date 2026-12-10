// Geliştirme sunucusu /api/* isteklerini aynı bilgisayardaki backend'e (localhost:8000) iletir.
// Böylece `expo start --tunnel` ile telefon backend'e de tek tünel adresi üzerinden ulaşır.
const http = require('http');
const { getDefaultConfig } = require('expo/metro-config');

const BACKEND = { host: '127.0.0.1', port: Number(process.env.BACKEND_PORT || 8000) };
const ONEK = '/api';

const config = getDefaultConfig(__dirname);

config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware) => (req, res, next) => {
    if (req.url !== ONEK && !req.url.startsWith(`${ONEK}/`) && !req.url.startsWith(`${ONEK}?`)) {
      return metroMiddleware(req, res, next);
    }
    const yol = req.url.slice(ONEK.length) || '/';
    const ileri = http.request(
      { ...BACKEND, path: yol, method: req.method, headers: { ...req.headers, host: `${BACKEND.host}:${BACKEND.port}` } },
      (yanit) => {
        res.writeHead(yanit.statusCode || 502, yanit.headers);
        yanit.pipe(res);
      },
    );
    ileri.on('error', () => {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ detail: `Sunucu kapalı görünüyor. Bilgisayarda backend'i başlatın (${BACKEND.host}:${BACKEND.port}); açılınca uygulama kendiliğinden bağlanır.` }));
    });
    req.pipe(ileri);
  },
};

module.exports = config;
