const { SlashCommandBuilder, ActionRowBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, AttachmentBuilder } = require('discord.js');
const { db, cfg, syncPortalCitizen } = require('../db');
const { esAdmin, esPolicia } = require('../permisos');
const { C, EPH, emb, canal, rand, dm, dmEmbed, R, aviso } = require('../utils');
const ced = require('../lib/cedula');
const log = require('../lib/log');
const pj = require('../lib/pj');

const borradores = new Map(); // user -> datos del formulario mientras elige sexo y RH
const RH = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
const NOMBRE = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ' .-]{2,30}$/;

const PERS = (o) => o.setName('personaje').setDescription('Personaje 1 o 2 (por defecto el que tienes activo)').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 });

const data = new SlashCommandBuilder().setName('cedula').setDescription('🪪 Cédula de ciudadanía de Colombia · Bogotá (RP)')
  .addSubcommand((s) => s.setName('crear').setDescription('Crea la cédula de tu personaje (el Personaje 2 requiere un código de los admins)')
    .addIntegerOption((o) => o.setName('personaje').setDescription('Personaje 1 (por defecto) o Personaje 2').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2 (requiere código)', value: 2 }))
    .addStringOption((o) => o.setName('codigo').setDescription('Código de un solo uso para el Personaje 2 (te lo da un administrador)').setMaxLength(20)))
  .addSubcommand((s) => s.setName('ver').setDescription('Ver una cédula').addUserOption((o) => o.setName('usuario').setDescription('De quién (por defecto la tuya)')).addIntegerOption(PERS))
  .addSubcommand((s) => s.setName('foto').setDescription('Actualiza la foto de tu cédula con tu avatar actual de Roblox').addIntegerOption(PERS))
  .addSubcommand((s) => s.setName('buscar').setDescription('(Policía) Buscar una cédula por NUIP').addStringOption((o) => o.setName('nuip').setDescription('Ej: 1.012.345.678').setRequired(true)))
  .addSubcommand((s) => s.setName('eliminar').setDescription('(Admin) Eliminar la cédula de un usuario').addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)).addIntegerOption(PERS));

const campo = (id, label, ph, max = 40) => new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(max).setPlaceholder(ph));
const pad = (n) => String(n).padStart(2, '0');
function parseFecha(s) {
  const m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(s.trim()); if (!m) return null;
  const [d, mo, a] = [+m[1], +m[2], +m[3]], f = new Date(Date.UTC(a, mo - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== mo - 1 || f.getUTCDate() !== d) return null;
  if (a < 1930 || a > new Date().getUTCFullYear() - 12) return null;
  return `${a}-${pad(mo)}-${pad(d)}`;
}
const nuipNuevo = (g) => { for (;;) { const n = ced.nuip(); if (!db.prepare('SELECT 1 FROM cedulas WHERE guild=? AND nuip=?').get(g, n)) return n; } };   // NUIP colombiano

// Migración (una sola vez; después no toca nada): las cédulas con RUN chileno pasan a NUIP colombiano y la ciudad de expedición a Bogotá D.C.
try {
  for (const r of db.prepare('SELECT guild,user,nuip FROM cedulas').all().filter((x) => !ced.esNuip(x.nuip))) {
    let n; do { n = ced.nuip(); } while (db.prepare('SELECT 1 FROM cedulas WHERE guild=? AND nuip=?').get(r.guild, n));
    db.prepare('UPDATE cedulas SET nuip=? WHERE guild=? AND user=?').run(n, r.guild, r.user);
  }
  db.prepare("UPDATE cedulas SET ciudad_exp='Bogotá D.C.' WHERE ciudad_exp IS NULL OR ciudad_exp LIKE 'Santiago%' OR ciudad_exp LIKE 'Bogot%'").run();
  db.prepare("UPDATE config SET value='Bogotá D.C.' WHERE key='cedula_ciudad' AND value LIKE 'Santiago%'").run();
} catch (e) { log.error('cedula.migrar', e); }
const filas = (b) => [
  new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('ced:sexo').setPlaceholder('Sexo').addOptions(
    { label: 'Masculino', value: 'M', default: b.sexo === 'M' }, { label: 'Femenino', value: 'F', default: b.sexo === 'F' })),
  new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('ced:rh').setPlaceholder('Grupo sanguíneo (G.S.)').addOptions(RH.map((v) => ({ label: v, value: v, default: b.rh === v })))),
];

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
  if (sub === 'crear') {
    const slot = i.options.getInteger('personaje') || 1, codigo = i.options.getString('codigo');
    if (pj.cedula(g, pj.clave(i.user.id, slot))) return R.info(i, `🪪 Ya tienes la cédula del personaje ${slot}. Usa \`/cedula ver\` (o \`/cedula foto\` para actualizar la foto).`);
    if (slot === 2) {
      if (!pj.cedula(g, i.user.id)) return R.warn(i, 'Primero crea la cédula de tu **Personaje 1** con `/cedula crear`.');
      if (!codigo) return R.warn(i, 'Para crear el **Personaje 2** necesitas un **código** que genera un administrador.\n-# Úsalo así: `/cedula crear personaje:Personaje 2 codigo:PJ2-XXXX-XXXX`');
      const motivo = pj.validar(g, i.user.id, codigo); if (motivo) return R.err(i, motivo);
    }
    return i.showModal(new ModalBuilder().setCustomId(`cedmodal:${slot}${slot === 2 ? `:${pj.normalizar(codigo)}` : ''}`).setTitle(slot === 2 ? 'Cédula · Personaje 2' : 'Cédula de Identidad').addComponents(
      campo('nombres', 'Nombres de tu personaje', 'Juan Camilo', 30), campo('apellidos', 'Apellidos', 'Rodríguez Gómez', 30),
      campo('nacimiento', 'Fecha de nacimiento (DD/MM/AAAA)', '15/04/2004', 10), campo('lugar', 'Lugar de nacimiento', 'Bogotá D.C.', 40),
      campo('roblox', 'Tu usuario de Roblox (para la foto)', 'NombreDeUsuario', 20)));
  }
  if (sub === 'ver') {
    const t = i.options.getUser('usuario') || i.user, slot = i.options.getInteger('personaje') ?? pj.activo(g, t.id), c = pj.cedula(g, pj.clave(t.id, slot));
    if (!c) return R.info(i, t.id === i.user.id ? `🪪 Aún no tienes la cédula del personaje ${slot}. Crea una con \`/cedula crear\`.` : `🪪 **${t.username}** no tiene cédula del personaje ${slot}.`);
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
  if (r.changes && slot === 2) pj.fijar(g, t.id, 1);   // sin cédula del PJ2, vuelve al PJ1
  if (r.changes) dm(t, dmEmbed(i.guild, C.warn, '🪪  Tu cédula fue eliminada', `Un administrador eliminó tu cédula en **${i.guild.name}**.\n-# Puedes crear otra con \`/cedula crear\`.`));
  return r.changes ? R.ok(i, `🗑️ Cédula del personaje ${slot} de ${t} eliminada.`, { allowedMentions: { parse: [] } }) : R.info(i, 'Ese usuario no tiene cédula.');
}

async function finalizar(i, b) {
  const g = i.guild.id, hoy = new Date(), exp = new Date(Date.UTC(hoy.getUTCFullYear() + 10, hoy.getUTCMonth(), hoy.getUTCDate()));
  const est = b.sexo === 'F' ? rand(150, 175) : rand(162, 190);
  const slot = b.pj || 1;
  const c = { guild: g, user: pj.clave(i.user.id, slot), nombres: b.nombres, apellidos: b.apellidos, nacimiento: b.nacimiento, lugar_nac: b.lugar, roblox_user: b.roblox_user, roblox_id: b.roblox_id,
    sexo: b.sexo, rh: b.rh, estatura: (est / 100).toFixed(2), nuip: nuipNuevo(g), expedida: Date.now(), expira: exp.getTime(), ciudad_exp: cfg.get(g, 'cedula_ciudad', 'Bogotá D.C.') };
  // PJ2: el código se gasta aquí (un solo uso); si algo falla al guardar, se libera
  if (slot === 2 && (!b.codigo || pj.validar(g, i.user.id, b.codigo) || !pj.consumir(g, i.user.id, b.codigo))) throw new Error('CODIGO_INVALIDO');
  let transactionStarted = false;
  try {
    db.exec('BEGIN IMMEDIATE');
    transactionStarted = true;
    db.prepare('INSERT INTO cedulas(guild,user,nombres,apellidos,nacimiento,lugar_nac,roblox_user,roblox_id,sexo,rh,estatura,nuip,expedida,expira,ciudad_exp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .run(c.guild, c.user, c.nombres, c.apellidos, c.nacimiento, c.lugar_nac, c.roblox_user, c.roblox_id, c.sexo, c.rh, c.estatura, c.nuip, c.expedida, c.expira, c.ciudad_exp);
    if (slot === 1) syncPortalCitizen(g, c, i.user.tag);
    db.exec('COMMIT');
    transactionStarted = false;
  } catch (e) {
    if (transactionStarted) db.exec('ROLLBACK');
    if (slot === 2) pj.liberar(g, b.codigo);
    throw e;
  }
  const rol = cfg.get(g, 'rol_ciudadano'); if (rol) i.member.roles.add(rol).catch(() => {});
  const msg = await armar(c);
  const destino = (await canal(i.guild, 'cedulas')) || i.channel;
  const enviado = await destino.send({ content: `🪪 **Nueva cédula${slot === 2 ? ' (Personaje 2)' : ''}** de ${i.user}`, ...msg, allowedMentions: { users: [i.user.id] } }).catch((e) => { log.error('cedula.enviar', e); return null; });
  const nota = slot === 2 ? '\n-# Para jugar con tu Personaje 2 usa `/personaje cambiar`.' : '';
  return (enviado ? `¡Tu cédula fue creada! 🎉 [Mírala aquí](${enviado.url})` : 'Cédula creada. Úsala con `/cedula ver`.') + nota;
}

const components = {
  async cedmodal(i) {
    const f = (k) => i.fields.getTextInputValue(k).trim();
    await i.deferReply({ flags: EPH });
    const [, slotTxt, codigoTxt] = i.customId.split(':'), slot = slotTxt === '2' ? 2 : 1;
    if (pj.cedula(i.guild.id, pj.clave(i.user.id, slot))) return R.info(i, '🪪 Ya tienes la cédula de ese personaje.');
    if (slot === 2) { const motivo = pj.validar(i.guild.id, i.user.id, codigoTxt); if (motivo) return R.err(i, motivo); }
    const nombres = f('nombres'), apellidos = f('apellidos'), nac = parseFecha(f('nacimiento')), lugar = f('lugar'), usuario = f('roblox');
    if (!NOMBRE.test(nombres) || !NOMBRE.test(apellidos)) return R.err(i, 'Nombres y apellidos: solo letras (2 a 30 caracteres).');
    if (!nac) return R.err(i, 'Fecha inválida. Usa el formato `DD/MM/AAAA` (ej: `15/04/2004`).');
    if (lugar.length < 3) return R.err(i, 'Escribe un lugar de nacimiento válido.');
    const rb = await ced.buscarRoblox(usuario);
    if (rb.error === 'no_existe') return R.err(i, 'No encontré ese usuario de Roblox. Revisa que esté bien escrito.');
    const dup = rb.id && db.prepare('SELECT user FROM cedulas WHERE guild=? AND roblox_id=?').all(i.guild.id, rb.id).find((r) => pj.base(r.user) !== i.user.id);   // la misma persona puede usar su cuenta en sus 2 personajes
    if (dup) return R.err(i, 'Esa cuenta de Roblox ya está registrada en otra cédula.');
    const b = { pj: slot, codigo: codigoTxt, nombres, apellidos, nacimiento: nac, lugar, roblox_user: rb.nombre || usuario, roblox_id: rb.id || null, exp: Date.now() + 10 * 60000 };
    borradores.set(i.user.id, b);
    return i.editReply({ embeds: [emb(C.brand, '🪪  Casi listo ✨', `Elige tu **sexo** y tu **grupo sanguíneo** en los menús de abajo.${rb.error ? '\n\n⚠️ Roblox no respondió; la foto se pondrá luego con `/cedula foto`.' : ''}`)], components: filas(b) });
  },
  async ced(i) {
    const b = borradores.get(i.user.id);
    if (!b || b.exp < Date.now()) return i.update({ embeds: [aviso('warn', '⌛ El formulario expiró. Usa `/cedula crear` otra vez.')], components: [] });
    b[i.customId.split(':')[1]] = i.values[0];
    if (!(b.sexo && b.rh)) return i.update({ components: filas(b) });
    await i.update({ embeds: [aviso('info', '⏳ Generando tu cédula...')], components: [] });
    borradores.delete(i.user.id);
    try { await i.editReply({ embeds: [aviso('ok', await finalizar(i, b))] }); }
    catch (e) { log.error('cedula.finalizar', e); await i.editReply({ embeds: [aviso('err', e.message === 'CODIGO_INVALIDO' ? 'Ese código ya no es válido (lo usaron o venció). Pide uno nuevo a un administrador.' : 'No pude crear la cédula. Intenta de nuevo con `/cedula crear`.')] }).catch(() => {}); }
  },
};
module.exports = { data, execute, components };
