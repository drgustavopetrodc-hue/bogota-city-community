const { SlashCommandBuilder } = require('discord.js');
const { esAdmin } = require('../permisos');
const { C, EPH, emb, tarjeta, kv, log, dm, R } = require('../utils');
const pj = require('../lib/pj');

const data = new SlashCommandBuilder().setName('pj2').setDescription('🎭 (Admin) Códigos para desbloquear el Personaje 2')
  .addSubcommand((s) => s.setName('codigo').setDescription('Genera un código de un solo uso').addUserOption((o) => o.setName('usuario').setDescription('Reservarlo para una persona (opcional)')))
  .addSubcommand((s) => s.setName('lista').setDescription('Códigos activos que aún no se han usado'))
  .addSubcommand((s) => s.setName('revocar').setDescription('Cancela un código sin usar').addStringOption((o) => o.setName('codigo').setDescription('El código').setRequired(true)));

const tarjetaCodigo = (c, para) => tarjeta(C.gold, '🎭', 'Código para Personaje 2', `### \`${c.codigo}\`\n${kv([['Uso', 'Una sola vez'], ['Vence', `<t:${Math.floor(c.expira / 1000)}:R>`], ['Reservado para', para ? `${para}` : 'cualquiera']])}\n\n-# El usuario lo canjea al registrar su Personaje 2 en Registraduría, dentro de la página web.`);
const aviso = (guild, quien, c, para) => log(guild, 'logs', emb(C.info, '🎭  Código PJ2 generado', kv([['Admin', `${quien}`], ['Código', `\`${c.codigo.slice(0, 8)}••••\``], ['Reservado para', para ? `${para}` : 'cualquiera']])), { allowedMentions: { parse: [] } });

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, 'Solo los administradores pueden gestionar códigos de Personaje 2.');
  const g = i.guild.id, sub = i.options.getSubcommand();
  if (sub === 'codigo') {
    const para = i.options.getUser('usuario');
    if (para?.bot) return R.err(i, 'No puedes reservar un código para un bot.');
    const c = pj.generar(g, i.user.id, para?.id || null);
    aviso(i.guild, i.user, c, para);
    return i.reply({ embeds: [tarjetaCodigo(c, para)], flags: EPH, allowedMentions: { parse: [] } });
  }
  if (sub === 'lista') {
    const filas = pj.pendientes(g);
    return i.reply({ embeds: [tarjeta(C.info, '🎟️', `Códigos activos (${filas.length})`, filas.map((c) => `\`${c.codigo}\` · vence <t:${Math.floor(c.expira / 1000)}:R>${c.para ? ` · para <@${c.para}>` : ''}`).join('\n') || '✨ No hay códigos activos.')], flags: EPH, allowedMentions: { parse: [] } });
  }
  return pj.revocar(g, i.options.getString('codigo')) ? R.ok(i, 'Código revocado.') : R.err(i, 'No encontré ese código (o ya fue usado).');
}

// Prefijo `.pj2` (opcional: `.pj2 @usuario` para reservarlo). Solo administradores; el código llega por DM para que no lo vea el canal.
async function prefijo(msg) {
  if (!msg.member || !esAdmin(msg.member)) return;           // a los demás se les ignora en silencio
  const para = msg.mentions.users.filter((u) => !u.bot).first() || null;
  const c = pj.generar(msg.guild.id, msg.author.id, para?.id || null);
  aviso(msg.guild, msg.author, c, para);
  msg.delete().catch(() => {});
  const ok = await dm(msg.author, tarjetaCodigo(c, para));
  if (ok) return msg.channel.send({ embeds: [emb(C.ok, null, `📩 ${msg.author}, te envié el código por mensaje privado.`)], allowedMentions: { users: [msg.author.id] } }).then((m) => setTimeout(() => m.delete().catch(() => {}), 6000)).catch(() => {});
  // DMs cerrados: se muestra en el canal y se borra solo a los 30 s
  const m = await msg.channel.send({ content: `${msg.author}`, embeds: [tarjetaCodigo(c, para).setFooter({ text: 'Este mensaje se borra en 30 s' })], allowedMentions: { users: [msg.author.id] } }).catch(() => null);
  if (m) setTimeout(() => m.delete().catch(() => {}), 30000);
}

module.exports = { data, execute, prefijo };
