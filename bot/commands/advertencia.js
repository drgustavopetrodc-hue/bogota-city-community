const { SlashCommandBuilder } = require('discord.js');
const { db, insertId } = require('../db');
const { esStaff } = require('../permisos');
const { C, EPH, log, dm, dmEmbed, R, tarjeta, kv, tsd } = require('../utils');

const u = (o) => o.setName('usuario').setDescription('Usuario').setRequired(true);
const data = new SlashCommandBuilder().setName('advertencia').setDescription('⚠️ Advertencias (3 = silencio automático de 1h)')
  .addSubcommand((s) => s.setName('dar').setDescription('Advertir a un usuario').addUserOption(u).addStringOption((o) => o.setName('razon').setDescription('Razón').setRequired(true).setMaxLength(300)))
  .addSubcommand((s) => s.setName('lista').setDescription('Ver advertencias').addUserOption(u))
  .addSubcommand((s) => s.setName('quitar').setDescription('Quitar una advertencia').addIntegerOption((o) => o.setName('id').setDescription('ID').setRequired(true)))
  .addSubcommand((s) => s.setName('limpiar').setDescription('Borrar todas las advertencias').addUserOption(u));

async function execute(i) {
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const g = i.guild, sub = i.options.getSubcommand();
  if (sub === 'quitar') {
    const w = db.prepare('SELECT * FROM warns WHERE id=? AND guild=?').get(i.options.getInteger('id'), g.id);
    const r = db.prepare('DELETE FROM warns WHERE id=? AND guild=?').run(i.options.getInteger('id'), g.id);
    if (r.changes && w) i.client.users.fetch(w.user).then((u) => dm(u, dmEmbed(g, C.ok, '✅ Te quitaron una advertencia', `Se eliminó la advertencia #${w.id} (${w.reason}).`))).catch(() => {});
    return r.changes ? R.ok(i, 'Advertencia eliminada.') : R.err(i, 'No existe esa advertencia.');
  }
  const t = i.options.getUser('usuario');
  if (sub === 'lista') {
    const rows = db.prepare('SELECT * FROM warns WHERE guild=? AND user=? ORDER BY id DESC').all(g.id, t.id);
    return i.reply({ embeds: [tarjeta(C.warn, '⚠️', `Advertencias de ${t.username} (${rows.length})`, rows.map((w) => `**#${w.id}** · ${tsd(w.date)}\n> ${w.reason}\n> 🛡️ <@${w.mod}>`).join('\n\n') || '✨ Sin advertencias.').setThumbnail(t.displayAvatarURL())], flags: EPH, allowedMentions: { parse: [] } });
  }
  if (sub === 'limpiar') { db.prepare('DELETE FROM warns WHERE guild=? AND user=?').run(g.id, t.id); dm(t, dmEmbed(g, C.ok, '✅ Te limpiaron las advertencias', `Tus advertencias en **${g.name}** fueron borradas por **${i.member.displayName}**.`)); return R.ok(i, `✅ Advertencias de ${t} borradas.`); }

  const razon = i.options.getString('razon');
  const id = insertId(db.prepare('INSERT INTO warns(guild,user,mod,reason,date) VALUES(?,?,?,?,?)').run(g.id, t.id, i.user.id, razon, Date.now()));
  const n = db.prepare('SELECT COUNT(*) c FROM warns WHERE guild=? AND user=?').get(g.id, t.id).c;
  const e = tarjeta(C.warn, '⚠️', `ADVERTENCIA #${id}`, kv([['Usuario', `${t}`], ['Razón', razon], ['Staff', `${i.user}`], ['Total', `${n} ${n === 1 ? 'advertencia' : 'advertencias'} ${'🟨'.repeat(Math.min(n, 3))}`]])).setThumbnail(t.displayAvatarURL({ size: 256 }));
  t.send({ embeds: [e] }).catch(() => {}); log(g, 'sanciones', e);
  let extra = '';
  if (n >= 3 && n % 3 === 0) {
    const m = await g.members.fetch(t.id).catch(() => null);
    if (m?.moderatable) { await m.timeout(3600000, `Auto: ${n} advertencias`).catch(() => {}); extra = '\n\n🔇 **Silenciado 1 hora automáticamente** por acumular advertencias.'; }
  }
  return i.reply({ embeds: [e.setDescription(e.data.description + extra)] });
}
module.exports = { data, execute };
