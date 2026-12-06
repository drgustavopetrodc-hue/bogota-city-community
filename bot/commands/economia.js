const { SlashCommandBuilder } = require('discord.js');
const { db, eco } = require('../db');
const { esAdmin } = require('../permisos');
const pj = require('../lib/pj');
const tr = require('../lib/trabajos');
const { C, EPH, money, rand, fmtDur, R, tarjeta, kv } = require('../utils');

const TRABAJOS = ['repartidor de domicilios', 'taxista', 'mesero', 'mecánico', 'constructor', 'vendedor ambulante', 'paramédico', 'bombero voluntario', 'cajero de supermercado'];
const cd = (last, ms) => Math.max(0, last + ms - Date.now());
const tipoOpt = (o) => o.setName('tipo').setDescription('Dónde').setRequired(true).addChoices({ name: 'Efectivo', value: 'cash' }, { name: 'Banco', value: 'bank' }, { name: 'Dinero sucio', value: 'dirty' });
const userOpt = (o) => o.setName('usuario').setDescription('Usuario').setRequired(true);
const montoOpt = (o) => o.setName('monto').setDescription('Cantidad').setMinValue(1).setRequired(true);

const persOpt = (o) => o.setName('personaje').setDescription('Personaje 1 o 2 (por defecto el activo)').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 });
const data = new SlashCommandBuilder().setName('economia').setDescription('💰 Sistema de economía')
  .addSubcommand((s) => s.setName('balance').setDescription('Ver tu dinero').addUserOption((o) => o.setName('usuario').setDescription('Otro usuario')).addIntegerOption(persOpt))
  .addSubcommand((s) => s.setName('trabajar').setDescription('Trabaja y cobra el sueldo de tu trabajo (según tu rol)'))
  .addSubcommand((s) => s.setName('diario').setDescription('Reclama tu pago diario'))
  .addSubcommand((s) => s.setName('depositar').setDescription('Guarda efectivo en el banco').addIntegerOption(montoOpt))
  .addSubcommand((s) => s.setName('retirar').setDescription('Retira dinero del banco').addIntegerOption(montoOpt))
  .addSubcommand((s) => s.setName('transferir').setDescription('Envía efectivo a otro usuario').addUserOption(userOpt).addIntegerOption(montoOpt))
  .addSubcommand((s) => s.setName('top').setDescription('Los más ricos del servidor'))
  .addSubcommand((s) => s.setName('dar').setDescription('(Admin) Dar dinero').addUserOption(userOpt).addIntegerOption(montoOpt).addStringOption(tipoOpt).addIntegerOption(persOpt))
  .addSubcommand((s) => s.setName('quitar').setDescription('(Admin) Quitar dinero').addUserOption(userOpt).addIntegerOption(montoOpt).addStringOption(tipoOpt).addIntegerOption(persOpt));

const err = (i, t) => R.warn(i, t);

async function execute(i) {
  const g = i.guild.id, uid = i.user.id, u = pj.key(g, uid), sub = i.options.getSubcommand();   // u = clave del personaje ACTIVO

  if (sub === 'balance') {
    const t = i.options.getUser('usuario') || i.user, propio = t.id === uid;
    const k = pj.clave(t.id, i.options.getInteger('personaje') ?? pj.activo(g, t.id)), w = eco.get(g, k);
    const e = tarjeta(C.gold, '💰', `Cartera de ${pj.nombre(g, k) || t.displayName || t.username}`, `### ${money(w.cash + w.bank)}\n-# Patrimonio total (efectivo + banco) · Personaje ${pj.slotDe(k)}`)
      .setThumbnail(t.displayAvatarURL({ size: 256 }))
      .addFields({ name: '💵 Efectivo', value: `\`${money(w.cash)}\``, inline: true }, { name: '🏦 Banco', value: `\`${money(w.bank)}\``, inline: true },
        ...(propio ? [{ name: '🕶️ Dinero sucio', value: `\`${money(w.dirty)}\``, inline: true }] : []));
    return i.reply({ embeds: [e], flags: propio ? EPH : undefined });
  }
  if (sub === 'trabajar') {
    const w = eco.get(g, u), espera = tr.esperaMin(g) * 60000, left = cd(w.last_work, espera);
    if (left) return err(i, `⏳ Estás cansado. Vuelve en **${fmtDur(left)}**.`);
    const { monto: pago, trabajo } = tr.pago(i.member, rand);
    eco.add(g, u, 'cash', pago); eco.setTime(g, u, 'last_work', Date.now());
    return i.reply({ embeds: [tarjeta(C.ok, '💼', 'Turno terminado', `Trabajaste como **${trabajo ? trabajo.nombre : TRABAJOS[rand(0, TRABAJOS.length - 1)]}**.\n\n${kv([['Sueldo', `**${money(pago)}**`], ['Próximo turno', '<t:' + Math.floor((Date.now() + espera) / 1000) + ':R>']])}`).setThumbnail(i.user.displayAvatarURL())] });
  }
  if (sub === 'diario') {
    const w = eco.get(g, u), left = cd(w.last_daily, 86400000);
    if (left) return err(i, `⏳ Ya reclamaste tu pago. Vuelve en **${fmtDur(left)}**.`);
    eco.add(g, u, 'cash', 2500); eco.setTime(g, u, 'last_daily', Date.now());
    return i.reply({ embeds: [tarjeta(C.ok, '🎁', 'Pago diario', `Recibiste **${money(2500)}** en efectivo.\n-# Vuelve <t:${Math.floor((Date.now() + 86400000) / 1000)}:R> por el siguiente.`).setThumbnail(i.user.displayAvatarURL())] });
  }
  if (sub === 'depositar' || sub === 'retirar') {
    const m = i.options.getInteger('monto'), w = eco.get(g, u), dep = sub === 'depositar';
    if ((dep ? w.cash : w.bank) < m) return err(i, `No tienes suficiente ${dep ? 'efectivo' : 'dinero en el banco'}.`);
    eco.add(g, u, dep ? 'cash' : 'bank', -m); eco.add(g, u, dep ? 'bank' : 'cash', m);
    const w2 = eco.get(g, u);
    return i.reply({ embeds: [tarjeta(C.ok, dep ? '🏦' : '💵', dep ? 'Depósito realizado' : 'Retiro realizado', `${dep ? 'Depositaste' : 'Retiraste'} **${money(m)}**.\n\n${kv([['💵 Efectivo', money(w2.cash)], ['🏦 Banco', money(w2.bank)]])}`)], flags: EPH });
  }
  if (sub === 'transferir') {
    const t = i.options.getUser('usuario'), m = i.options.getInteger('monto');
    if (t.bot || t.id === uid) return err(i, 'No puedes transferirte a ti mismo ni a un bot.');
    if (eco.get(g, u).cash < m) return err(i, 'No tienes suficiente efectivo.');
    const dest = pj.key(g, t.id);   // llega al personaje que el otro tenga activo
    eco.add(g, u, 'cash', -m); eco.add(g, dest, 'cash', m);
    return i.reply({ embeds: [tarjeta(C.ok, '📤', 'Transferencia enviada', `${i.user} ➜ ${t}\n### ${money(m)}`)], allowedMentions: { users: [t.id] } });
  }
  if (sub === 'top') {
    const rows = db.prepare('SELECT user, cash+bank AS total FROM eco WHERE guild=? ORDER BY total DESC LIMIT 10').all(g);
    const medallas = ['🥇', '🥈', '🥉'];
    const e = tarjeta(C.gold, '🏆', 'Los más ricos del servidor', rows.map((r, n) => `${medallas[n] || `\`${String(n + 1).padStart(2, ' ')}.\``} <@${pj.base(r.user)}> ${pj.slotDe(r.user) === 2 ? '`PJ2` ' : ''}${pj.nombre(g, r.user) ? `*${pj.nombre(g, r.user)}* ` : ''}— **${money(r.total)}**`).join('\n') || 'Aún no hay datos.');
    if (rows[0]) e.setThumbnail(i.guild.iconURL({ size: 128 }));
    return i.reply({ embeds: [e], allowedMentions: { parse: [] } });
  }
  // dar / quitar (admin)
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const t = i.options.getUser('usuario'), m = i.options.getInteger('monto'), tipo = i.options.getString('tipo');
  const kt = pj.clave(t.id, i.options.getInteger('personaje') ?? pj.activo(g, t.id));
  eco.add(g, kt, tipo, sub === 'dar' ? m : -m);
  return i.reply({ embeds: [tarjeta(C.ok, sub === 'dar' ? '➕' : '➖', sub === 'dar' ? 'Dinero entregado' : 'Dinero retirado', kv([['Usuario', `${t} · Personaje ${pj.slotDe(kt)}`], ['Monto', `**${money(m)}**`], ['Cuenta', tipo === 'cash' ? 'Efectivo' : tipo === 'bank' ? 'Banco' : 'Dinero sucio']]))], flags: EPH, allowedMentions: { parse: [] } });
}
module.exports = { data, execute };
