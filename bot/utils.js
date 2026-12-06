const { EmbedBuilder, MessageFlags, ActivityType } = require('discord.js');
const { cfg } = require('./db');
const { esSuper } = require('./permisos');

// ───────────────────────── Sistema de diseño ─────────────────────────
// Colores semánticos (mismas claves de siempre) + marca (amarillo/azul/rojo de Colombia)
const C = { ok: 0x2ecc71, err: 0xe74c3c, info: 0x3498db, warn: 0xf1c40f, gold: 0xf39c12, neon: 0x00e5ff, brand: 0xfcd116, blue: 0x003893, red: 0xce1126, dark: 0x2b2d31 };
const EPH = MessageFlags.Ephemeral;
const IC = { ok: '✅', err: '❌', warn: '⚠️', info: 'ℹ️', deny: '⛔', wait: '⏳' };
const LINEA = '▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬';
const marca = { icon: null, nombre: process.env.BOT_NOMBRE || 'Bogota Community RP' };
const setMarca = (client) => { marca.icon = client.user.displayAvatarURL({ size: 128 }); };

// Embed base: todos los embeds del bot pasan por aquí (footer con el avatar del bot + hora)
const emb = (color, title, desc) => {
  const e = new EmbedBuilder().setColor(color).setTimestamp().setFooter({ text: marca.nombre, iconURL: marca.icon || undefined });
  if (title) e.setTitle(title);
  if (desc) e.setDescription(desc);
  return e;
};
// Aviso compacto: una línea con icono y barra de color (respuestas rápidas)
const conEmoji = (t) => /^\p{Extended_Pictographic}/u.test(String(t));
const aviso = (tipo, texto) => new EmbedBuilder().setColor(C[tipo === 'deny' ? 'err' : tipo]).setDescription(conEmoji(texto) ? String(texto) : `${IC[tipo]}  ${texto}`);
// Tarjeta con título (resultados importantes)
const tarjeta = (color, icono, titulo, desc) => emb(color, `${icono}  ${titulo}`, desc);
// Texto en bloque de cita para detalles: `detalle('Usuario', x)`
const kv = (pares) => pares.filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `> **${k}:** ${v}`).join('\n');

// Envía un embed como respuesta a una interacción, sea cual sea su estado (nueva, diferida o ya respondida)
function enviar(i, embed, o = {}) {
  const { eph = true, ...rest } = o;
  const p = { embeds: [embed], ...rest };
  if (i.deferred && !i.replied) return i.editReply({ content: '', components: [], ...p });
  if (i.replied || i.deferred) return i.followUp({ ...p, flags: eph ? EPH : undefined });
  return i.reply({ ...p, flags: eph ? EPH : undefined });
}
const R = {
  ok: (i, t, o) => enviar(i, aviso('ok', t), o),
  err: (i, t, o) => enviar(i, aviso('err', t), o),
  warn: (i, t, o) => enviar(i, aviso('warn', t), o),
  info: (i, t, o) => enviar(i, aviso('info', t), o),
  deny: (i, t = 'No tienes permiso para usar esto.', o) => enviar(i, aviso('deny', t), o),
  embed: enviar,
};

const money = (n) => '$' + Number(n).toLocaleString('es-CO');
const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const tsr = (ms) => `<t:${Math.floor(ms / 1000)}:R>`;
const tsd = (ms) => `<t:${Math.floor(ms / 1000)}:d>`;

const canal = async (guild, key) => {
  const id = cfg.get(guild.id, 'canal_' + key);
  if (!id) return null;
  return guild.channels.cache.get(id) || (await guild.channels.fetch(id).catch(() => null));
};
const log = async (guild, key, embed, extra = {}) => {
  const ch = await canal(guild, key);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed], ...extra }).catch(() => {});
};

const UNITS = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
const parseDur = (s) => { const m = /^(\d+)\s*([smhd])$/i.exec(String(s).trim()); return m ? Number(m[1]) * UNITS[m[2].toLowerCase()] : null; };
const fmtDur = (ms) => {
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || `${s}s`;
};

// ¿Puede el que ejecuta actuar sobre el objetivo? (jerarquía de roles)
const jerarquiaOk = (i, target) => {
  if (target.id === i.client.user.id) return false;
  if (esSuper(i.user)) return true;
  if (target.id === i.guild.ownerId) return false;
  return i.user.id === i.guild.ownerId || i.member.roles.highest.position > target.roles.highest.position;
};

// DM seguro: devuelve true/false (false = el usuario tiene los mensajes privados cerrados)
const dm = async (user, embed, extra = {}) => { try { await user.send({ embeds: [embed], ...extra }); return true; } catch { return false; } };
const dmEmbed = (guild, color, title, desc) => emb(color, title, desc).setAuthor({ name: guild.name, iconURL: guild.iconURL() || undefined }).setThumbnail(guild.iconURL({ size: 128 }) || null);
const enlace = (guild, canalId) => `https://discord.com/channels/${guild.id}/${canalId}`;

async function aplicarEstado(client, guild) {
  const abierto = cfg.get(guild.id, 'estado', 'cerrado') === 'abierto';
  client.user.setPresence({ activities: [{ name: abierto ? '🟢 Servidor ABIERTO' : '🔴 Servidor cerrado', type: ActivityType.Watching }], status: abierto ? 'online' : 'idle' });
  const ch = await canal(guild, 'estado');
  if (ch) ch.setName(abierto ? '🟢｜servidor-abierto' : '🔴｜servidor-cerrado').catch(() => {});
}

module.exports = { dm, dmEmbed, enlace, C, IC, EPH, LINEA, marca, emb, aviso, tarjeta, kv, R, enviar, setMarca, money, rand, tsr, tsd, canal, log, parseDur, fmtDur, jerarquiaOk, aplicarEstado };
