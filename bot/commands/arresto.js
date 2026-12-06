const { SlashCommandBuilder } = require('discord.js');
const pj = require('../lib/pj');
const { db, cfg, insertId } = require('../db');
const { esPolicia } = require('../permisos');
const { C, EPH, log, tsr, dm, dmEmbed, R, tarjeta, kv, tsd } = require('../utils');

const data = new SlashCommandBuilder().setName('arresto').setDescription('🚔 Sistema de arrestos')
  .addSubcommand((s) => s.setName('arrestar').setDescription('Arrestar a un usuario')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
    .addIntegerOption((o) => o.setName('minutos').setDescription('Duración (1-1440)').setMinValue(1).setMaxValue(1440).setRequired(true))
    .addStringOption((o) => o.setName('razon').setDescription('Cargos / razón').setRequired(true).setMaxLength(300)))
  .addSubcommand((s) => s.setName('liberar').setDescription('Liberar a un usuario').addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
  .addSubcommand((s) => s.setName('historial').setDescription('Antecedentes de un usuario').addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
  .addSubcommand((s) => s.setName('activos').setDescription('Ver arrestados actualmente'));

async function execute(i) {
  if (!esPolicia(i.member)) return R.deny(i, '⛔ Solo policía / staff.');
  const g = i.guild, sub = i.options.getSubcommand(), rolId = cfg.get(g.id, 'rol_arrestado');

  if (sub === 'activos') {
    const rows = db.prepare('SELECT * FROM arrests WHERE guild=? AND active=1 ORDER BY until').all(g.id);
    return i.reply({ embeds: [tarjeta(C.info, '🚔', `Arrestados actualmente (${rows.length})`, rows.map((a) => `**#${a.id}** <@${a.user}>${(a.pj || 1) === 2 ? ' · `PJ2`' : ''}\n> ${a.reason}\n> 🔓 Libre ${tsr(a.until)}`).join('\n\n') || '✨ Nadie está arrestado.')], flags: EPH, allowedMentions: { parse: [] } });
  }
  const t = i.options.getUser('usuario');
  if (sub === 'historial') {
    const rows = db.prepare('SELECT * FROM arrests WHERE guild=? AND user=? ORDER BY id DESC LIMIT 10').all(g.id, t.id);
    return i.reply({ embeds: [tarjeta(C.info, '📁', `Antecedentes de ${t.username}`, rows.map((a) => `**#${a.id}** · ${tsd(a.date)}${(a.pj || 1) === 2 ? ' · `PJ2`' : ''}\n> ${a.reason}\n> 👮 <@${a.mod}>`).join('\n\n') || '✨ Sin antecedentes.').setThumbnail(t.displayAvatarURL())], flags: EPH, allowedMentions: { parse: [] } });
  }
  const m = await g.members.fetch(t.id).catch(() => null);
  if (!m) return R.err(i, '❌ Ese usuario no está en el servidor.');

  if (sub === 'arrestar') {
    if (t.bot || t.id === i.user.id) return R.err(i, '❌ Objetivo no válido.');
    if (!rolId) return R.warn(i, '⚠️ Configura el rol con `/config rol tipo:Arrestado`.');
    if (db.prepare('SELECT 1 FROM arrests WHERE guild=? AND user=? AND active=1').get(g.id, t.id)) return R.warn(i, '⚠️ Ya está arrestado.');
    const min = i.options.getInteger('minutos'), razon = i.options.getString('razon'), hasta = Date.now() + min * 60000;
    await m.roles.add(rolId).catch(() => R.warn(i, '⚠️ No pude dar el rol (revisa la jerarquía).'));
    const id = insertId(db.prepare('INSERT INTO arrests(guild,user,mod,reason,until,date,pj) VALUES(?,?,?,?,?,?,?)').run(g.id, t.id, i.user.id, razon, hasta, Date.now(), pj.activo(g.id, t.id)));
    const e = tarjeta(C.err, '🚔', `ARRESTO #${id}`, kv([['Arrestado', `${t}${pj.activo(g.id, t.id) === 2 ? ' · Personaje 2' : ''}`], ['Oficial', `${i.user}`], ['Cargos', razon], ['Libre', tsr(hasta)]])).setThumbnail(t.displayAvatarURL({ size: 256 }));
    t.send({ embeds: [e] }).catch(() => {});
    log(g, 'logs', e);
    return i.reply({ embeds: [e] });
  }
  // liberar
  const a = db.prepare('SELECT * FROM arrests WHERE guild=? AND user=? AND active=1').get(g.id, t.id);
  if (!a) return R.warn(i, '⚠️ Ese usuario no está arrestado.');
  db.prepare('UPDATE arrests SET active=0 WHERE id=?').run(a.id);
  if (rolId) m.roles.remove(rolId).catch(() => {});
  dm(t, dmEmbed(g, C.ok, '🔓 Fuiste liberado', `**${i.member.displayName}** te liberó (arresto #${a.id}).`));
  log(g, 'logs', tarjeta(C.ok, '🔓', 'Liberado', `${t} fue liberado por ${i.user} (arresto #${a.id}).`));
  return i.reply({ embeds: [tarjeta(C.ok, '🔓', 'Liberado', `${t} fue liberado por ${i.user}.`)], allowedMentions: { parse: [] } });
}
module.exports = { data, execute };
