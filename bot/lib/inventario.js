// Inventario y objetos del servidor: tablas + funciones compartidas por /inventario y /tienda.
const { db } = require('../db');

db.exec(`
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nombre TEXT, emoji TEXT DEFAULT '', descripcion TEXT DEFAULT '', precio INTEGER DEFAULT 0, usable INTEGER DEFAULT 0, uso TEXT DEFAULT '', activo INTEGER DEFAULT 1, fecha INTEGER);
CREATE TABLE IF NOT EXISTS inventario(guild TEXT, user TEXT, item_id INTEGER, cantidad INTEGER DEFAULT 0, PRIMARY KEY(guild,user,item_id));
CREATE UNIQUE INDEX IF NOT EXISTS ux_items_nombre ON items(guild, lower(nombre)) WHERE activo=1;
CREATE TABLE IF NOT EXISTS compras(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, item_id INTEGER, nombre TEXT, cantidad INTEGER, total INTEGER, fecha INTEGER);
CREATE INDEX IF NOT EXISTS ix_compras_user ON compras(guild, user);
`);
// stock: NULL = ilimitado; número = cuántas unidades quedan por vender. vendidos = total vendido desde que existe.
for (const c of ['stock INTEGER', 'vendidos INTEGER DEFAULT 0']) { try { db.exec(`ALTER TABLE items ADD COLUMN ${c}`); } catch { /* ya existe */ } }

const MAX_STACKS = 40;   // tipos de objeto distintos que se pueden llevar
const MAX_CANT = 9999;   // máximo de cada objeto
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fmt = (it) => `${it.emoji || '📦'} **${it.nombre}**`;

const porId = (g, id) => db.prepare('SELECT * FROM items WHERE guild=? AND id=?').get(g, id);
// Acepta el id (viene del autocompletado) o el nombre escrito a mano
function buscar(g, texto) {
  const t = String(texto || '').trim(); if (!t) return null;
  if (/^\d+$/.test(t)) { const r = porId(g, Number(t)); if (r) return r; }
  return db.prepare('SELECT * FROM items WHERE guild=? AND lower(nombre)=lower(?) ORDER BY activo DESC LIMIT 1').get(g, t) || null;
}
const catalogo = (g, { soloVenta = false } = {}) => db.prepare(`SELECT * FROM items WHERE guild=? AND activo=1 ${soloVenta ? 'AND precio>0' : ''} ORDER BY nombre`).all(g);
const lista = (g, u) => db.prepare('SELECT i.*, v.cantidad FROM inventario v JOIN items i ON i.id=v.item_id WHERE v.guild=? AND v.user=? AND v.cantidad>0 ORDER BY i.nombre').all(g, u);
const cuanto = (g, u, id) => db.prepare('SELECT cantidad FROM inventario WHERE guild=? AND user=? AND item_id=?').get(g, u, id)?.cantidad || 0;
const tipos = (g, u) => db.prepare('SELECT COUNT(*) n FROM inventario WHERE guild=? AND user=? AND cantidad>0').get(g, u).n;

// null si puede recibirlo; si no, el motivo
function puedeRecibir(g, u, id, cant) {
  const t = cuanto(g, u, id);
  if (t + cant > MAX_CANT) return `no puede llevar más de **${MAX_CANT}** de un mismo objeto`;
  if (t === 0 && tipos(g, u) >= MAX_STACKS) return `su inventario está lleno (**${MAX_STACKS}** tipos de objetos)`;
  return null;
}
function dar(g, u, id, cant) {
  db.prepare('INSERT INTO inventario(guild,user,item_id,cantidad) VALUES(?,?,?,?) ON CONFLICT(guild,user,item_id) DO UPDATE SET cantidad=cantidad+?').run(g, u, id, cant, cant);
}
function quitar(g, u, id, cant) {
  if (cuanto(g, u, id) < cant) return false;
  db.prepare('UPDATE inventario SET cantidad=cantidad-? WHERE guild=? AND user=? AND item_id=?').run(cant, g, u, id);
  db.prepare('DELETE FROM inventario WHERE guild=? AND user=? AND item_id=? AND cantidad<=0').run(g, u, id);
  return true;
}

// Responde un autocompletado con hasta 25 opciones filtradas por lo que el usuario va escribiendo
function sugerir(i, filas, etiqueta) {
  const q = norm(i.options.getFocused());
  return i.respond(filas.filter((f) => !q || norm(f.nombre).includes(q)).slice(0, 25).map((f) => ({ name: etiqueta(f).slice(0, 100), value: String(f.id) })));
}

// ¿Cuántas unidades quedan? (Infinity si es ilimitado)
const quedan = (it) => (it.stock === null || it.stock === undefined ? Infinity : it.stock);
const textoStock = (it) => (quedan(it) === Infinity ? '' : quedan(it) <= 0 ? '❌ **AGOTADO**' : `📦 quedan **${it.stock}**`);
// Registra una venta: descuenta stock (si es limitado), suma vendidos y deja el historial de compras
function registrarVenta(g, u, it, cant, total) {
  if (quedan(it) !== Infinity) db.prepare('UPDATE items SET stock=stock-?, vendidos=COALESCE(vendidos,0)+? WHERE id=?').run(cant, cant, it.id);
  else db.prepare('UPDATE items SET vendidos=COALESCE(vendidos,0)+? WHERE id=?').run(cant, it.id);
  db.prepare('INSERT INTO compras(guild,user,item_id,nombre,cantidad,total,fecha) VALUES(?,?,?,?,?,?,?)').run(g, u, it.id, it.nombre, cant, total, Date.now());
}
const compras = (g, u, n = 10) => db.prepare('SELECT * FROM compras WHERE guild=? AND user=? ORDER BY id DESC LIMIT ?').all(g, u, n);
const gastoTotal = (g, u) => db.prepare('SELECT COALESCE(SUM(total),0) t FROM compras WHERE guild=? AND user=?').get(g, u).t;

module.exports = { quedan, textoStock, registrarVenta, compras, gastoTotal, MAX_STACKS, MAX_CANT, fmt, porId, buscar, catalogo, lista, cuanto, tipos, puedeRecibir, dar, quitar, sugerir };
