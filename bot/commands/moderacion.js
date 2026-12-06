const { SlashCommandBuilder, PermissionFlagsBits: P } = require('discord.js');
const { cfg } = require('../db');
const { esStaff } = require('../permisos');
const { C, EPH, emb, log, parseDur, fmtDur, jerarquiaOk, dm, dmEmbed, R, tarjeta, kv } = require('../utils');

const u = (o) => o.setName('usuario').setDescription('Usuario').setRequired(true);
const r = (o) => o.setName('razon').setDescription('Razón').setMaxLength(300);
const data = new SlashCommandBuilder().setName('moderacion').setDescription('🛡️ Herramientas de moderación')
  .addSubcommand((s) => s.setName('ban').setDescription('Banear').addUserOption(u).addStringOption(r))
  .addSubcommand((s) => s.setName('unban').setDescription('Desbanear').addStringOption((o) => o.setName('id').setDescription('ID del usuario').setRequired(true)).addStringOption(r))
  .addSubcommand((s) => s.setName('kick').setDescription('Expulsar').addUserOption(u).addStringOption(r))
  .addSubcommand((s) => s.setName('timeout').setDescription('Silenciar').addUserOption(u).addStringOption((o) => o.setName('duracion').setDescription('Ej: 10m, 2h, 1d').setRequired(true)).addStringOption(r))
  .addSubcommand((s) => s.setName('untimeout').setDescription('Quitar silencio').addUserOption(u))
  .addSubcommand((s) => s.setName('clear').setDescription('Borrar mensajes').addIntegerOption((o) => o.setName('cantidad').setDescription('1-100').setMinValue(1).setMaxValue(100).setRequired(true)).addUserOption((o) => o.setName('usuario').setDescription('Solo de este usuario')))
  .addSubcommand((s) => s.setName('lock').setDescription('Bloquear este canal'))
  .addSubcommand((s) => s.setName('unlock').setDescription('Desbloquear este canal'))
  .addSubcommand((s) => s.setName('slowmode').setDescription('Modo lento').addIntegerOption((o) => o.setName('segundos').setDescription('0 = quitar').setMinValue(0).setMaxValue(21600).setRequired(true)));

async function execute(i) {
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const g = i.guild, sub = i.options.getSubcommand(), razon = i.options.getString('razon') || 'Sin razón';
  const ok = (t, tit) => i.reply({ embeds: [emb(C.ok, tit || null, t)] });
  const accion = (t) => log(g, 'sanciones', tarjeta(C.warn, '🛡️', 'Acción de moderación', `${t}\n\n> 🛡️ **Staff:** ${i.user}`));

  if (sub === 'lock' || sub === 'unlock') {
    await i.channel.permissionOverwrites.edit(g.roles.everyone, { SendMessages: sub === 'lock' ? false : null });
    accion(`${sub === 'lock' ? '🔒 Bloqueó' : '🔓 Desbloqueó'} ${i.channel}`);
    return ok(sub === 'lock' ? '🔒 Canal bloqueado.' : '🔓 Canal desbloqueado.');
  }
  if (sub === 'slowmode') { const s = i.options.getInteger('segundos'); await i.channel.setRateLimitPerUser(s); return ok(`🐌 Modo lento: **${s}s**.`); }
  if (sub === 'clear') {
    const n = i.options.getInteger('cantidad'), t = i.options.getUser('usuario');
    await i.deferReply({ flags: EPH });
    let msgs = await i.channel.messages.fetch({ limit: 100 });
    msgs = [...msgs.values()].filter((m) => !t || m.author.id === t.id).slice(0, n);
    const b = await i.channel.bulkDelete(msgs, true);
    accion(`🧹 Borró ${b.size} mensajes en ${i.channel}`);
    return R.ok(i, `🧹 Borrados **${b.size}** mensajes.\n-# Los de más de 14 días no se pueden borrar.`);
  }
  if (sub === 'unban') {
    await g.members.unban(i.options.getString('id'), razon).catch(() => null).then((x) => x ? (accion(`✅ Desbaneó a \`${i.options.getString('id')}\`: ${razon}`), ok('✅ Usuario desbaneado.')) : R.err(i, '❌ No pude desbanear (ID incorrecta o no está baneado).'));
    return;
  }
  const t = i.options.getUser('usuario'), m = await g.members.fetch(t.id).catch(() => null);
  if (m && !jerarquiaOk(i, m)) return R.deny(i, '⛔ No puedes actuar sobre ese usuario (jerarquía).');

  if (sub === 'ban') {
    if (m && !m.bannable) return R.err(i, '❌ No puedo banear a ese usuario.');
    await dm(t, dmEmbed(g, C.err, '🔨  Fuiste baneado', kv([['Razón', razon], ['Staff', i.member.displayName]])));
    await g.members.ban(t.id, { reason: `${i.user.tag}: ${razon}` });
    accion(`🔨 Baneó a ${t} (${t.id})\n> **Razón:** ${razon}`); return i.reply({ embeds: [tarjeta(C.err, '🔨', 'Usuario baneado', kv([['Usuario', `${t}`], ['Razón', razon], ['Staff', `${i.user}`]])).setThumbnail(t.displayAvatarURL({ size: 256 }))] });
  }
  if (!m) return R.err(i, '❌ Ese usuario no está en el servidor.');
  if (sub === 'kick') {
    if (!m.kickable) return R.err(i, '❌ No puedo expulsar a ese usuario.');
    await dm(t, dmEmbed(g, C.warn, '👢  Fuiste expulsado', kv([['Razón', razon], ['Staff', i.member.displayName]])));
    await m.kick(`${i.user.tag}: ${razon}`); accion(`👢 Expulsó a ${t}\n> **Razón:** ${razon}`); return i.reply({ embeds: [tarjeta(C.warn, '👢', 'Usuario expulsado', kv([['Usuario', `${t}`], ['Razón', razon], ['Staff', `${i.user}`]])).setThumbnail(t.displayAvatarURL({ size: 256 }))] });
  }
  if (!m.moderatable) return R.err(i, '❌ No puedo silenciar a ese usuario.');
  if (sub === 'untimeout') { await m.timeout(null); dm(t, dmEmbed(g, C.ok, '🔊 Te quitaron el silencio', `Ya puedes escribir de nuevo en **${g.name}**.`)); accion(`🔊 Quitó el silencio a ${t}`); return ok(`🔊 ${t.username} ya puede hablar.`); }
  const dur = parseDur(i.options.getString('duracion'));
  if (!dur || dur > 28 * 86400000) return R.err(i, '❌ Duración inválida (ej: `10m`, `2h`, `1d`, máx 28d).');
  await m.timeout(dur, `${i.user.tag}: ${razon}`); dm(t, dmEmbed(g, C.warn, '🔇  Fuiste silenciado', kv([['Duración', fmtDur(dur)], ['Razón', razon], ['Staff', i.member.displayName]]))); accion(`🔇 Silenció a ${t} por ${fmtDur(dur)}\n> **Razón:** ${razon}`);
  return i.reply({ embeds: [tarjeta(C.warn, '🔇', 'Usuario silenciado', kv([['Usuario', `${t}`], ['Duración', fmtDur(dur)], ['Razón', razon], ['Staff', `${i.user}`]])).setThumbnail(t.displayAvatarURL({ size: 256 }))] });
}
module.exports = { data, execute };
