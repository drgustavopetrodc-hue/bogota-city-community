const { SlashCommandBuilder } = require('discord.js');
const pj = require('../lib/pj');
const { db, eco, insertId, syncPortalFine } = require('../db');
const { esPolicia } = require('../permisos');
const { C, EPH, money, log, dm, dmEmbed, R, tarjeta, kv } = require('../utils');

const data = new SlashCommandBuilder().setName('multa').setDescription('🧾 Sistema de multas')
  .addSubcommand((s) => s.setName('poner').setDescription('Poner una multa (policía)')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true))
    .addIntegerOption((o) => o.setName('monto').setDescription('Valor').setMinValue(1).setRequired(true))
    .addStringOption((o) => o.setName('razon').setDescription('Infracción').setRequired(true).setMaxLength(300)))
  .addSubcommand((s) => s.setName('pagar').setDescription('Pagar una de tus multas').addIntegerOption((o) => o.setName('id').setDescription('Número de multa').setRequired(true)))
  .addSubcommand((s) => s.setName('lista').setDescription('Ver multas').addUserOption((o) => o.setName('usuario').setDescription('Usuario (por defecto tú)')).addIntegerOption((o) => o.setName('personaje').setDescription('Personaje 1 o 2 (por defecto el activo)').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 })))
  .addSubcommand((s) => s.setName('anular').setDescription('Anular una multa (policía)').addIntegerOption((o) => o.setName('id').setDescription('Número de multa').setRequired(true)));

async function execute(i) {
  const g = i.guild.id, sub = i.options.getSubcommand();
  if (sub === 'poner') {
    if (!esPolicia(i.member)) return R.deny(i, '⛔ Solo policía / staff.');
    const t = i.options.getUser('usuario'), m = i.options.getInteger('monto'), r = i.options.getString('razon');
    if (t.bot) return R.err(i, '❌ No puedes multar a un bot.');
    const slot = pj.activo(g, t.id);   // la multa cae sobre el personaje que el infractor tenga activo
    const date = Date.now();
    const id = insertId(db.prepare('INSERT INTO fines(guild,user,mod,amount,reason,date,pj) VALUES(?,?,?,?,?,?,?)').run(g, t.id, i.user.id, m, r, date, slot));
    syncPortalFine(g, { id, user: t.id, mod: i.user.id, amount: m, reason: r, date, paid: 0, pj: slot });
    const e = tarjeta(C.warn, '🧾', `MULTA #${id}`, `${kv([['Infractor', `${t}${slot === 2 ? ' · Personaje 2' : ''}`], ['Valor', `**${money(m)}**`], ['Infracción', r], ['Oficial', `${i.user}`]])}\n\n-# Paga con \`/multa pagar id:${id}\``).setThumbnail(t.displayAvatarURL({ size: 256 }));
    t.send({ embeds: [e] }).catch(() => {}); log(i.guild, 'logs', e);
    return i.reply({ embeds: [e] });
  }
  if (sub === 'lista') {
    const t = i.options.getUser('usuario') || i.user;
    const slot = i.options.getInteger('personaje') ?? pj.activo(g, t.id);
    const rows = db.prepare('SELECT * FROM fines WHERE guild=? AND user=? AND COALESCE(pj,1)=? ORDER BY id DESC LIMIT 15').all(g, t.id, slot);
    const pend = rows.filter((f) => !f.paid).reduce((a, f) => a + f.amount, 0);
    return i.reply({ embeds: [tarjeta(C.info, '🧾', `Multas de ${pj.nombre(g, pj.clave(t.id, slot)) || t.username} · PJ${slot}`, (rows.map((f) => `${f.paid ? '✅' : '🔴'} **#${f.id}** · ${money(f.amount)} · ${f.reason}`).join('\n') || '✨ Sin multas.') + (pend ? `\n\n**Pendiente por pagar:** ${money(pend)}` : '')).setThumbnail(t.displayAvatarURL())], flags: EPH });
  }
  const f = db.prepare('SELECT * FROM fines WHERE id=? AND guild=?').get(i.options.getInteger('id'), g);
  if (!f) return R.err(i, '❌ Esa multa no existe.');
  if (sub === 'anular') {
    if (!esPolicia(i.member)) return R.deny(i, '⛔ Solo policía / staff.');
    syncPortalFine(g, f, 'ANULADO');
    db.prepare('DELETE FROM fines WHERE id=?').run(f.id);
    i.client.users.fetch(f.user).then((u) => dm(u, dmEmbed(i.guild, C.ok, '🗑️ Tu multa fue anulada', `La multa #${f.id} (${money(f.amount)}) fue anulada por **${i.member.displayName}**.`))).catch(() => {});
    return i.reply({ embeds: [tarjeta(C.ok, '🗑️', 'Multa anulada', `La multa **#${f.id}** (${money(f.amount)}) fue anulada por ${i.user}.`)] });
  }
  // pagar
  if (f.user !== i.user.id) return R.deny(i, '⛔ Esa multa no es tuya.');
  if (f.paid) return R.ok(i, '✅ Ya está pagada.');
  if ((f.pj || 1) !== pj.activo(g, i.user.id)) return R.warn(i, `Esa multa es de tu **Personaje ${f.pj || 1}**. Cambia con \`/personaje cambiar\` para pagarla con su dinero.`);
  const k = pj.key(g, i.user.id), w = eco.get(g, k);
  if (w.cash + w.bank < f.amount) return R.err(i, `💸 No te alcanza. Necesitas ${money(f.amount)} (tienes ${money(w.cash + w.bank)} entre efectivo y banco).`);
  const deEfectivo = Math.min(w.cash, f.amount);
  eco.add(g, k, 'cash', -deEfectivo); eco.add(g, k, 'bank', -(f.amount - deEfectivo));
  db.prepare('UPDATE fines SET paid=1 WHERE id=?').run(f.id);
  syncPortalFine(g, { ...f, paid: 1 }, 'PAGADO');
  return i.reply({ embeds: [tarjeta(C.ok, '✅', 'Multa pagada', `Pagaste la multa **#${f.id}** por **${money(f.amount)}**.\n-# Gracias por ponerte al día.`)] });
}
module.exports = { data, execute };
