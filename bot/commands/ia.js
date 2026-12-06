const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { cfg } = require('../db');
const { esMaestro } = require('../permisos');
const { C, EPH, emb, R, tsd } = require('../utils');
const ia = require('../lib/ia');
const saber = require('../lib/saber');
const llm = require('../lib/llm');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const data = new SlashCommandBuilder().setName('ia').setDescription('🧠 Inteligencia de Bogota Community RP')
  .addSubcommand((s) => s.setName('preguntar').setDescription('Hazle una pregunta a la IA (fuera de tickets, solo mi creador)').addStringOption((o) => o.setName('pregunta').setDescription('Tu pregunta').setRequired(true).setMaxLength(800)))
  .addSubcommand((s) => s.setName('ordenar').setDescription('(Solo mi creador) Dale una orden a la IA y la ejecuta en el servidor').addStringOption((o) => o.setName('orden').setDescription('Qué quieres que haga').setRequired(true).setMaxLength(1500)))
  .addSubcommand((s) => s.setName('ensenar').setDescription('(Solo mi creador) Enséñale algo nuevo').addStringOption((o) => o.setName('texto').setDescription('Lo que debe aprender').setRequired(true).setMaxLength(500)))
  .addSubcommand((s) => s.setName('lista').setDescription('(Solo mi creador) Ver lo que ha aprendido'))
  .addSubcommand((s) => s.setName('olvidar').setDescription('(Solo mi creador) Borrar algo aprendido').addIntegerOption((o) => o.setName('id').setDescription('Número (míralo en /ia lista)').setRequired(true)))
  .addSubcommand((s) => s.setName('documento').setDescription('(Solo mi creador) Lee un documento (docx, pdf, xlsx, txt, imagen...) y aprende de él')
    .addAttachmentOption((o) => o.setName('archivo').setDescription('El documento').setRequired(true))
    .addStringOption((o) => o.setName('pregunta').setDescription('Algo que quieras saber del documento (opcional)').setMaxLength(800))
    .addBooleanOption((o) => o.setName('guardar').setDescription('¿Aprenderlo para siempre? (por defecto sí)')))
  .addSubcommand((s) => s.setName('documentos').setDescription('(Solo mi creador) Ver los documentos que he aprendido'))
  .addSubcommand((s) => s.setName('olvidar-doc').setDescription('(Solo mi creador) Borrar un documento aprendido').addIntegerOption((o) => o.setName('id').setDescription('Número (míralo en /ia documentos)').setRequired(true)))
  .addSubcommand((s) => s.setName('canal').setDescription('(Solo mi creador) Canal libre (sin mención) o canal de documentos')
    .addStringOption((o) => o.setName('tipo').setDescription('Tipo de canal').setRequired(true).addChoices({ name: 'Libre (respondo sin que me menciones)', value: 'libre' }, { name: 'Documentos (aprendo cada archivo que subas)', value: 'docs' }))
    .addChannelOption((o) => o.setName('canal').setDescription('Canal de texto').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(true))
    .addBooleanOption((o) => o.setName('activar').setDescription('Activar (sí) o quitar (no). Por defecto sí')));

const autor = (i) => ({ name: 'Bogota Community RP · Asistente', iconURL: i.client.user.displayAvatarURL() });

// Respuesta de slash con las mismas garantías que por mención: reintenta hasta ~5 min y edita la respuesta cuando la IA vuelve
async function responderSlash(i, pregunta, opts = {}) {
  const e = (txt) => emb(C.neon, null, txt).setAuthor(autor(i)).addFields({ name: '❓ Tu pregunta', value: `>>> ${pregunta.slice(0, 300)}` });
  let r = await ia.responder(i.guild, pregunta, { ...opts, ultimo: false }).catch(() => null);
  if (!r) { llm.reiniciarFrio(); r = await ia.responder(i.guild, pregunta, { ...opts, ultimo: false }).catch(() => null); }
  if (r) return i.editReply({ embeds: [e(r)], allowedMentions: { parse: [] } });
  await i.editReply({ embeds: [emb(C.warn, '⏳  Sigo intentándolo', 'La IA está con carga; **no escribas de nuevo**, te respondo aquí mismo apenas pueda.')] }).catch(() => {});
  for (const pausa of [10000, 25000, 45000, 60000, 90000]) {
    await sleep(pausa); llm.reiniciarFrio();
    r = await ia.responder(i.guild, pregunta, { ...opts, ultimo: true }).catch(() => null);
    if (r) return i.editReply({ embeds: [e(r)], allowedMentions: { parse: [] } }).catch(() => {});
  }
  return i.editReply({ embeds: [emb(C.warn, '😵  No pude responder', 'La IA no respondió en varios minutos. Intenta de nuevo más tarde.')] }).catch(() => {});
}

async function execute(i) {
  const sub = i.options.getSubcommand(), g = i.guild, maestro = esMaestro(i.user);
  if (sub === 'preguntar') {
    // fuera de los tickets solo responde a su creador
    if (!maestro && !ia.ticketDe(i.channelId)) return R.deny(i, '🔒 Fuera de los tickets solo le respondo a mi creador.');
    await i.deferReply();
    return responderSlash(i, i.options.getString('pregunta'), { creador: maestro });
  }
  if (!maestro) return R.deny(i, '🔒 Solo mi creador puede usar esto.');

  if (sub === 'ordenar') {
    await i.deferReply();
    const agente = require('../lib/agente');
    try { await agente.procesar({ client: i.client, guild: g, channel: i.channel, member: i.member, user: i.user, texto: i.options.getString('orden') }, (embed) => i.editReply({ embeds: [embed], allowedMentions: { parse: [] } })); }
    catch (e) { return i.editReply({ embeds: [emb(C.err, '❌  Error', `Algo falló procesando la orden: ${String(e.message || e).slice(0, 300)}`)] }).catch(() => {}); }
    return;
  }
  if (sub === 'ensenar') {
    const r = ia.aprender(g.id, i.options.getString('texto'), i.user.id);
    return r.repetido ? R.info(i, '🧠 Eso ya lo sabía.') : R.embed(i, emb(C.ok, '🧠  Aprendido', `> **#${r.id}** · ${r.texto}`));
  }
  if (sub === 'lista') {
    const l = ia.lista(g.id);
    return i.reply({ embeds: [emb(C.info, `🧠  Lo que he aprendido (${l.length})`, l.map((x) => `**#${x.id}** · ${x.texto}`).join('\n').slice(0, 3900) || '✨ Aún no me han enseñado nada.')], flags: EPH });
  }
  if (sub === 'olvidar') return ia.olvidar(g.id, i.options.getInteger('id')) ? R.ok(i, '🗑️ Olvidado.') : R.err(i, 'No existe ese número.');

  if (sub === 'documento') {
    await i.deferReply();
    const att = i.options.getAttachment('archivo'), guardar = i.options.getBoolean('guardar') ?? true, pregunta = i.options.getString('pregunta');
    const r = await ia.leerYAprender(g, att, i.user.id, { guardar });
    if (r.error) return i.editReply({ embeds: [emb(C.err, '📄  No pude leer el documento', `❌ **${r.nombre}** — ${r.error}`)] });
    const estado = emb(C.ok, guardar ? '📚  Documento aprendido' : '📄  Documento leído', `✅ **${r.nombre}** — ${r.tipo}${r.via === 'ia' ? ' (leído con visión de IA)' : ''}, ${r.chars.toLocaleString('es-CO')} caracteres · ${r.fragmentos} fragmentos${guardar ? (r.actualizado ? ' · 🔄 actualizado' : ' · 🧠 aprendido') : ' · solo lectura'}`);
    if (!pregunta) return i.editReply({ embeds: [estado] });
    await i.editReply({ embeds: [estado] });
    const msg = await i.followUp({ embeds: [emb(C.info, null, '⏳ Analizando el documento…')] }).catch(() => null);
    const fake = { editReply: (p) => (msg ? msg.edit(p) : i.followUp(p)), client: i.client, guild: g };
    return responderSlash(fake, pregunta, { creador: true, docs: [{ nombre: r.nombre, texto: r.texto }] });
  }
  if (sub === 'documentos') {
    const l = ia.listaDocs(g.id), t = saber.resumenDocs(g.id);
    return i.reply({ embeds: [emb(C.info, `📚  Documentos aprendidos (${l.length})`, (l.map((d) => `**#${d.id}** · ${d.nombre} — ${d.tipo}, ${d.chars.toLocaleString('es-CO')} caracteres · ${tsd(d.fecha)}`).join('\n') || '✨ Aún no me has enviado ningún documento.\n-# Súbelo mencionándome, o con `/ia documento`.').slice(0, 3900)).setFooter({ text: `${t.caracteres.toLocaleString('es-CO')} caracteres en total` })], flags: EPH });
  }
  if (sub === 'olvidar-doc') return ia.borrarDoc(g.id, i.options.getInteger('id')) ? R.ok(i, '🗑️ Documento olvidado.') : R.err(i, 'No existe ese número.');

  // canal libre / docs
  const tipo = i.options.getString('tipo'), ch = i.options.getChannel('canal'), activar = i.options.getBoolean('activar') ?? true;
  if (tipo === 'docs') {
    if (activar) cfg.set(g.id, 'ia_canal_docs', ch.id); else if (cfg.get(g.id, 'ia_canal_docs') === ch.id) cfg.del(g.id, 'ia_canal_docs');
    return R.ok(i, activar ? `📚 Ahora aprendo todo documento que subas en ${ch}.` : `Quité ${ch} como canal de documentos.`);
  }
  const libres = new Set(ia.canalesLibres(g.id)); activar ? libres.add(ch.id) : libres.delete(ch.id);
  cfg.set(g.id, 'ia_canales_libres', [...libres].join(','));
  return R.ok(i, activar ? `💬 En ${ch} te respondo sin que tengas que mencionarme.` : `Quité ${ch} de los canales libres.`);
}
module.exports = { data, execute };
