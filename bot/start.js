// Supervisor: si el bot se cae por cualquier motivo, lo vuelve a levantar solo.
// En el panel pon como comando de inicio:  node start.js
const { spawn } = require('child_process');
const path = require('path');
let hijo = null, fallos = 0, inicio = 0, saliendo = false;

function lanzar() {
  inicio = Date.now();
  hijo = spawn(process.execPath, [path.join(__dirname, 'index.js')], {
    cwd: __dirname,
    stdio: 'inherit',
    env: { ...process.env, SUPERVISOR: '1' },
  });
  hijo.on('exit', (code, sig) => {
    if (saliendo) return process.exit(0);
    if (code === 78) { console.error('❌ Error de configuración (TOKEN). Corrige el .env y reinicia.'); return process.exit(78); }
    fallos = Date.now() - inicio > 60000 ? 0 : fallos + 1;
    const espera = Math.min(30000, 2000 * 2 ** Math.min(fallos, 4));
    console.log(`⚠️ El bot se cerró (código ${code ?? sig}). Reiniciando en ${espera / 1000}s...`);
    setTimeout(lanzar, espera);
  });
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { saliendo = true; if (hijo) hijo.kill(s); else process.exit(0); });
lanzar();
