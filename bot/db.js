// Base de datos SQLite integrada en Node (node:sqlite) -> sin binarios nativos, sin errores en el panel.
const { DatabaseSync } = require('node:sqlite');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'bot.db'));

db.exec(`
PRAGMA busy_timeout=5000;
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS config(guild TEXT, key TEXT, value TEXT, PRIMARY KEY(guild,key));
CREATE TABLE IF NOT EXISTS eco(guild TEXT, user TEXT, cash INTEGER DEFAULT 0, bank INTEGER DEFAULT 0, dirty INTEGER DEFAULT 0,
  last_work INTEGER DEFAULT 0, last_daily INTEGER DEFAULT 0, last_launder INTEGER DEFAULT 0, last_casino INTEGER DEFAULT 0, PRIMARY KEY(guild,user));
CREATE TABLE IF NOT EXISTS warns(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, mod TEXT, reason TEXT, date INTEGER);
CREATE TABLE IF NOT EXISTS sanciones(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, mod TEXT, reason TEXT, nivel INTEGER, duracion INTEGER, revocada INTEGER DEFAULT 0, date INTEGER);
CREATE TABLE IF NOT EXISTS arrests(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, mod TEXT, reason TEXT, until INTEGER, active INTEGER DEFAULT 1, date INTEGER);
CREATE TABLE IF NOT EXISTS fines(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, mod TEXT, amount INTEGER, reason TEXT, paid INTEGER DEFAULT 0, date INTEGER);
CREATE TABLE IF NOT EXISTS tickets(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, channel TEXT, user TEXT, tipo TEXT, status TEXT, claimed_by TEXT, date INTEGER);
CREATE TABLE IF NOT EXISTS verifs(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, nombre TEXT, edad TEXT, roblox TEXT, motivo TEXT, status TEXT DEFAULT 'pending', date INTEGER);
CREATE TABLE IF NOT EXISTS role_requests(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, role TEXT, motivo TEXT, status TEXT DEFAULT 'pending', date INTEGER);
CREATE TABLE IF NOT EXISTS ticket_intake(channel TEXT PRIMARY KEY, guild TEXT, user TEXT, tipo TEXT, motivo TEXT, hist TEXT DEFAULT '[]', datos TEXT DEFAULT '{}', resumen TEXT DEFAULT '',
  paso INTEGER DEFAULT 0, turnos INTEGER DEFAULT 0, listo INTEGER DEFAULT 0, resumen_enviado INTEGER DEFAULT 0, ultimo TEXT, via TEXT, creado INTEGER);
CREATE TABLE IF NOT EXISTS cedulas(guild TEXT, user TEXT, nombres TEXT, apellidos TEXT, nacimiento TEXT, lugar_nac TEXT, roblox_user TEXT, roblox_id TEXT,
  sexo TEXT, rh TEXT, estatura TEXT, nuip TEXT, expedida INTEGER, expira INTEGER, ciudad_exp TEXT, PRIMARY KEY(guild,user));
CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nombre TEXT, emoji TEXT DEFAULT '', descripcion TEXT DEFAULT '', precio INTEGER DEFAULT 0, usable INTEGER DEFAULT 0, uso TEXT DEFAULT '', activo INTEGER DEFAULT 1, fecha INTEGER, stock INTEGER, vendidos INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS inventario(guild TEXT, user TEXT, item_id INTEGER, cantidad INTEGER DEFAULT 0, PRIMARY KEY(guild,user,item_id));
CREATE TABLE IF NOT EXISTS compras(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, user TEXT, item_id INTEGER, nombre TEXT, cantidad INTEGER, total INTEGER, fecha INTEGER);
CREATE TABLE IF NOT EXISTS permit_reminders(permit_id TEXT PRIMARY KEY, valid_until INTEGER NOT NULL, notified_at INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS ux_items_nombre ON items(guild, lower(nombre)) WHERE activo=1;
CREATE INDEX IF NOT EXISTS ix_compras_user ON compras(guild, user);
CREATE TABLE IF NOT EXISTS ia_conocimiento(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, texto TEXT, autor TEXT, fecha INTEGER);
CREATE TABLE IF NOT EXISTS ticket_miembros(channel TEXT, user TEXT, PRIMARY KEY(channel,user));
CREATE TABLE IF NOT EXISTS apertura_votes(guild TEXT, msg TEXT, user TEXT, PRIMARY KEY(guild,msg,user));
CREATE TABLE IF NOT EXISTS seg_snap(guild TEXT PRIMARY KEY, data TEXT, prev TEXT, ts INTEGER);
CREATE TABLE IF NOT EXISTS ia_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, guild TEXT, nombre TEXT, tipo TEXT, texto TEXT, chars INTEGER, autor TEXT, fecha INTEGER);
`);

try { db.exec('ALTER TABLE tickets ADD COLUMN vc TEXT'); } catch { /* la columna ya existe */ }

const cfg = {
  get: (g, k, d = null) => { const r = db.prepare('SELECT value FROM config WHERE guild=? AND key=?').get(g, k); return r ? r.value : d; },
  set: (g, k, v) => db.prepare('INSERT INTO config(guild,key,value) VALUES(?,?,?) ON CONFLICT(guild,key) DO UPDATE SET value=excluded.value').run(g, k, String(v)),
  del: (g, k) => db.prepare('DELETE FROM config WHERE guild=? AND key=?').run(g, k),
  all: (g) => db.prepare('SELECT key,value FROM config WHERE guild=?').all(g),
};

const MONEY = ['cash', 'bank', 'dirty'];
const TIMES = ['last_work', 'last_daily', 'last_launder', 'last_casino'];
const eco = {
  get(g, u) {
    const siteGuild = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
    const citizen = siteGuild === g
      ? db.prepare('SELECT efectivo, banco FROM "Citizen" WHERE discordId=?').get(u)
      : null;
    db.prepare('INSERT OR IGNORE INTO eco(guild,user,cash,bank) VALUES(?,?,?,?)')
      .run(g, u, citizen?.efectivo ?? 0, citizen?.banco ?? 0);
    return db.prepare('SELECT * FROM eco WHERE guild=? AND user=?').get(g, u);
  },
  add(g, u, field, amt) {
    if (!MONEY.includes(field)) throw new Error('campo invalido');
    this.get(g, u);
    db.prepare(`UPDATE eco SET ${field}=MAX(0,${field}+?) WHERE guild=? AND user=?`).run(Math.trunc(amt), g, u);
    const siteGuild = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
    if (siteGuild === g && (field === 'cash' || field === 'bank')) {
      const account = this.get(g, u);
      const column = field === 'cash' ? 'efectivo' : 'banco';
      db.prepare(`UPDATE "Citizen" SET ${column}=?, updatedAt=? WHERE discordId=?`)
        .run(account[field], new Date().toISOString(), u);
    }
  },
  setTime(g, u, field, ts) {
    if (!TIMES.includes(field)) throw new Error('campo invalido');
    this.get(g, u);
    db.prepare(`UPDATE eco SET ${field}=? WHERE guild=? AND user=?`).run(ts, g, u);
  },
};

const insertId = (r) => Number(r.lastInsertRowid);

function syncPortalCitizen(guild, citizen, discordTag) {
  const siteGuild = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  if (guild !== siteGuild) return;

  const account = eco.get(guild, citizen.user);
  const existing = db.prepare('SELECT id, robloxAvatarUrl FROM "Citizen" WHERE discordId=?').get(citizen.user);
  const now = new Date(citizen.expedida).toISOString();
  const avatarUrl = citizen.roblox_id
    ? `https://www.roblox.com/headshot-thumbnail/image?userId=${citizen.roblox_id}&width=150&height=150&format=png`
    : existing?.robloxAvatarUrl || 'https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO';
  const values = [
    discordTag,
    citizen.roblox_user,
    avatarUrl,
    citizen.nuip.replace(/\D/g, ''),
    citizen.nombres,
    citizen.apellidos,
    citizen.nacimiento,
    citizen.lugar_nac,
    citizen.estatura,
    citizen.rh,
    citizen.sexo,
    citizen.ciudad_exp,
    account.cash,
    account.bank,
    new Date().toISOString(),
    citizen.user,
  ];

  if (existing) {
    db.prepare(`UPDATE "Citizen" SET discordTag=?, robloxUsername=?, robloxAvatarUrl=?, nuip=?,
      nombres=?, apellidos=?, fechaNacimiento=?, lugarNacimiento=?, estatura=?, rh=?, sexo=?,
      expedicion=?, efectivo=?, banco=?, createdAt=?, updatedAt=? WHERE discordId=?`)
      .run(...values.slice(0, 14), now, values[14], values[15]);
    return;
  }

  db.prepare(`INSERT INTO "Citizen" (id, discordId, discordTag, robloxUsername, robloxAvatarUrl,
    nuip, nombres, apellidos, fechaNacimiento, lugarNacimiento, estatura, rh, sexo, expedicion,
    efectivo, banco, multas, createdAt, updatedAt)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, ?,0,?,?)`).run(
    crypto.randomUUID(),
    citizen.user,
    ...values.slice(0, 14),
    now,
    values[14],
  );
}

function syncPortalFine(guild, fine, estado = fine.paid ? 'PAGADO' : 'ACTIVO') {
  const siteGuild = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  if (guild !== siteGuild) return;

  const hasCitizenTable = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='Citizen'",
  ).get();
  const hasRegistroTable = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type='table' AND name='Registro'",
  ).get();
  if (!hasCitizenTable || !hasRegistroTable) return;

  const slot = Number(fine.pj || 1) === 2 ? 2 : 1;
  const characterKey = slot === 2 ? `${fine.user}:2` : fine.user;
  const citizen = db.prepare('SELECT id FROM "Citizen" WHERE discordId=?').get(characterKey);
  if (!citizen) return;

  const id = `botfine:${fine.id}`;
  const existing = db.prepare('SELECT estado, monto FROM "Registro" WHERE id=?').get(id);
  const now = new Date(Number(fine.date)).toISOString();
  if (estado === 'ANULADO') {
    if (existing?.estado === 'ACTIVO') {
      db.prepare('UPDATE "Citizen" SET multas=MAX(0,multas-?), updatedAt=? WHERE id=?')
        .run(existing.monto, new Date().toISOString(), citizen.id);
    }
    if (existing) {
      db.prepare('UPDATE "Registro" SET estado=? WHERE id=?').run('ANULADO', id);
    }
    return;
  }

  if (!existing) {
    db.prepare(`INSERT INTO "Registro"
      (id,citizenId,entidad,tipo,descripcion,monto,estado,emisor,createdAt)
      VALUES(?,?,'PONAL','MULTA',?,?,?,?,?)`)
      .run(id, citizen.id, fine.reason, fine.amount, estado, `Discord: ${fine.mod}`, now);
    if (estado === 'ACTIVO') {
      db.prepare('UPDATE "Citizen" SET multas=multas+?, updatedAt=? WHERE id=?')
        .run(fine.amount, new Date().toISOString(), citizen.id);
    }
    return;
  }

  if (existing.estado === 'ANULADO' || existing.estado === estado) return;
  const delta = (estado === 'ACTIVO' ? fine.amount : 0) -
    (existing.estado === 'ACTIVO' ? existing.monto : 0);
  if (delta !== 0) {
    db.prepare('UPDATE "Citizen" SET multas=MAX(0,multas+?), updatedAt=? WHERE id=?')
      .run(delta, new Date().toISOString(), citizen.id);
  }
  db.prepare('UPDATE "Registro" SET estado=?, monto=? WHERE id=?')
    .run(estado, fine.amount, id);
}

module.exports = { db, cfg, eco, insertId, syncPortalCitizen, syncPortalFine };
