const cfg = require('./lib/config'); // harus pertama (zona waktu)
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const A = require('./lib/auth');
const { seedIfEmpty } = require('./lib/seed');
const reminders = require('./lib/reminders');

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      fontSrc: ["'self'"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: null
    }
  },
  crossOriginEmbedderPolicy: false
}));
app.use(cookieParser());
app.use(express.json({ limit: '100kb' }));

// Perlindungan CSRF tambahan: permintaan yang mengubah data harus berasal dari origin yang sama
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin) {
    let host;
    try { host = new URL(origin).host; } catch { host = ''; }
    if (host !== req.get('host')) return res.status(403).json({ error: 'Permintaan ditolak (origin tidak sah).' });
  }
  next();
});
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

app.use('/api', require('./routes/common'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/mhs', require('./routes/mahasiswa'));
app.use('/api/dsn', require('./routes/dosen'));
app.use('/api/kap', require('./routes/kaprodi'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ditemukan.' }));

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'], maxAge: '1h' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Format data tidak valid.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Terjadi kesalahan pada server.' : err.message, ...(err.extra || {}) });
});

function start(port = cfg.PORT) {
  seedIfEmpty();
  A.purgeSessions();
  reminders.start();
  return app.listen(port, () => console.log(`TA Bimbingan berjalan di http://localhost:${port}`));
}

if (require.main === module) start();
module.exports = { app, start };
