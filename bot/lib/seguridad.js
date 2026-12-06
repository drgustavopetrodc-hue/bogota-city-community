// Sistema de seguridad de Bogota Community RP.
//   ANTI-NUKE   Lee el registro de auditoría EN TIEMPO REAL (evento guildAuditLogEntryCreate, sin esperar ni consultar) y cuenta las acciones
//               destructivas de cada usuario/bot: borrar canales y roles, banear/expulsar en masa, crear canales/roles/webhooks en masa,
//               darse permisos de administrador. Al pasar el límite: le quita los roles (o lo banea), REVIERTE el daño (recrea los canales y roles
//               borrados con sus permisos y miembros, desbane a los baneados, borra lo creado) y, si no puede castigarlo, activa el modo pánico.
//   ANTI-RAID   Detecta entradas masivas (y nombres parecidos), activa el modo raid (expulsa cuentas nuevas/sospechosas, cierra las invitaciones).
//   ANTI-BOTS   Expulsa bots que no agregó alguien de confianza; filtra cuentas sospechosas (nuevas, sin foto, nombres de estafa).
//   ANTI-SPAM   Flood, mensajes repetidos (también en varios canales), menciones masivas, @everyone, links/invitaciones, estafas (nitro gratis...),
//               mayúsculas, emojis, saltos de línea, webhooks y bots que spamean. Sanciones progresivas por "strikes".
//   TOXICIDAD   Insultos, odio, acoso y amenazas (lib/toxicidad.js) con revisión de la IA en los casos dudosos.
// Límite honesto de Discord: nadie puede impedir la PRIMERA acción de un administrador (no existe un "antes de borrar"); por eso se reacciona en
// milisegundos, se castiga y se restaura. Para que funcione bien: rol del bot con Administrador y por encima de los demás roles.
const { Events, AuditLogEvent, ChannelType, OverwriteType, PermissionFlagsBits: P } = require('discord.js');
const { db, cfg } = require('../db');
const { SUPER, esStaff } = require('../permisos');
const { C, tarjeta, kv, log: logCanal } = require('../utils');
const tox = require('./toxicidad');
const logger = require('./log');

let client = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = { spam: 0, links: 0, toxico: 0, raids: 0, nukes: 0, bots: 0, restaurado: 0, expulsados: 0 };

/* ───────────────────────── configuración ───────────────────────── */
const MODULOS = {
  antinuke: '🛡️ Anti-nuke (canales/roles/baneos masivos + restauración)', antiraid: '🚨 Anti-raid (entradas masivas)', antibots: '🤖 Anti-bots raros y cuentas sospechosas',
  antispam: '🚫 Anti-spam (flood, repetidos, estafas)', antilink: '🔗 Anti-link / invitaciones', antimencion: '📣 Anti-menciones masivas / @everyone',
  antitoxico: '☣️ Anti-toxicidad (insultos, odio, acoso)', antiwebhook: '🪝 Anti-webhooks no autorizados', antiescalada: '🔑 Anti-escalada de permisos (nadie se da Administrador)',
};
const on = (g, mod) => cfg.get(g, `seg_${mod}`, '1') === '1';
const num = (g, k, d) => { const v = cfg.get(g, `seg_${k}`); const n = Number(v); return v !== null && v !== '' && Number.isFinite(n) ? n : d; };
const lista = (g, k) => (cfg.get(g, k, '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const confiable = (guild, id) => id === client.user.id || id === SUPER || id === guild.ownerId || lista(guild.id, 'seg_whitelist').includes(id) || lista(guild.id, 'seg_bots_ok').includes(id);
const esTicket = (id) => !!db.prepare("SELECT 1 FROM tickets WHERE (channel=? OR vc=?) AND status!='closed'").get(id, id);
const nombreTag = (u) => (u ? `**${String(u.tag || u.username || u.id).replace(/[*_`~|]/g, '')}** (\`${u.id}\`)` : 'desconocido');

// Umbrales por defecto [cantidad, segundos]; se cambian con /seguridad umbral
const UMBRAL = { estructura: [3, 20], creacion: [6, 20], bans: [5, 30], kicks: [5, 30], webhooks: [3, 30], escalada: [2, 60] };
const ETIQ = { estructura: 'borrar canales/roles/emojis', creacion: 'crear canales/roles en masa', bans: 'banear miembros en masa', kicks: 'expulsar miembros en masa', webhooks: 'crear webhooks', escalada: 'darse permisos de administrador' };
const umbral = (g, k) => { const v = cfg.get(g, `seg_umbral_${k}`); if (v) { const [a, b] = v.split('/').map(Number); if (a > 0 && b > 0) return [a, b]; } return UMBRAL[k]; };
const ACCION_CAT = new Map([
  [AuditLogEvent.ChannelDelete, 'estructura'], [AuditLogEvent.RoleDelete, 'estructura'], [AuditLogEvent.EmojiDelete, 'estructura'],
  [AuditLogEvent.ChannelCreate, 'creacion'], [AuditLogEvent.RoleCreate, 'creacion'],
  [AuditLogEvent.MemberBanAdd, 'bans'], [AuditLogEvent.MemberKick, 'kicks'], [AuditLogEvent.WebhookCreate, 'webhooks'],
]);
const CRITICOS = P.Administrator | P.ManageGuild | P.ManageRoles;   // permisos que nadie no autorizado puede darse

/* ───────────────────────── alertas ───────────────────────── */
const ultimoDM = new Map();
async function alertar(guild, color, icono, titulo, desc, { ping = false, thumb = null } = {}) {
  try {
    const e = tarjeta(color, icono, titulo, String(desc).slice(0, 3900)); if (thumb) e.setThumbnail(thumb);
    const canalId = cfg.get(guild.id, 'canal_logs'), admin = ping ? cfg.get(guild.id, 'rol_admin') : null;
    let ok = false;
    if (canalId) {
      const ch = guild.channels.cache.get(canalId) || (await guild.channels.fetch(canalId).catch(() => null));
      if (ch?.isTextBased()) ok = await ch.send({ content: admin ? `<@&${admin}>` : undefined, embeds: [e], allowedMentions: { roles: admin ? [admin] : [], parse: [] } }).then(() => true).catch(() => false);
    }
    if (!ok && ping && Date.now() - (ultimoDM.get(guild.id) || 0) > 5 * 60000) {   // sin canal de logs (o lo borraron): se avisa al dueño por privado
      ultimoDM.set(guild.id, Date.now());
      const dueno = await guild.fetchOwner().catch(() => null);
      await dueno?.send({ embeds: [e] }).catch(() => {});
    }
  } catch (err) { logger.error('seguridad.alertar', err); }
}
const dmSeguro = (user, texto) => user.send({ content: texto }).then(() => true).catch(() => false);

/* ───────────────────────── snapshots y papelera (para restaurar) ───────────────────────── */
const snaps = new Map();       // guild -> { cur, prev }
const papelera = new Map();    // guild -> [{ t, tipo, id, data }]
const ataque = new Map();      // guild -> hasta cuándo no se toman snapshots (hay un ataque en curso)

const serCanal = (c) => ({
  id: c.id, name: c.name, type: c.type, parentId: c.parentId || null, pos: c.rawPosition ?? c.position ?? 0, topic: c.topic || null, nsfw: !!c.nsfw, slow: c.rateLimitPerUser || 0,
  bitrate: c.bitrate || null, limit: c.userLimit || 0,
  ow: [...(c.permissionOverwrites?.cache?.values() || [])].map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() })),
});
const serRol = (r) => ({ id: r.id, name: r.name, color: r.color, hoist: r.hoist, ment: r.mentionable, perms: r.permissions.bitfield.toString(), pos: r.position });

function tomarSnapshot(guild, forzar = false) {
  if (!forzar && (ataque.get(guild.id) || 0) > Date.now()) return null;       // en pleno ataque no se toman fotos del servidor dañado
  const canales = guild.channels.cache.filter((c) => !c.isThread()).map(serCanal);
  const roles = guild.roles.cache.filter((r) => !r.managed && r.id !== guild.id).map(serRol);
  const s = snaps.get(guild.id), prev = s?.cur;
  if (!forzar && prev && prev.canales.length >= 10 && canales.length < prev.canales.length * 0.6) { logger.warn(`Snapshot omitido en ${guild.name}: desaparecieron muchos canales de golpe`); return null; }
  const mr = {}; let n = 0;
  for (const m of guild.members.cache.values()) {
    if (m.user.bot || ++n > 5000) continue;
    const rs = m.roles.cache.filter((r) => !r.managed && r.id !== guild.id).map((r) => r.id);
    if (rs.length) mr[m.id] = rs;
  }
  const cur = { t: Date.now(), roles, canales, mr };
  snaps.set(guild.id, { cur, prev: prev || s?.prev || null });
  try { db.prepare('INSERT INTO seg_snap(guild,data,prev,ts) VALUES(?,?,?,?) ON CONFLICT(guild) DO UPDATE SET data=excluded.data, prev=excluded.prev, ts=excluded.ts').run(guild.id, JSON.stringify(cur), prev ? JSON.stringify(prev) : null, cur.t); }
  catch (e) { logger.error('seguridad.snapshot', e); }
  return cur;
}
function cargarSnapshot(guildId) {
  if (snaps.has(guildId)) return snaps.get(guildId);
  try {
    const r = db.prepare('SELECT data, prev FROM seg_snap WHERE guild=?').get(guildId);
    if (r) { const s = { cur: JSON.parse(r.data), prev: r.prev ? JSON.parse(r.prev) : null }; snaps.set(guildId, s); return s; }
  } catch (e) { logger.error('seguridad.cargarSnapshot', e); }
  return null;
}
const tPending = new Map();
const snapshotPronto = (guild) => { clearTimeout(tPending.get(guild.id)); tPending.set(guild.id, setTimeout(() => { try { tomarSnapshot(guild); } catch (e) { logger.error('snapshot', e); } }, 20000)); };

function aPapelera(guildId, tipo, id, data) {
  const arr = (papelera.get(guildId) || []).filter((x) => Date.now() - x.t < 2 * 3600e3);
  arr.push({ t: Date.now(), tipo, id, data }); if (arr.length > 400) arr.shift(); papelera.set(guildId, arr);
}
function buscarDatos(guildId, tipo, id) {
  const p = (papelera.get(guildId) || []).findLast((x) => x.tipo === tipo && x.id === id);
  if (p) return p.data;
  const s = cargarSnapshot(guildId), lst = (x) => (tipo === 'canal' ? x?.canales : x?.roles) || [];
  return lst(s?.cur).find((x) => x.id === id) || lst(s?.prev).find((x) => x.id === id) || null;
}

/* ───────────────────────── restauración ───────────────────────── */
const TEXTUALES = new Set([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia]);
const DE_VOZ = new Set([ChannelType.GuildVoice, ChannelType.GuildStageVoice]);

async function crearRol(guild, d) {
  return guild.roles.create({ name: d.name, color: d.color, hoist: d.hoist, mentionable: d.ment, permissions: BigInt(d.perms), reason: 'Anti-nuke: rol restaurado' });
}
async function crearCanal(guild, d, idMap) {
  const ow = (d.ow || []).map((o) => {
    const id = idMap.get(o.id) || o.id;
    if (o.type === OverwriteType.Role ? !guild.roles.cache.has(id) : !guild.members.cache.has(id)) return null;
    return { id, type: o.type, allow: BigInt(o.allow), deny: BigInt(o.deny) };
  }).filter(Boolean);
  const parent = d.parentId ? (idMap.get(d.parentId) || (guild.channels.cache.has(d.parentId) ? d.parentId : null)) : null;
  const o = { name: d.name, type: d.type, position: d.pos, permissionOverwrites: ow, reason: 'Anti-nuke: canal restaurado' };
  if (d.type !== ChannelType.GuildCategory) o.parent = parent;
  if (TEXTUALES.has(d.type)) { if (d.topic) o.topic = d.topic; o.nsfw = d.nsfw; if (d.slow) o.rateLimitPerUser = d.slow; }
  if (DE_VOZ.has(d.type)) { o.bitrate = Math.min(d.bitrate || 64000, guild.maximumBitrate || 96000); if (d.limit) o.userLimit = d.limit; }
  return { canal: await guild.channels.create(o), parent };
}
const yaExiste = (guild, d, idMap) => {
  const padre = d.parentId ? (idMap.get(d.parentId) || d.parentId) : null;
  return guild.channels.cache.some((c) => c.name === d.name && c.type === d.type && (c.parentId || null) === padre);
};

// Recrea roles y canales (roles primero, luego categorías, luego el resto) y devuelve cuántos se restauraron
async function restaurarElementos(guild, roles, canales) {
  const out = { roles: 0, canales: 0, miembros: 0, errores: 0 }, idMap = new Map(), nuevos = [];
  for (const d of roles) {
    if (guild.roles.cache.has(d.id)) continue;
    try { const r = await crearRol(guild, d); idMap.set(d.id, r.id); nuevos.push({ viejo: d.id, rol: r, pos: d.pos }); out.roles++; }
    catch (e) { out.errores++; logger.warn(`No pude restaurar el rol ${d.name}: ${e.message}`); }
    await sleep(200);
  }
  if (nuevos.length) {     // devolver cada rol a su posición (mejor esfuerzo)
    try { await guild.roles.setPositions(nuevos.map((n) => ({ role: n.rol.id, position: Math.max(1, Math.min(n.pos, guild.members.me.roles.highest.position - 1)) }))); } catch { /* jerarquía */ }
  }
  const orden = [...canales].sort((a, b) => (a.type === ChannelType.GuildCategory ? 0 : 1) - (b.type === ChannelType.GuildCategory ? 0 : 1) || a.pos - b.pos);
  const snap = cargarSnapshot(guild.id)?.cur;
  for (const d of orden) {
    if (guild.channels.cache.has(d.id) || idMap.has(d.id) || esTicket(d.id) || yaExiste(guild, d, idMap)) continue;
    try {
      const { canal } = await crearCanal(guild, d, idMap); idMap.set(d.id, canal.id); out.canales++;
      if (d.type === ChannelType.GuildCategory) {   // los canales que sobrevivieron vuelven a su categoría
        for (const h of (snap?.canales || []).filter((c) => c.parentId === d.id)) { const vivo = guild.channels.cache.get(h.id); if (vivo && !vivo.parentId) await vivo.setParent(canal.id, { lockPermissions: false }).catch(() => {}); }
      }
    } catch (e) { out.errores++; logger.warn(`No pude restaurar el canal ${d.name}: ${e.message}`); }
    await sleep(300);
  }
  stats.restaurado += out.roles + out.canales;
  if (nuevos.length && snap?.mr) reasignarMiembros(guild, nuevos, snap.mr).then((n) => { if (n) alertar(guild, C.ok, '👥', 'Roles reasignados', `Se devolvieron los roles restaurados a **${n}** miembros.`); }).catch((e) => logger.error('reasignar', e));
  return out;
}
// Devuelve los roles recreados a quienes los tenían (una sola petición por miembro)
async function reasignarMiembros(guild, nuevos, mr) {
  const mapa = new Map(nuevos.map((n) => [n.viejo, n.rol.id])); let hechos = 0;
  for (const [uid, rs] of Object.entries(mr)) {
    const ids = rs.map((r) => mapa.get(r)).filter(Boolean); if (!ids.length) continue;
    const m = guild.members.cache.get(uid); if (!m) continue;
    if (await m.roles.add(ids, 'Anti-nuke: roles restaurados').then(() => true).catch(() => false)) hechos++;
    if (hechos >= 800) break; await sleep(150);
  }
  return hechos;
}
// Para /seguridad restaurar: recrea todo lo que falte respecto a la última copia
async function restaurarFaltantes(guild) {
  const s = cargarSnapshot(guild.id); if (!s?.cur) return null;
  const roles = s.cur.roles.filter((r) => !guild.roles.cache.has(r.id)), canales = s.cur.canales.filter((c) => !guild.channels.cache.has(c.id) && !esTicket(c.id));
  if (!roles.length && !canales.length) return { roles: 0, canales: 0, miembros: 0, errores: 0, nada: true };
  return restaurarElementos(guild, roles, canales);
}

/* ───────────────────────── castigo ───────────────────────── */
async function neutralizar(guild, userId, motivo) {
  const res = { ok: false, acciones: [] };
  const modo = cfg.get(guild.id, 'seg_castigo', 'roles');
  const mem = guild.members.cache.get(userId) || (await guild.members.fetch(userId).catch(() => null));
  if (!mem) { if (await guild.bans.create(userId, { reason: motivo }).then(() => true).catch(() => false)) { res.ok = true; res.acciones.push('baneado (ya no estaba en el servidor)'); } return res; }
  const esBot = mem.user.bot;
  if ((modo === 'ban' || esBot) && mem.bannable) { if (await mem.ban({ reason: motivo }).then(() => true).catch(() => false)) { res.ok = true; res.acciones.push('baneado'); } }
  if (!res.ok && mem.manageable) {
    const conservar = mem.roles.cache.filter((r) => r.managed).map((r) => r.id), quitados = mem.roles.cache.filter((r) => r.id !== guild.id && !r.managed).map((r) => r.id);
    cfg.set(guild.id, `seg_quitados_${userId}`, quitados.join(','));
    if (await mem.roles.set(conservar, motivo).then(() => true).catch(() => false)) {
      res.ok = true; res.acciones.push(`se le quitaron ${quitados.length} rol(es)`);
      if (await mem.timeout(27 * 86400e3, motivo).then(() => true).catch(() => false)) res.acciones.push('silenciado 27 días');
    }
  }
  if (!res.ok && mem.bannable && (await mem.ban({ reason: motivo }).then(() => true).catch(() => false))) { res.ok = true; res.acciones.push('baneado (no se le pudieron quitar los roles)'); }
  if (!res.ok && mem.kickable && (await mem.kick(motivo).then(() => true).catch(() => false))) { res.ok = true; res.acciones.push('expulsado'); }
  if (!res.ok) res.acciones.push('⚠️ NO se pudo castigar: su rol está por encima del mío (sube el rol del bot al máximo)');
  return res;
}
// Para /seguridad perdonar: devuelve los roles que se le quitaron y le levanta el silencio
async function perdonar(guild, userId) {
  const mem = await guild.members.fetch(userId).catch(() => null), roles = lista(guild.id, `seg_quitados_${userId}`).filter((r) => guild.roles.cache.has(r));
  if (!mem) { const ok = await guild.bans.remove(userId, 'Perdonado por un administrador').then(() => true).catch(() => false); return { ok, texto: ok ? 'Se le quitó el baneo.' : 'No está en el servidor ni baneado.' }; }
  await mem.timeout(null).catch(() => {});
  if (roles.length) await mem.roles.add(roles, 'Perdonado por un administrador').catch(() => {});
  cfg.del(guild.id, `seg_quitados_${userId}`);
  return { ok: true, texto: `Silencio levantado${roles.length ? ` y ${roles.length} rol(es) devueltos` : ''}.` };
}

/* ───────────────────────── lockdown / pánico ───────────────────────── */
async function bloquear(guild) {
  const ids = [];
  const canales = [...guild.channels.cache.filter((c) => c.type === ChannelType.GuildText && c.permissionsFor(guild.roles.everyone)?.has(P.SendMessages)).values()];
  for (let i = 0; i < canales.length; i += 5) {
    await Promise.all(canales.slice(i, i + 5).map((c) => c.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }, { reason: 'Lockdown' }).then(() => ids.push(c.id)).catch(() => {})));
  }
  cfg.set(guild.id, 'lockdown_ids', [...new Set([...lista(guild.id, 'lockdown_ids'), ...ids])].join(','));
  return ids.length;
}
async function desbloquear(guild) {
  const ids = lista(guild.id, 'lockdown_ids');
  for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map((id) => guild.channels.cache.get(id)?.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: null }, { reason: 'Fin del lockdown' }).catch(() => {})));
  cfg.del(guild.id, 'lockdown_ids');
  return ids.length;
}
async function panico(guild, motivo) {
  const bloqueados = await bloquear(guild).catch(() => 0);
  await activarRaid(guild, 30 * 60000, `Pánico: ${motivo}`, [], true);
  await alertar(guild, C.err, '🆘', 'MODO PÁNICO', `${kv([['Motivo', motivo], ['Canales bloqueados', bloqueados], ['Raid', 'activo 30 min (invitaciones cerradas, entradas filtradas)']])}\n\nCuando todo esté bajo control usa \`/seguridad calma\`.`, { ping: true });
}

/* ───────────────────────── anti-nuke: auditoría en tiempo real ───────────────────────── */
const acciones = new Map();        // "guild:ejecutor" -> [{ t, k, action, target, hecho }]
const neutralizados = new Map();   // "guild:ejecutor" -> hasta cuándo se le sigue revirtiendo
const procesando = new Set(), barridos = new Map();

function registrar(guild, execId, k, entry) {
  const key = `${guild.id}:${execId}`, now = Date.now();
  const arr = (acciones.get(key) || []).filter((a) => now - a.t < 300000);
  arr.push({ t: now, k, action: entry.action, target: entry.targetId, hecho: false }); acciones.set(key, arr);
  ataque.set(guild.id, now + 3 * 60000);
  const [lim, seg] = umbral(guild.id, k);
  return { key, n: arr.filter((a) => a.k === k && now - a.t < seg * 1000).length, lim, seg };
}

async function revertir(guild, execId, key) {
  const lst = (acciones.get(key) || []).filter((a) => !a.hecho), r = { roles: 0, canales: 0, miembros: 0, errores: 0, desbaneados: 0, borrados: 0, expulsados: 0 };
  if (!lst.length) return r;
  lst.forEach((a) => { a.hecho = true; });
  const roles = [], canales = [];
  for (const a of lst) {
    if (a.action === AuditLogEvent.RoleDelete) { const d = buscarDatos(guild.id, 'rol', a.target); if (d) roles.push(d); }
    else if (a.action === AuditLogEvent.ChannelDelete) { if (esTicket(a.target)) continue; const d = buscarDatos(guild.id, 'canal', a.target); if (d) canales.push(d); }
  }
  if (roles.length || canales.length) Object.assign(r, await restaurarElementos(guild, roles, canales));
  for (const a of lst) {     // lo que creó el atacante se borra; los baneados se desbanean
    try {
      if (a.action === AuditLogEvent.ChannelCreate) { const c = guild.channels.cache.get(a.target); if (c && !esTicket(c.id) && await c.delete('Anti-nuke: creado por un atacante').then(() => true).catch(() => false)) r.borrados++; }
      else if (a.action === AuditLogEvent.RoleCreate) { const ro = guild.roles.cache.get(a.target); if (ro && await ro.delete('Anti-nuke: creado por un atacante').then(() => true).catch(() => false)) r.borrados++; }
      else if (a.action === AuditLogEvent.MemberBanAdd && !confiable(guild, a.target)) { if (await guild.bans.remove(a.target, 'Anti-nuke: baneo masivo revertido').then(() => true).catch(() => false)) r.desbaneados++; await sleep(120); }
      else if (a.action === AuditLogEvent.MemberKick) r.expulsados++;
    } catch (e) { r.errores++; }
  }
  return r;
}
function programarBarrido(guild, execId, key, ms) {
  if (barridos.has(key)) return;
  barridos.set(key, setTimeout(async () => {
    barridos.delete(key);
    try { const r = await revertir(guild, execId, key); if (r.roles || r.canales || r.desbaneados || r.borrados) alertar(guild, C.warn, '🧹', 'Barrido anti-nuke', `${kv([['Responsable', `<@${execId}>`], ['Roles restaurados', r.roles], ['Canales restaurados', r.canales], ['Desbaneados', r.desbaneados], ['Creaciones borradas', r.borrados]])}`, {}); } catch (e) { logger.error('seguridad.barrido', e); }
  }, ms));
}

async function reaccionar(guild, execId, key, k, motivoExtra) {
  const yaNeutralizado = (neutralizados.get(key) || 0) > Date.now();
  if (yaNeutralizado) { if (!procesando.has(key)) programarBarrido(guild, execId, key, 2500); return; }
  if (procesando.has(key)) return;
  procesando.add(key);
  try {
    neutralizados.set(key, Date.now() + 10 * 60000); ataque.set(guild.id, Date.now() + 15 * 60000); stats.nukes++;
    const user = await client.users.fetch(execId).catch(() => null);
    const castigo = await neutralizar(guild, execId, `Anti-nuke: ${ETIQ[k] || motivoExtra}`);     // 1.º frenar al atacante...
    if (!castigo.ok && cfg.get(guild.id, 'seg_panico_auto', '1') === '1') panico(guild, 'No pude castigar al responsable de un ataque').catch((e) => logger.error('panico', e));
    await sleep(500);
    const rev = await revertir(guild, execId, key);                                                // 2.º ...reparar el daño
    await alertar(guild, C.err, '🛡️', 'ANTI-NUKE ACTIVADO', kv([
      ['Responsable', nombreTag(user) || `<@${execId}>`], ['Qué hizo', `Superó el límite de **${ETIQ[k] || motivoExtra}**`], ['Castigo', castigo.acciones.join(' · ') || '—'],
      ['Roles restaurados', rev.roles], ['Canales restaurados', rev.canales], ['Baneos revertidos', rev.desbaneados], ['Creaciones borradas', rev.borrados],
      ...(rev.expulsados ? [['Expulsados (no reversible)', rev.expulsados]] : []), ...(rev.errores ? [['Errores al restaurar', rev.errores]] : []),
    ]) + '\n\n-# Si fue un error: `/seguridad perdonar` le devuelve sus roles. Para que no vuelva a pasar con alguien de confianza: `/seguridad whitelist`.', { ping: true, thumb: user?.displayAvatarURL() });
    programarBarrido(guild, execId, key, 20000);       // 3.º repasa lo que haya llegado después
    setTimeout(() => { try { tomarSnapshot(guild, true); } catch { /* nada */ } }, 10 * 60000 + 5000);
  } catch (e) { logger.error('seguridad.reaccionar', e); }
  finally { procesando.delete(key); }
}

async function auditoria(entry, guild) {
  try {
    if (!on(guild.id, 'antinuke')) return;
    const execId = entry.executorId; if (!execId || confiable(guild, execId)) return;
    const a = entry.action;

    // bots que no agregó alguien de confianza
    if (a === AuditLogEvent.BotAdd && on(guild.id, 'antibots')) {
      stats.bots++;
      const bot = await guild.members.fetch(entry.targetId).catch(() => null);
      if (bot?.kickable) await bot.kick('Anti-bots: bot no autorizado').catch(() => {});
      const user = await client.users.fetch(execId).catch(() => null);
      return void alertar(guild, C.err, '🤖', 'Bot no autorizado expulsado', `${kv([['Bot', `<@${entry.targetId}> (\`${entry.targetId}\`)`], ['Lo agregó', nombreTag(user)], ['Resultado', bot?.kickable ? 'expulsado' : 'no pude expulsarlo (jerarquía)']])}\n\n-# Si es un bot legítimo, autorízalo con \`/seguridad bot\` o pide al dueño que lo agregue.`, { ping: true });
    }
    // permisos peligrosos: nadie no autorizado puede darse Administrador / Gestionar servidor / Gestionar roles
    if (a === AuditLogEvent.RoleUpdate && on(guild.id, 'antiescalada')) {
      const ch = (entry.changes || []).find((c) => c.key === 'permissions'); if (!ch) return;
      const ant = BigInt(ch.old ?? 0), nue = BigInt(ch.new ?? 0);
      if (!((nue & ~ant) & CRITICOS)) return;
      const rol = guild.roles.cache.get(entry.targetId);
      if (rol) await rol.setPermissions(ant, 'Anti-escalada: permisos peligrosos revertidos').catch(() => {});
      await alertar(guild, C.err, '🔑', 'Escalada de permisos bloqueada', kv([['Responsable', `<@${execId}>`], ['Rol', `<@&${entry.targetId}>`], ['Resultado', rol ? 'permisos devueltos a como estaban' : 'el rol ya no existe']]), { ping: true });
      const x = registrar(guild, execId, 'escalada', entry); if (x.n >= x.lim) await reaccionar(guild, execId, x.key, 'escalada');
      return;
    }
    if (a === AuditLogEvent.MemberRoleUpdate && on(guild.id, 'antiescalada')) {
      const add = (entry.changes || []).find((c) => c.key === '$add'); if (!add) return;
      const mem = guild.members.cache.get(entry.targetId); let revertidos = 0;
      for (const rr of add.new || []) {
        const rol = guild.roles.cache.get(rr.id);
        if (rol && rol.permissions.bitfield & CRITICOS && mem && await mem.roles.remove(rol, 'Anti-escalada: rol con permisos peligrosos').then(() => true).catch(() => false)) revertidos++;
      }
      if (revertidos) {
        await alertar(guild, C.err, '🔑', 'Rol peligroso quitado', kv([['Responsable', `<@${execId}>`], ['Miembro', `<@${entry.targetId}>`], ['Roles quitados', revertidos]]) + '\n\n-# Solo el dueño y la whitelist pueden dar roles con Administrador / Gestionar servidor / Gestionar roles.', { ping: true });
        const x = registrar(guild, execId, 'escalada', entry); if (x.n >= x.lim) await reaccionar(guild, execId, x.key, 'escalada');
      }
      return;
    }
    if (a === AuditLogEvent.MemberPrune) { registrar(guild, execId, 'kicks', entry); return void reaccionar(guild, execId, `${guild.id}:${execId}`, 'kicks', 'purga masiva de miembros'); }

    const k = ACCION_CAT.get(a); if (!k) return;
    if ((a === AuditLogEvent.ChannelDelete || a === AuditLogEvent.ChannelCreate) && esTicket(entry.targetId)) return;   // el staff cierra tickets a mano: no cuenta
    if (a === AuditLogEvent.WebhookCreate && on(guild.id, 'antiwebhook')) guild.fetchWebhooks().then((w) => w.get(entry.targetId)?.delete('Anti-webhook: creado por alguien no autorizado')).catch(() => {});
    const x = registrar(guild, execId, k, entry);
    if (x.n >= x.lim || (neutralizados.get(x.key) || 0) > Date.now()) await reaccionar(guild, execId, x.key, k);
  } catch (e) { logger.error('seguridad.auditoria', e); }
}

/* ───────────────────────── anti-raid / anti-bots raros ───────────────────────── */
const joins = new Map(), raidHasta = new Map(), raidTimers = new Map();
const enRaid = (g) => (raidHasta.get(g) || 0) > Date.now();
const normNombre = (n) => String(n || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 5);
function maxSimilares(nombres) { const c = new Map(); for (const n of nombres) if (n.length >= 3) c.set(n, (c.get(n) || 0) + 1); return Math.max(0, ...c.values()); }

function sospecha(m) {
  let puntos = 0; const razones = [];
  const edad = Date.now() - m.user.createdTimestamp, nombre = `${m.user.username} ${m.user.globalName || ''}`;
  if (edad < 86400e3) { puntos += 3; razones.push('cuenta de menos de 1 día'); } else if (edad < 7 * 86400e3) { puntos += 1; razones.push('cuenta de menos de 7 días'); }
  if (!m.user.avatar) { puntos += 1; razones.push('sin foto de perfil'); }
  if (/discord\.gg|discord\.com\/invite|\.gg\/|free ?nitro|nitro ?gratis|steam ?gift|airdrop|crypto|onlyfans|\b18\+|nude|porn|hentai|t\.me\/|giveaway|sorteo gratis/i.test(nombre)) { puntos += 4; razones.push('nombre de estafa/publicidad'); }
  if (/[bcdfghjklmnpqrstvwxyz]{7,}/i.test(m.user.username) || /\d{6,}/.test(m.user.username)) { puntos += 1; razones.push('nombre aleatorio'); }
  try { if (m.user.flags?.has('Spammer')) { puntos += 5; razones.push('marcada como spammer por Discord'); } } catch { /* flag no disponible */ }
  return { puntos, razones };
}
async function expulsarEntrante(m, motivo, accion = 'kick') {
  stats.expulsados++;
  await dmSeguro(m.user, `🛡️ Fuiste expulsado de **${m.guild.name}** por seguridad (${motivo}). Si fue un error, vuelve a entrar más tarde.`);
  if (accion === 'ban' && m.bannable) return m.ban({ reason: `Anti-raid: ${motivo}` }).then(() => true).catch(() => false);
  return m.kickable ? m.kick(`Anti-raid: ${motivo}`).then(() => true).catch(() => false) : false;
}

async function activarRaid(guild, ms, motivo, ids = [], silencioso = false) {
  const ya = enRaid(guild.id); raidHasta.set(guild.id, Date.now() + ms); cfg.set(guild.id, 'seg_raid_hasta', Date.now() + ms);
  clearTimeout(raidTimers.get(guild.id)); raidTimers.set(guild.id, setTimeout(() => finRaid(guild).catch((e) => logger.error('finRaid', e)), ms));
  if (ya) return;
  stats.raids++;
  if (cfg.get(guild.id, 'seg_invites_off') !== '1') { if (await guild.disableInvites(true).then(() => true).catch(() => false)) cfg.set(guild.id, 'seg_invites_off', '1'); }
  let expulsados = 0;
  for (const id of ids) {   // los que entraron en la ráfaga que disparó la alarma
    const m = guild.members.cache.get(id); if (!m || m.user.bot || confiable(guild, id)) continue;
    const s = sospecha(m); if (s.puntos >= 2 || Date.now() - m.user.createdTimestamp < 30 * 86400e3) { if (await expulsarEntrante(m, 'raid detectado', cfg.get(guild.id, 'seg_raid_accion', 'kick'))) expulsados++; await sleep(150); }
  }
  if (!silencioso) await alertar(guild, C.err, '🚨', 'MODO RAID ACTIVADO', `${kv([['Motivo', motivo], ['Duración', `${Math.round(ms / 60000)} min`], ['Invitaciones', 'cerradas'], ['Expulsados de la ráfaga', expulsados]])}\n\nMientras dure, se expulsa a quien entre con cuenta nueva (<30 días) o sospechosa.\n-# Termina solo, o con \`/seguridad raid accion:desactivar\`.`, { ping: true });
}
async function finRaid(guild, manual = false) {
  clearTimeout(raidTimers.get(guild.id)); raidTimers.delete(guild.id); raidHasta.delete(guild.id); cfg.del(guild.id, 'seg_raid_hasta');
  if (cfg.get(guild.id, 'seg_invites_off') === '1') { await guild.disableInvites(false).catch(() => {}); cfg.del(guild.id, 'seg_invites_off'); }
  await alertar(guild, C.ok, '✅', 'Modo raid terminado', `${manual ? 'Un administrador lo desactivó' : 'Pasó el tiempo sin nuevos incidentes'}. Invitaciones reabiertas.`);
}

// Devuelve true si el que entró fue expulsado/baneado (events.js entonces no le da la bienvenida)
async function alEntrar(m) {
  try {
    const g = m.guild; if (m.user.bot || confiable(g, m.id)) return false;
    const now = Date.now(), arr = (joins.get(g.id) || []).filter((j) => now - j.t < 120000);
    arr.push({ t: now, id: m.id, n: normNombre(m.user.username) }); joins.set(g.id, arr);

    if (on(g.id, 'antiraid')) {
      const seg = num(g.id, 'raid_segundos', 10), lim = num(g.id, 'raid_joins', 7), rec = arr.filter((j) => now - j.t < seg * 1000), sim = maxSimilares(rec.map((j) => j.n));
      if (!enRaid(g.id) && (rec.length >= lim || (rec.length >= 4 && sim >= 4))) {
        await activarRaid(g, 10 * 60000, `${rec.length} entradas en ${seg}s${sim >= 4 ? ` (${sim} con nombres parecidos)` : ''}`, rec.map((j) => j.id));
        return !m.guild.members.cache.has(m.id);
      }
      if (enRaid(g.id)) {
        const s = sospecha(m);
        if (s.puntos >= 2 || Date.now() - m.user.createdTimestamp < 30 * 86400e3) return await expulsarEntrante(m, 'modo raid activo', cfg.get(g.id, 'seg_raid_accion', 'kick'));
      }
      const minDias = num(g.id, 'edad_minima', 0);
      if (minDias > 0 && now - m.user.createdTimestamp < minDias * 86400e3) return await expulsarEntrante(m, `tu cuenta debe tener al menos ${minDias} día(s)`);
    }
    if (on(g.id, 'antibots')) {
      const s = sospecha(m);
      if (s.puntos >= 5) {
        const ok = await expulsarEntrante(m, s.razones.join(', '));
        if (ok) alertar(g, C.warn, '🕵️', 'Cuenta sospechosa expulsada', kv([['Usuario', nombreTag(m.user)], ['Razones', s.razones.join(', ')]]));
        return ok;
      }
    }
  } catch (e) { logger.error('seguridad.alEntrar', e); }
  return false;
}

/* ───────────────────────── mensajes: spam, links, menciones, estafas, toxicidad ───────────────────────── */
const hist = new Map();       // "guild:user" -> [{ t, ch, id, h }]
const strikes = new Map();    // "guild:user" -> { n, t }
const flujoBots = new Map();
const ultimoLog = new Map();
const PHISH = /(?:free|gratis|gratuito)\s+nitro|nitro\s+(?:gratis|free)|discord\.gift|dlscord|discorcl|d1scord|disc0rd|steamcomrnunity|steamcommunlty|@everyone[\s\S]{0,60}(?:nitro|giveaway|airdrop|steam|\bcrypto\b)|claim\s+your\s+(?:gift|nitro|reward)|you\s+(?:have\s+)?been\s+gifted|(?:ganaste|has ganado)\s+(?:un\s+)?(?:nitro|sorteo)|click\s+here\s+to\s+claim/i;
const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite|discord\.me|discord\.io|dsc\.gg)\/[\w-]+/i;
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>()]+/gi;
const DOMINIOS_OK = ['tenor.com', 'giphy.com', 'media.discordapp.net', 'cdn.discordapp.com', 'media.tenor.com'];
const normMsg = (t) => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]/g, '').slice(0, 200);

function hostDe(u) { try { return new URL(/^https?:/i.test(u) ? u : `http://${u}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } }
function linksNoPermitidos(texto, extra) {
  const ok = [...DOMINIOS_OK, ...extra.map((d) => d.toLowerCase())];
  return (texto.match(URL_RE) || []).filter((u) => { const h = hostDe(u); return h && !ok.some((d) => h === d || h.endsWith(`.${d}`)); });
}
function sumarStrike(g, uid, pts) {
  const k = `${g}:${uid}`, now = Date.now(), s = strikes.get(k) || { n: 0, t: now };
  if (now - s.t > 10 * 60000) s.n = 0;
  s.n += pts; s.t = now; strikes.set(k, s);
  if (strikes.size > 3000) for (const [kk, v] of strikes) if (now - v.t > 600000) strikes.delete(kk);
  return s.n;
}
async function borrarRecientes(guild, uid, ms = 60000) {
  const lst = (hist.get(`${guild.id}:${uid}`) || []).filter((x) => Date.now() - x.t < ms), porCanal = new Map();
  for (const x of lst) { if (!porCanal.has(x.ch)) porCanal.set(x.ch, []); porCanal.get(x.ch).push(x.id); }
  for (const [ch, ids] of porCanal) { const c = guild.channels.cache.get(ch); if (c?.isTextBased()) { if (ids.length > 1) await c.bulkDelete(ids, true).catch(() => {}); else await c.messages.delete(ids[0]).catch(() => {}); } }
}

// Aplica la sanción a un mensaje infractor: borra, suma strikes, silencia según la escalera y avisa
async function sancionar(msg, { tipo, motivo, pts = 1, grave = false, rafaga = false, detalle = '' }) {
  const g = msg.guild, m = msg.member; if (!m) return;
  msg.delete().catch(() => {});
  if (rafaga) await borrarRecientes(g, msg.author.id);
  const total = sumarStrike(g.id, msg.author.id, pts);
  let ms = total >= 12 ? 24 * 3600e3 : total >= 8 ? 6 * 3600e3 : total >= 5 ? 3600e3 : total >= 3 ? 10 * 60e3 : 0;
  if (grave) ms = Math.max(ms, 3600e3);
  let castigo = 'mensaje eliminado';
  if (ms && m.moderatable && await m.timeout(ms, `Seguridad: ${motivo}`).then(() => true).catch(() => false)) castigo = `silenciado ${ms >= 3600e3 ? `${Math.round(ms / 3600e3)} h` : `${Math.round(ms / 60e3)} min`}`;
  if (tipo === 'link') stats.links++; else if (tipo === 'toxicidad') stats.toxico++; else stats.spam++;
  const w = await msg.channel.send({ content: `${msg.author}`, embeds: [tarjeta(C.warn, '🛡️', motivo, `${castigo === 'mensaje eliminado' ? 'Tu mensaje fue eliminado.' : `Fuiste **${castigo}**.`}\n-# Infracciones recientes: ${total}. Al acumular más, el silencio será más largo.`)], allowedMentions: { users: [msg.author.id] } }).catch(() => null);
  if (w) setTimeout(() => w.delete().catch(() => {}), 7000);
  const k = `${g.id}:${msg.author.id}:${tipo}`;
  if (Date.now() - (ultimoLog.get(k) || 0) > 15000 || grave) {
    ultimoLog.set(k, Date.now()); if (ultimoLog.size > 2000) for (const [kk, t] of ultimoLog) if (Date.now() - t > 60000) ultimoLog.delete(kk);
    alertar(g, grave ? C.err : C.warn, tipo === 'toxicidad' ? '☣️' : tipo === 'link' ? '🔗' : '🚫', `Seguridad · ${motivo}`, `${kv([['Usuario', `${msg.author} (\`${msg.author.id}\`)`], ['Canal', `${msg.channel}`], ['Sanción', castigo], ['Infracciones', total], ['Detalle', detalle]])}${msg.content ? `\n>>> ${msg.content.slice(0, 400).replace(/`/g, "'")}` : ''}`, { thumb: msg.author.displayAvatarURL(), ping: grave });
  }
}

async function revisarConIA(msg, previo) {
  const r = await tox.revisarIA(msg.content, msg.guild.id);
  if (!r?.toxico) return;
  await sancionar(msg, { tipo: 'toxicidad', motivo: 'Toxicidad detectada', pts: r.grave ? 3 : 2, grave: r.grave, detalle: `revisado por IA: ${r.motivo || previo?.motivo || ''}` });
}

async function mensajeWebhook(msg) {
  const g = msg.guild;
  if (!on(g.id, 'antiwebhook') || !(/@(everyone|here)/i.test(msg.content || '') || INVITE.test(msg.content || '') || PHISH.test(msg.content || ''))) return false;
  msg.delete().catch(() => {});
  const wh = await msg.fetchWebhook().catch(() => null);
  if (wh && wh.owner?.id !== client.user.id) await wh.delete('Anti-webhook: spam de un webhook').catch(() => {});
  alertar(g, C.err, '🪝', 'Webhook de spam eliminado', kv([['Canal', `${msg.channel}`], ['Webhook', wh?.name || msg.author.username]]) + `\n>>> ${(msg.content || '').slice(0, 300)}`, { ping: true });
  return true;
}
async function mensajeBot(msg) {
  const g = msg.guild;
  if (!on(g.id, 'antibots') || confiable(g, msg.author.id)) return false;
  const k = `${g.id}:${msg.author.id}`, now = Date.now(), c = normMsg(msg.content || '');
  const arr = (flujoBots.get(k) || []).filter((x) => now - x.t < 5000); arr.push({ t: now, c }); flujoBots.set(k, arr);
  if (flujoBots.size > 500) for (const [kk, v] of flujoBots) if (!v.length || now - v[v.length - 1].t > 10000) flujoBots.delete(kk);
  const malo = /@(everyone|here)/i.test(msg.content || '') || INVITE.test(msg.content || '') || PHISH.test(msg.content || '');
  const repetido = arr.filter((x) => x.c && x.c === c).length >= Math.ceil(arr.length * 0.7);
  if ((malo && arr.length >= 3) || PHISH.test(msg.content || '') || (arr.length >= 12 && repetido)) {
    msg.delete().catch(() => {});
    const bot = await g.members.fetch(msg.author.id).catch(() => null);
    const ok = bot?.kickable ? await bot.kick('Anti-bots: bot spameando').then(() => true).catch(() => false) : false;
    flujoBots.delete(k); stats.bots++;
    alertar(g, C.err, '🤖', 'Bot spammer expulsado', kv([['Bot', `${msg.author} (\`${msg.author.id}\`)`], ['Canal', `${msg.channel}`], ['Resultado', ok ? 'expulsado' : 'no pude expulsarlo (jerarquía)']]), { ping: true });
    return true;
  }
  return false;
}

// ¿Se debe borrar/sancionar este mensaje? true = ya se encargó (events.js no lo procesa más)
async function mensaje(msg) {
  try {
    const g = msg.guild; if (!g || msg.system) return false;
    if (msg.webhookId) return await mensajeWebhook(msg);
    if (msg.author.bot) return await mensajeBot(msg);
    const m = msg.member; if (!m || esStaff(m) || confiable(g, msg.author.id)) return false;
    const c = msg.content || '', gid = g.id, ticket = esTicket(msg.channel.id), now = Date.now();

    // registro del flujo de mensajes del usuario
    const k = `${gid}:${msg.author.id}`, h = normMsg(c);
    const arr = (hist.get(k) || []).filter((x) => now - x.t < 60000); arr.push({ t: now, ch: msg.channel.id, id: msg.id, h }); hist.set(k, arr.slice(-40));
    if (hist.size > 4000) for (const [kk, v] of hist) if (!v.length || now - v[v.length - 1].t > 120000) hist.delete(kk);

    // 1) estafas / phishing (nitro gratis, enlaces falsos): borra todo lo reciente y silencia fuerte; suelen ser cuentas robadas
    if (on(gid, 'antispam') && PHISH.test(c)) { await sancionar(msg, { tipo: 'spam', motivo: 'Estafa / phishing', pts: 6, grave: true, rafaga: true, detalle: 'posible cuenta robada' }); return true; }

    // 2) invitaciones y links (en tickets se permiten: ahí se mandan pruebas y la invitación de las alianzas)
    if (!ticket && on(gid, 'antilink')) {
      if (INVITE.test(c)) { await sancionar(msg, { tipo: 'link', motivo: 'Invitaciones no permitidas', pts: 2, detalle: 'invitación a otro servidor' }); return true; }
      const malos = linksNoPermitidos(c, lista(gid, 'seg_links_ok'));
      if (malos.length) { await sancionar(msg, { tipo: 'link', motivo: 'Links no permitidos', pts: now - (m.joinedTimestamp || 0) < 10 * 60000 ? 2 : 1, detalle: malos.slice(0, 2).join(' ') }); return true; }
    }

    // 3) menciones masivas y @everyone
    if (on(gid, 'antimencion')) {
      const ments = msg.mentions.users.filter((u) => !u.bot && u.id !== msg.author.id).size + msg.mentions.roles.size;
      if (/@(everyone|here)/i.test(c) || msg.mentions.everyone) { await sancionar(msg, { tipo: 'spam', motivo: 'Uso de @everyone / @here', pts: 2, detalle: 'no tienes permiso para mencionar a todos' }); return true; }
      if (ments >= 8) { await sancionar(msg, { tipo: 'spam', motivo: 'Menciones masivas', pts: 5, grave: true, rafaga: true, detalle: `${ments} menciones` }); return true; }
      if (ments >= 5) { await sancionar(msg, { tipo: 'spam', motivo: 'Demasiadas menciones', pts: 2, detalle: `${ments} menciones` }); return true; }
    }

    // 4) toxicidad
    if (on(gid, 'antitoxico') && c.length >= 3) {
      const r = tox.analizar(c, { mencion: msg.mentions.users.some((u) => u.id !== msg.author.id && !u.bot), extra: cfg.get(gid, 'seg_palabras', ''), nivel: cfg.get(gid, 'seg_toxicidad', 'medio'), ticket });
      if (r.nivel === 3) { await sancionar(msg, { tipo: 'toxicidad', motivo: r.motivo, pts: 4, grave: true, detalle: `coincidencia: ${r.palabra}` }); return true; }
      if (r.nivel === 2) { await sancionar(msg, { tipo: 'toxicidad', motivo: r.motivo, pts: 2, detalle: `coincidencia: ${r.palabra}` }); return true; }
      if (r.dudoso) revisarConIA(msg, r).catch((e) => logger.error('seguridad.revisarConIA', e));     // sin bloquear: la IA decide y, si es tóxico, se borra después
    }

    // 5) spam
    if (on(gid, 'antispam')) {
      const ult5 = arr.filter((x) => now - x.t < 5000).length, rep = h.length >= 4 ? arr.filter((x) => x.h === h && now - x.t < 30000) : [];
      const canalesRep = new Set(rep.map((x) => x.ch)).size;
      if (ult5 >= 6) { await sancionar(msg, { tipo: 'spam', motivo: 'Flood de mensajes', pts: 3, rafaga: true, detalle: `${ult5} mensajes en 5 s` }); return true; }
      if (canalesRep >= 3) { await sancionar(msg, { tipo: 'spam', motivo: 'Mismo mensaje en varios canales', pts: 5, grave: true, rafaga: true, detalle: `${canalesRep} canales` }); return true; }
      if (rep.length >= 3) { await sancionar(msg, { tipo: 'spam', motivo: 'Mensajes repetidos', pts: 2, rafaga: true, detalle: `${rep.length} veces en 30 s` }); return true; }
      const letras = c.replace(/[^a-zA-ZáéíóúÁÉÍÓÚñÑ]/g, ''), emojis = (c.match(/<a?:\w+:\d+>|\p{Extended_Pictographic}/gu) || []).length;
      if (letras.length >= 20 && (c.replace(/[^A-ZÁÉÍÓÚÑ]/g, '').length / letras.length) > 0.75) { await sancionar(msg, { tipo: 'spam', motivo: 'Exceso de mayúsculas', pts: 1 }); return true; }
      if (emojis > 15) { await sancionar(msg, { tipo: 'spam', motivo: 'Exceso de emojis', pts: 1, detalle: `${emojis} emojis` }); return true; }
      if ((c.match(/\n/g) || []).length >= 18 || (c.match(/[\u0300-\u036f]/g) || []).length > 25) { await sancionar(msg, { tipo: 'spam', motivo: 'Mensaje abusivo (saltos de línea / texto distorsionado)', pts: 1 }); return true; }
      if (msg.attachments.size >= 8) { await sancionar(msg, { tipo: 'spam', motivo: 'Demasiados archivos', pts: 2, detalle: `${msg.attachments.size} archivos` }); return true; }
    }
  } catch (e) { logger.error('seguridad.mensaje', e); }
  return false;
}

/* ───────────────────────── arranque ───────────────────────── */
function registrarEventos(c) {
  client = c;
  c.on(Events.GuildAuditLogEntryCreate, (entry, guild) => { auditoria(entry, guild); });
  c.on(Events.ChannelDelete, (ch) => { if (ch.guild && !ch.isThread?.()) aPapelera(ch.guild.id, 'canal', ch.id, serCanal(ch)); });
  c.on(Events.GuildRoleDelete, (r) => { if (!r.managed) aPapelera(r.guild.id, 'rol', r.id, serRol(r)); });
  for (const ev of [Events.ChannelCreate, Events.GuildRoleCreate]) c.on(ev, (x) => { if (x.guild) snapshotPronto(x.guild); });
  c.on(Events.ChannelUpdate, (_a, ch) => { if (ch.guild) snapshotPronto(ch.guild); });
  c.on(Events.GuildRoleUpdate, (_a, r) => snapshotPronto(r.guild));
  c.once(Events.ClientReady, async () => {
    for (const g of c.guilds.cache.values()) {
      try {
        if (!g.members.me.permissions.has(P.ViewAuditLog)) { logger.warn(`Seguridad: sin permiso "Ver registro de auditoría" en ${g.name}: el anti-nuke no funcionará`); alertar(g, C.warn, '⚠️', 'Anti-nuke sin permisos', 'Al bot le falta el permiso **Ver registro de auditoría** (o **Administrador**). Sin él no puede detectar ataques.', { ping: true }); }
        await g.members.fetch({ time: 25000 }).catch(() => {});      // para que la copia incluya los roles de todos los miembros
        cargarSnapshot(g.id); tomarSnapshot(g, !snaps.get(g.id)?.cur);
        const hasta = Number(cfg.get(g.id, 'seg_raid_hasta') || 0);      // un raid que estaba activo antes del reinicio
        if (hasta > Date.now()) { raidHasta.set(g.id, hasta); raidTimers.set(g.id, setTimeout(() => finRaid(g).catch(() => {}), hasta - Date.now())); }
        else if (cfg.get(g.id, 'seg_invites_off') === '1') await finRaid(g);
      } catch (e) { logger.error('seguridad.arranque', e); }
    }
    setInterval(() => { for (const g of c.guilds.cache.values()) { try { tomarSnapshot(g); } catch (e) { logger.error('snapshot periódico', e); } } }, 10 * 60000).unref?.();
    logger.info('🛡️ Seguridad activa: anti-nuke, anti-raid, anti-bots, anti-spam, anti-toxicidad');
  });
}

const estadoRaid = (g) => ({ activo: enRaid(g), hasta: raidHasta.get(g) || 0 });
const infoSnapshot = (g) => { const s = cargarSnapshot(g); return s?.cur ? { t: s.cur.t, canales: s.cur.canales.length, roles: s.cur.roles.length } : null; };

module.exports = { registrarEventos, mensaje, alEntrar, MODULOS, UMBRAL, on, num, lista, confiable, estadoRaid, activarRaid, finRaid, bloquear, desbloquear, panico, tomarSnapshot, restaurarFaltantes, perdonar, infoSnapshot, stats, sospecha };
