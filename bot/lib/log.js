// Logger simple: consola + data/logs/bot.log (rota a los 2 MB)
const fs = require('fs');
const path = require('path');
const util = require('util');
const dir = path.join(__dirname, '..', 'data', 'logs');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'bot.log');

function w(nivel, args) {
  const linea = `${new Date().toISOString()} [${nivel}] ${args.map((a) => (typeof a === 'string' ? a : util.inspect(a, { depth: 2 }))).join(' ')}`;
  (nivel === 'ERROR' ? console.error : console.log)(linea);
  try {
    if (fs.existsSync(file) && fs.statSync(file).size > 2 * 1024 * 1024) fs.renameSync(file, file + '.1');
    fs.appendFileSync(file, linea + '\n');
  } catch { /* nunca romper por el log */ }
}
module.exports = { info: (...a) => w('INFO', a), warn: (...a) => w('WARN', a), error: (...a) => w('ERROR', a), file };
