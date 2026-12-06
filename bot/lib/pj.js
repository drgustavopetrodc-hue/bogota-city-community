// Sistema de 2 personajes por persona (PJ1 = el normal, PJ2 = el segundo, que se desbloquea con un código de los admins).
// Cada personaje tiene dinero, inventario, cédula y multas INDEPENDIENTES. Se guardan con la misma tabla usando una "clave":
//   PJ1 -> "123456"   (igual que antes: los datos existentes quedan como PJ1)   ·   PJ2 -> "123456:2"
const crypto = require('crypto');
const { db } = require('../db');

db.exec(`
CREATE TABLE IF NOT EXISTS pj_activo(guild TEXT, user TEXT, slot INTEGER DEFAULT 1, PRIMARY KEY(guild,user));
CREATE TABLE IF NOT EXISTS pj2_codigos(codigo TEXT PRIMARY KEY, guild TEXT, creado_por TEXT, para TEXT, usado_por TEXT, creado INTEGER, expira INTEGER, usado INTEGER);
`);
for (const t of ['fines', 'arrests']) { try { db.exec(`ALTER TABLE ${t} ADD COLUMN pj INTEGER DEFAULT 1`); } catch { /* la columna ya existe */ } }

const DIAS_CODIGO = 7;
const clave = (userId, slot = 1) => (Number(slot) === 2 ? `${userId}:2` : String(userId));
const base = (key) => String(key).split(':')[0];
const slotDe = (key) => (String(key).endsWith(':2') ? 2 : 1);

const cedula = (g, key) => db.prepare('SELECT * FROM cedulas WHERE guild=? AND user=?').get(g, key) || null;
const tienePj2 = (g, userId) => !!cedula(g, clave(userId, 2));
// Personaje activo: solo puede ser el 2 si ya tiene su cédula
const activo = (g, userId) => {
  const r = db.prepare('SELECT slot FROM pj_activo WHERE guild=? AND user=?').get(g, userId);
  return r?.slot === 2 && tienePj2(g, userId) ? 2 : 1;
};
const key = (g, userId) => clave(userId, activo(g, userId));
const fijar = (g, userId, slot) => db.prepare('INSERT INTO pj_activo(guild,user,slot) VALUES(?,?,?) ON CONFLICT(guild,user) DO UPDATE SET slot=?').run(g, userId, slot, slot);
const nombre = (g, k) => { const c = cedula(g, k); return c ? `${c.nombres} ${c.apellidos}` : null; };
// "Carlos Pérez · PJ2" (o solo "PJ2" si todavía no tiene cédula)
const etiqueta = (g, k) => { const n = nombre(g, k); return n ? `${n} · PJ${slotDe(k)}` : `PJ${slotDe(k)}`; };

// ---------- códigos para desbloquear el PJ2 ----------
const ALFA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // sin letras/números que se confunden (0 O 1 I L)
const trozo = () => Array.from({ length: 4 }, () => ALFA[crypto.randomInt(ALFA.length)]).join('');
function normalizar(txt) {
  const s = String(txt || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const m = /^PJ2([A-Z0-9]{4})([A-Z0-9]{4})$/.exec(s);
  return m ? `PJ2-${m[1]}-${m[2]}` : String(txt || '').trim().toUpperCase();
}
function generar(g, adminId, para = null) {
  for (;;) {
    const codigo = `PJ2-${trozo()}-${trozo()}`, ahora = Date.now();
    try {
      db.prepare('INSERT INTO pj2_codigos(codigo,guild,creado_por,para,creado,expira) VALUES(?,?,?,?,?,?)').run(codigo, g, adminId, para, ahora, ahora + DIAS_CODIGO * 86400000);
      return { codigo, expira: ahora + DIAS_CODIGO * 86400000 };
    } catch (e) { if (!/UNIQUE|PRIMARY/i.test(String(e.message))) throw e; }
  }
}
// null si el código sirve para ese usuario; si no, el motivo
function validar(g, userId, texto) {
  const c = db.prepare('SELECT * FROM pj2_codigos WHERE codigo=? AND guild=?').get(normalizar(texto), g);
  if (!c) return 'Ese código no existe. Revisa que esté bien escrito.';
  if (c.usado_por) return 'Ese código ya fue usado.';
  if (c.expira < Date.now()) return 'Ese código ya venció. Pídele uno nuevo a un administrador.';
  if (c.para && c.para !== userId) return 'Ese código está reservado para otra persona.';
  return null;
}
// Gasta el código (un solo uso). Devuelve false si alguien lo gastó justo antes.
function consumir(g, userId, texto) {
  return db.prepare('UPDATE pj2_codigos SET usado_por=?, usado=? WHERE codigo=? AND guild=? AND usado_por IS NULL AND expira>?').run(userId, Date.now(), normalizar(texto), g, Date.now()).changes === 1;
}
const liberar = (g, texto) => db.prepare('UPDATE pj2_codigos SET usado_por=NULL, usado=NULL WHERE codigo=? AND guild=?').run(normalizar(texto), g);
const pendientes = (g) => db.prepare('SELECT * FROM pj2_codigos WHERE guild=? AND usado_por IS NULL AND expira>? ORDER BY creado DESC LIMIT 25').all(g, Date.now());
const revocar = (g, texto) => db.prepare('DELETE FROM pj2_codigos WHERE codigo=? AND guild=? AND usado_por IS NULL').run(normalizar(texto), g).changes > 0;

module.exports = { DIAS_CODIGO, clave, base, slotDe, cedula, tienePj2, activo, key, fijar, nombre, etiqueta, normalizar, generar, validar, consumir, liberar, pendientes, revocar };
