// Copias de seguridad de la base de datos (cada 12 h, se guardan las últimas 14)
const fs = require('fs');
const path = require('path');
const { db } = require('../db');
const log = require('./log');
const dir = path.join(__dirname, '..', 'data', 'backups');
fs.mkdirSync(dir, { recursive: true });

const archivos = () => fs.readdirSync(dir).filter((f) => f.endsWith('.db')).map((f) => ({ f, p: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);

function hacer() {
  const d = new Date(), z = (n) => String(n).padStart(2, '0');
  const ruta = path.join(dir, `bot-${d.getUTCFullYear()}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}-${z(d.getUTCHours())}${z(d.getUTCMinutes())}.db`);
  if (fs.existsSync(ruta)) fs.unlinkSync(ruta);
  db.exec(`VACUUM INTO '${ruta.replace(/'/g, "''")}'`);
  for (const a of archivos().slice(14)) fs.unlink(a.p, () => {});
  return { ruta, nombre: path.basename(ruta), bytes: fs.statSync(ruta).size };
}
function iniciar() {
  const seguro = () => { try { const r = hacer(); log.info('Backup creado', r.nombre); } catch (e) { log.error('Backup falló', e); } };
  const ult = archivos()[0];
  if (!ult || Date.now() - ult.t > 11 * 3600e3) setTimeout(seguro, 60000);
  setInterval(seguro, 12 * 3600e3);
}
module.exports = { hacer, iniciar, archivos };
