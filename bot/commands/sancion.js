const { SlashCommandBuilder } = require('discord.js');
const { db, insertId } = require('../db');
const { esStaff } = require('../permisos');
const { C, EPH, log, fmtDur, jerarquiaOk, dm, dmEmbed, R, tarjeta, kv } = require('../utils');

// Sanciones progresivas por infracciones de reglas de RP (FailRP, RDM, VDM...). Cada sanción activa sube el nivel.
const NIVELES = [10 * 60000, 60 * 60000, 6 * 3600000, 24 * 3600000, 7 * 86400000];
const u = (o) => o.setName('usuario').setDescription('Usuario').setRequired(true);

const data = new SlashCommandBuilder().setName('sancion').setDescription('🔨 Sanciones progresivas (silencio automático)')
  .addSubcommand((s) => s.setName('aplicar').setDescription('Aplicar sanción por infracción').addUserOption(u).addStringOption((o) => o.setName('regla').setDescription('Regla infringida (FailRP, RDM, VDM...)').setRequired(true).setMaxLength(200)))
  .addSubcommand((s) => s.setName('historial').setDescription('Ver sanciones').addUserOption(u))
  .addSubcommand((s) => s.setName('revocar').setDescription('Revocar una sanción').addIntegerOption((o) => o.setName('id').setDescription('ID').setRequired(true)));

async function execute(i) {
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const g = i.guild, sub = i.options.getSubcommand();
  if (sub === 'revocar') {
    const s = db.prepare('SELECT * FROM sanciones WHERE id=? AND guild=?').get(i.options.getInteger('id'), g.id);
    if (!s) return R.err(i, '❌ No existe.');
    db.prepare('UPDATE sanciones SET revocada=1 WHERE id=?').run(s.id);
    const m = await g.members.fetch(s.user).catch(() => null); if (m?.moderatable) m.timeout(null).catch(() => {});
    if (m) dm(m, dmEmbed(g, C.ok, '✅ Tu sanción fue revocada', `La sanción #${s.id} (${s.reason}) fue revocada por **${i.member.displayName}**.`));
    return R.ok(i, `✅ Sanción #${s.id} revocada.`);
  }
  const t = i.options.getUser('usuario');
  if (sub === 'historial') {
    const rows = db.prepare('SELECT * FROM sanciones WHERE guild=? AND user=? ORDER BY id DESC LIMIT 15').all(g.id, t.id);
    return i.reply({ embeds: [tarjeta(C.warn, '📋', `Sanciones de ${t.username}`, rows.map((s) => `${s.revocada ? '⚪' : '🔴'} **#${s.id}** · Nivel ${s.nivel} · ${fmtDur(s.duracion)}\n> ${s.revocada ? '~~' : ''}${s.reason}${s.revocada ? '~~ *(revocada)*' : ''}`).join('\n') || '✨ Sin sanciones.').setThumbnail(t.displayAvatarURL())], flags: EPH });
  }
  const m = await g.members.fetch(t.id).catch(() => null);
  if (!m) return R.err(i, '❌ No está en el servidor.');
  if (!jerarquiaOk(i, m)) return R.deny(i, '⛔ No puedes sancionar a ese usuario.');
  const previas = db.prepare('SELECT COUNT(*) c FROM sanciones WHERE guild=? AND user=? AND revocada=0').get(g.id, t.id).c;
  const nivel = Math.min(previas + 1, NIVELES.length), dur = NIVELES[nivel - 1], regla = i.options.getString('regla');
  const ok = m.moderatable ? await m.timeout(dur, `Sanción nivel ${nivel}: ${regla}`).then(() => true).catch(() => false) : false;
  const id = insertId(db.prepare('INSERT INTO sanciones(guild,user,mod,reason,nivel,duracion,date) VALUES(?,?,?,?,?,?,?)').run(g.id, t.id, i.user.id, regla, nivel, dur, Date.now()));
  const e = tarjeta(C.err, '🔨', `SANCIÓN #${id} · Nivel ${nivel}/${NIVELES.length}`, kv([['Usuario', `${t}`], ['Regla', regla], ['Silencio', `${fmtDur(dur)}${ok ? '' : ' (⚠️ no se pudo aplicar el timeout)'}`], ['Staff', `${i.user}`]]) + (previas + 1 > NIVELES.length ? '\n\n🚨 **Reincidente máximo:** considera un ban con `/moderacion ban`.' : '')).setThumbnail(t.displayAvatarURL({ size: 256 }));
  t.send({ embeds: [e] }).catch(() => {}); log(g, 'sanciones', e);
  return i.reply({ embeds: [e] });
}
module.exports = { data, execute };
