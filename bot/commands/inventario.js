const { SlashCommandBuilder } = require('discord.js');
const pj = require('../lib/pj');
const { esStaff } = require('../permisos');
const { C, EPH, emb, tarjeta, kv, log, R } = require('../utils');
const inv = require('../lib/inventario');

const itemOpt = (o) => o.setName('item').setDescription('Objeto').setAutocomplete(true).setRequired(true);
const userOpt = (d) => (o) => o.setName('usuario').setDescription(d).setRequired(true);
const persOpt = (d = 'Personaje 1 o 2 (por defecto el activo)') => (o) => o.setName('personaje').setDescription(d).addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 });
const cantOpt = (o) => o.setName('cantidad').setDescription('Cantidad (por defecto 1)').setMinValue(1).setMaxValue(inv.MAX_CANT);

const data = new SlashCommandBuilder().setName('inventario').setDescription('🎒 Tu inventario de objetos')
  .addSubcommand((s) => s.setName('ver').setDescription('Mira el inventario de tu Personaje 1 o 2').addIntegerOption(persOpt('Qué personaje (por defecto el activo)')).addUserOption((o) => o.setName('usuario').setDescription('(Staff) Ver el de otra persona')))
  .addSubcommand((s) => s.setName('dar').setDescription('Entrégale un objeto a otra persona').addUserOption(userOpt('A quién se lo das')).addStringOption(itemOpt).addIntegerOption(cantOpt))
  .addSubcommand((s) => s.setName('usar').setDescription('Usa un objeto de tu inventario').addStringOption(itemOpt))
  .addSubcommand((s) => s.setName('tirar').setDescription('Tira un objeto a la basura').addStringOption(itemOpt).addIntegerOption(cantOpt))
  .addSubcommand((s) => s.setName('entregar').setDescription('(Staff) Entrega objetos a alguien').addUserOption(userOpt('Quién lo recibe')).addStringOption(itemOpt).addIntegerOption(cantOpt).addIntegerOption(persOpt('Personaje que lo recibe (por defecto el activo)')))
  .addSubcommand((s) => s.setName('retirar').setDescription('(Staff) Retira objetos del inventario de alguien').addUserOption(userOpt('A quién se lo quitas')).addStringOption(itemOpt).addIntegerOption(cantOpt).addIntegerOption(persOpt('Personaje al que se lo quitas (por defecto el activo)')));

async function autocomplete(i) {
  const g = i.guild.id, sub = i.options.getSubcommand();
  if (sub === 'dar' || sub === 'usar' || sub === 'tirar') return inv.sugerir(i, inv.lista(g, pj.key(g, i.user.id)), (f) => `${f.emoji || '📦'} ${f.nombre} (×${f.cantidad})`);
  if (sub === 'retirar') { const u = i.options.get('usuario')?.value; return inv.sugerir(i, u ? inv.lista(g, pj.clave(u, i.options.get('personaje')?.value ?? pj.activo(g, u))) : [], (f) => `${f.emoji || '📦'} ${f.nombre} (×${f.cantidad})`); }
  return inv.sugerir(i, inv.catalogo(g), (f) => `${f.emoji || '📦'} ${f.nombre}`);
}

async function execute(i) {
  const g = i.guild.id, uid = i.user.id, u = pj.key(g, uid), sub = i.options.getSubcommand();   // u = clave del personaje ACTIVO
  const cant = i.options.getInteger('cantidad') || 1;

  if (sub === 'ver') {
    const t = i.options.getUser('usuario') || i.user;
    if (t.id !== uid && !esStaff(i.member)) return R.deny(i, 'Solo el staff puede ver el inventario de otras personas.');
    const k = pj.clave(t.id, i.options.getInteger('personaje') ?? pj.activo(g, t.id)), filas = inv.lista(g, k);
    const total = filas.reduce((a, f) => a + f.cantidad, 0);
    let desc = filas.length ? filas.map((f) => `${f.emoji || '📦'} **${f.nombre}** · ×${f.cantidad}${f.descripcion ? `\n-# ${f.descripcion}` : ''}`).join('\n') : '✨ El inventario está vacío.';
    if (desc.length > 3800) desc = `${desc.slice(0, 3800)}…`;
    const e = tarjeta(C.brand, '🎒', `Inventario de ${pj.nombre(g, k) || t.displayName || t.username} · PJ${pj.slotDe(k)}`, desc).setThumbnail(t.displayAvatarURL({ size: 256 }))
      .setFooter({ text: `${filas.length}/${inv.MAX_STACKS} espacios · ${total} objeto(s) en total` });
    return i.reply({ embeds: [e], flags: EPH });
  }

  const it = inv.buscar(g, i.options.getString('item'));
  if (!it) return R.err(i, 'No encontré ese objeto. Elígelo de la lista que aparece al escribir.');

  if (sub === 'usar') {
    if (!it.usable) return R.warn(i, `${inv.fmt(it)} no se puede usar.`);
    if (!inv.quitar(g, u, it.id, 1)) return R.err(i, `No tienes ${inv.fmt(it)} en tu inventario.`);
    const resta = inv.cuanto(g, u, it.id);
    return i.reply({ embeds: [emb(C.brand, null, `### ${it.emoji || '📦'}  ${i.member.displayName} usó **${it.nombre}**${it.uso ? `\n>>> ${it.uso}` : ''}`).setFooter({ text: resta ? `Le quedan ${resta}` : 'Era el último', iconURL: i.user.displayAvatarURL() })], allowedMentions: { parse: [] } });
  }

  if (sub === 'tirar') {
    if (!inv.quitar(g, u, it.id, cant)) return R.err(i, `No tienes **${cant}** de ${inv.fmt(it)}.`);
    return R.ok(i, `🗑️ Tiraste **${cant}× ${inv.fmt(it)}**.`);
  }

  if (sub === 'dar') {
    const t = i.options.getUser('usuario');
    if (t.bot || t.id === uid) return R.err(i, 'Elige a otra persona (no a ti ni a un bot).');
    if (inv.cuanto(g, u, it.id) < cant) return R.err(i, `No tienes **${cant}** de ${inv.fmt(it)}.`);
    const dest = pj.key(g, t.id);   // se lo das al personaje que el otro tenga activo
    const motivo = inv.puedeRecibir(g, dest, it.id, cant);
    if (motivo) return R.warn(i, `${t} no puede recibirlo: ${motivo}.`, { allowedMentions: { parse: [] } });
    inv.quitar(g, u, it.id, cant); inv.dar(g, dest, it.id, cant);
    return i.reply({ content: `${t}`, embeds: [tarjeta(C.ok, '🤝', 'Objeto entregado', `${i.user} ➜ ${t}\n### ${cant}× ${inv.fmt(it)}`)], allowedMentions: { users: [t.id] } });
  }

  // ---- solo staff ----
  if (!esStaff(i.member)) return R.deny(i, 'Solo el staff puede usar este comando.');
  const t = i.options.getUser('usuario');
  if (t.bot) return R.err(i, 'Los bots no tienen inventario.');
  const kt = pj.clave(t.id, i.options.getInteger('personaje') ?? pj.activo(g, t.id)), tag = `${t} (PJ${pj.slotDe(kt)})`;
  if (sub === 'entregar') {
    const motivo = inv.puedeRecibir(g, kt, it.id, cant);
    if (motivo) return R.warn(i, `${t} no puede recibirlo: ${motivo}.`, { allowedMentions: { parse: [] } });
    inv.dar(g, kt, it.id, cant);
    log(i.guild, 'logs', tarjeta(C.info, '🎁', 'Objeto entregado por staff', kv([['Staff', `${i.user}`], ['Para', tag], ['Objeto', `${cant}× ${inv.fmt(it)}`]])), { allowedMentions: { parse: [] } });
    return enviarOk(i, `Le entregaste **${cant}× ${inv.fmt(it)}** a ${tag}.`);
  }
  if (sub === 'retirar') {
    if (!inv.quitar(g, kt, it.id, cant)) return R.err(i, `${tag} no tiene **${cant}** de ${inv.fmt(it)}.`, { allowedMentions: { parse: [] } });
    log(i.guild, 'logs', tarjeta(C.warn, '🧺', 'Objeto retirado por staff', kv([['Staff', `${i.user}`], ['A', tag], ['Objeto', `${cant}× ${inv.fmt(it)}`]])), { allowedMentions: { parse: [] } });
    return enviarOk(i, `Le retiraste **${cant}× ${inv.fmt(it)}** a ${tag}.`);
  }
}
const enviarOk = (i, t) => R.ok(i, t, { allowedMentions: { parse: [] } });

module.exports = { data, execute, autocomplete };
