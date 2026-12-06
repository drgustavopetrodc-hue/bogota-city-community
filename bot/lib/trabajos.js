// Trabajos con sueldo: cada trabajo tiene un nombre, un sueldo y un ROL de Discord asociado.
// Quien tiene el rol cobra el sueldo de ese trabajo al usar /economia trabajar (si tiene varios roles de trabajo, cuenta el mejor pagado).
const { db, cfg } = require('../db');

db.exec(`CREATE TABLE IF NOT EXISTS trabajos(guild TEXT, nombre TEXT COLLATE NOCASE, rol TEXT, sueldo INTEGER NOT NULL, creado INTEGER, PRIMARY KEY(guild,nombre));`);

const MAX_TRABAJOS = 50;
const MAX_SUELDO = 1_000_000_000;

const listar = (g) => db.prepare('SELECT nombre, rol, sueldo FROM trabajos WHERE guild=? ORDER BY sueldo DESC, nombre').all(g);
const obtener = (g, nombre) => db.prepare('SELECT nombre, rol, sueldo FROM trabajos WHERE guild=? AND nombre=?').get(g, String(nombre).trim()) || null;
const porRol = (g, rol) => db.prepare('SELECT nombre, rol, sueldo FROM trabajos WHERE guild=? AND rol=?').get(g, rol) || null;

function crear(g, { nombre, sueldo, rol }) {
  nombre = String(nombre || '').trim().slice(0, 40);
  if (!nombre) throw new Error('Falta el nombre del trabajo.');
  if (!Number.isFinite(sueldo) || sueldo < 0 || sueldo > MAX_SUELDO) throw new Error('El sueldo debe ser un número entre 0 y 1.000.000.000.');
  if (obtener(g, nombre)) throw new Error(`Ya existe el trabajo **${nombre}**. Usa \`/sueldos editar\`.`);
  if (rol && porRol(g, rol)) throw new Error(`Ese rol ya está asignado al trabajo **${porRol(g, rol).nombre}**.`);
  if (listar(g).length >= MAX_TRABAJOS) throw new Error(`Máximo ${MAX_TRABAJOS} trabajos.`);
  db.prepare('INSERT INTO trabajos(guild,nombre,rol,sueldo,creado) VALUES(?,?,?,?,?)').run(g, nombre, rol || null, Math.trunc(sueldo), Date.now());
  return obtener(g, nombre);
}
function editar(g, nombre, { sueldo, rol, nuevoNombre }) {
  const t = obtener(g, nombre); if (!t) throw new Error(`No existe el trabajo **${nombre}**.`);
  if (sueldo !== undefined && sueldo !== null) {
    if (!Number.isFinite(sueldo) || sueldo < 0 || sueldo > MAX_SUELDO) throw new Error('El sueldo debe ser un número entre 0 y 1.000.000.000.');
    db.prepare('UPDATE trabajos SET sueldo=? WHERE guild=? AND nombre=?').run(Math.trunc(sueldo), g, t.nombre);
  }
  if (rol) {
    const otro = porRol(g, rol); if (otro && otro.nombre.toLowerCase() !== t.nombre.toLowerCase()) throw new Error(`Ese rol ya está asignado al trabajo **${otro.nombre}**.`);
    db.prepare('UPDATE trabajos SET rol=? WHERE guild=? AND nombre=?').run(rol, g, t.nombre);
  }
  if (nuevoNombre) {
    nuevoNombre = String(nuevoNombre).trim().slice(0, 40);
    if (obtener(g, nuevoNombre) && nuevoNombre.toLowerCase() !== t.nombre.toLowerCase()) throw new Error(`Ya existe un trabajo llamado **${nuevoNombre}**.`);
    db.prepare('UPDATE trabajos SET nombre=? WHERE guild=? AND nombre=?').run(nuevoNombre, g, t.nombre);
    return obtener(g, nuevoNombre);
  }
  return obtener(g, t.nombre);
}
const borrar = (g, nombre) => db.prepare('DELETE FROM trabajos WHERE guild=? AND nombre=?').run(g, String(nombre).trim()).changes;

// Sueldo base (para quien no tiene trabajo): fijo si se configuró; si no, el rango clásico 500–1500
const base = (g) => { const v = cfg.get(g, 'sueldo_base'); return v === null || v === '' ? null : Number(v); };
const fijarBase = (g, monto) => (monto === null ? cfg.del(g, 'sueldo_base') : cfg.set(g, 'sueldo_base', Math.trunc(monto)));
const esperaMin = (g) => Math.max(1, Number(cfg.get(g, 'trabajo_espera_min', '60')) || 60);
const fijarEspera = (g, min) => cfg.set(g, 'trabajo_espera_min', Math.max(1, Math.trunc(min)));

// ¿Qué trabajo tiene este miembro? (el mejor pagado entre los roles de trabajo que tenga)
function deMiembro(member) {
  const roles = member.roles?.cache; if (!roles) return null;
  return listar(member.guild.id).filter((t) => t.rol && roles.has(t.rol)).sort((a, b) => b.sueldo - a.sueldo)[0] || null;
}
// → { monto, trabajo|null }
function pago(member, rand) {
  const t = deMiembro(member); if (t) return { monto: t.sueldo, trabajo: t };
  const b = base(member.guild.id);
  return { monto: b === null ? rand(500, 1500) : b, trabajo: null };
}
// Da el rol del trabajo y quita los demás roles de trabajo (un solo trabajo a la vez)
async function asignar(member, nombre) {
  const t = obtener(member.guild.id, nombre); if (!t) throw new Error(`No existe el trabajo **${nombre}**.`);
  if (!t.rol) throw new Error(`El trabajo **${t.nombre}** no tiene rol. Asígnale uno con \`/sueldos editar\`.`);
  const otros = listar(member.guild.id).filter((x) => x.rol && x.rol !== t.rol && member.roles.cache.has(x.rol)).map((x) => x.rol);
  if (otros.length) await member.roles.remove(otros, 'Cambio de trabajo');
  await member.roles.add(t.rol, `Trabajo: ${t.nombre}`);
  return t;
}
async function quitar(member) {
  const mios = listar(member.guild.id).filter((x) => x.rol && member.roles.cache.has(x.rol));
  if (!mios.length) return [];
  await member.roles.remove(mios.map((x) => x.rol), 'Despedido / sin trabajo');
  return mios;
}

module.exports = { listar, obtener, porRol, crear, editar, borrar, base, fijarBase, esperaMin, fijarEspera, deMiembro, pago, asignar, quitar, MAX_SUELDO };
