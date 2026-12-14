const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const { db } = require('../db');
const { esAdmin, esPolicia } = require('../permisos');
const { C, EPH, emb, dm, dmEmbed, R } = require('../utils');
const ced = require('../lib/cedula');
const log = require('../lib/log');
const pj = require('../lib/pj');

const PERS = (o) => o.setName('personaje').setDescription('Personaje 1 o 2 (por defecto el que tienes activo)').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 });

const data = new SlashCommandBuilder().setName('cedula').setDescription('🪪 Cédula de ciudadanía de Colombia · Bogotá (RP)')
  .addSubcommand((s) => s.setName('ver').setDescription('Ver una cédula').addUserOption((o) => o.setName('usuario').setDescription('De quién (por defecto la tuya)')).addIntegerOption(PERS))
  .addSubcommand((s) => s.setName('foto').setDescription('Actualiza la foto de tu cédula con tu avatar actual de Roblox').addIntegerOption(PERS))
  .addSubcommand((s) => s.setName('buscar').setDescription('(Policía) Buscar una cédula por NUIP').addStringOption((o) => o.setName('nuip').setDescription('Ej: 1.012.345.678').setRequired(true)))
  .addSubcommand((s) => s.setName('eliminar').setDescription('(Admin) Eliminar la cédula de un usuario').addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)).addIntegerOption(PERS));

// Migración (una sola vez; después no toca nada): las cédulas con RUN chileno pasan a NUIP colombiano y la ciudad de expedición a Bogotá D.C.
try {
  for (const r of db.prepare('SELECT guild,user,nuip FROM cedulas').all().filter((x) => !ced.esNuip(x.nuip))) {
    let n; do { n = ced.nuip(); } while (db.prepare('SELECT 1 FROM cedulas WHERE guild=? AND nuip=?').get(r.guild, n));
    db.prepare('UPDATE cedulas SET nuip=? WHERE guild=? AND user=?').run(n, r.guild, r.user);
  }
  db.prepare("UPDATE cedulas SET ciudad_exp='Bogotá D.C.' WHERE ciudad_exp IS NULL OR ciudad_exp LIKE 'Santiago%' OR ciudad_exp LIKE 'Bogot%'").run();
  db.prepare("UPDATE config SET value='Bogotá D.C.' WHERE key='cedula_ciudad' AND value LIKE 'Santiago%'").run();
} catch (e) { log.error('cedula.migrar', e); }

// Arma el mensaje (imagen + embed). Si el motor de imágenes falla, igual entrega el embed con todos los datos.
async function armar(c, refrescar = false) {
  let id = c.roblox_id;
  if (!id) { const r = await ced.buscarRoblox(c.roblox_user); if (r.id) { id = r.id; db.prepare('UPDATE cedulas SET roblox_id=? WHERE guild=? AND user=?').run(id, c.guild, c.user); } }
  const e = emb(0xfcd116, `🇨🇴  República de Colombia · Cédula de Ciudadanía${pj.slotDe(c.user) === 2 ? ' · Personaje 2' : ''}`, null)
    .addFields({ name: 'Nombre', value: `${c.nombres} ${c.apellidos}`, inline: true }, { name: 'NUIP', value: `\`${c.nuip}\``, inline: true },
      { name: 'Nacimiento', value: `${ced.fechaTxt(new Date(`${c.nacimiento}T00:00:00Z`))} · ${c.lugar_nac}`, inline: false },
      { name: 'Sexo / G.S.', value: `${c.sexo} / ${c.rh}`, inline: true }, { name: 'Estatura', value: c.estatura, inline: true },
      { name: 'Roblox', value: id ? `[${c.roblox_user}](https://www.roblox.com/users/${id}/profile)` : c.roblox_user, inline: true })
    .setFooter({ text: 'Bogota Community RP · Documento de roleplay' });
  const files = [];
  try {
    if (ced.disponible()) {
      const png = await ced.render(c, await ced.avatarBuffer(id, refrescar));
      files.push(new AttachmentBuilder(png, { name: 'cedula.png' })); e.setImage('attachment://cedula.png');
    }
  } catch (err) { log.error('cedula.render', err); }
  return { embeds: [e], files };
}

async function execute(i) {
  const g = i.guild.id, sub = i.options.getSubcommand();
  if (sub === 'ver') {
    const t = i.options.getUser('usuario') || i.user, slot = i.options.getInteger('personaje') ?? pj.activo(g, t.id), c = pj.cedula(g, pj.clave(t.id, slot));
    if (!c) return R.info(i, t.id === i.user.id ? `🪪 Aún no tienes la cédula del personaje ${slot}. Regístrala desde Registraduría en la página web.` : `🪪 **${t.username}** no tiene cédula del personaje ${slot}.`);
    await i.deferReply(); return i.editReply(await armar(c));
  }
  if (sub === 'foto') {
    const c = pj.cedula(g, pj.clave(i.user.id, i.options.getInteger('personaje') ?? pj.activo(g, i.user.id)));
    if (!c) return R.info(i, '🪪 Ese personaje aún no tiene cédula.');
    await i.deferReply({ flags: EPH }); return i.editReply({ content: '✅ **Foto actualizada** con tu avatar actual de Roblox.', ...(await armar(c, true)) });
  }
  if (sub === 'buscar') {
    if (!esPolicia(i.member)) return R.deny(i, '⛔ Solo policía / staff.');
    const c = db.prepare("SELECT * FROM cedulas WHERE guild=? AND replace(upper(nuip),'.','')=?").get(g, ced.limpiarNuip(i.options.getString('nuip')));
    if (!c) return R.err(i, '❌ No hay ninguna cédula con ese NUIP.');
    await i.deferReply({ flags: EPH }); return i.editReply({ content: `🔎 **Titular:** <@${pj.base(c.user)}> · Personaje ${pj.slotDe(c.user)}`, ...(await armar(c)), allowedMentions: { parse: [] } });
  }
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const t = i.options.getUser('usuario'), slot = i.options.getInteger('personaje') ?? pj.activo(g, t.id), r = db.prepare('DELETE FROM cedulas WHERE guild=? AND user=?').run(g, pj.clave(t.id, slot));
  if (r.changes && slot === 2) pj.fijar(g, t.id, 1);
  if (r.changes) dm(t, dmEmbed(i.guild, C.warn, '🪪  Tu cédula fue eliminada', `Un administrador eliminó tu cédula en **${i.guild.name}**.\n-# Puedes solicitar una nueva desde Registraduría en la página web.`));
  return r.changes ? R.ok(i, `🗑️ Cédula del personaje ${slot} de ${t} eliminada.`, { allowedMentions: { parse: [] } }) : R.info(i, 'Ese usuario no tiene cédula.');
}

module.exports = { data, execute };
