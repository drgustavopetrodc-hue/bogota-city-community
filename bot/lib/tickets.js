const { ChannelType, PermissionFlagsBits: P, ActionRowBuilder, ButtonBuilder, ButtonStyle, AttachmentBuilder } = require('discord.js');
const { db, cfg } = require('../db');
const { C, emb, R, kv, tsr, canal, dm, dmEmbed, enlace } = require('../utils');
const { esStaff } = require('../permisos');
const intake = require('./intake');
const log = require('./log');

const MAX_PERSONAS = 4;
const PERM_VOZ = [P.ViewChannel, P.Connect, P.Speak, P.Stream, P.UseVAD];
const PERM_USER = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles];

// Categorías del panel (el orden es el del menú). `modal` = texto del formulario que se abre al elegirla.
const INFO = {
  alianza: { emoji: '🤝', nombre: 'Alianza', desc: 'En esta categoría podrás realizar alianza', modal: ['Nombre de tu comunidad y propuesta', 'Cuéntanos de tu comunidad y qué alianza propones'] },
  reporte: { emoji: '🚫', nombre: 'Reporte', desc: 'En esta categoría puedes reportar a un usuario que esté incumpliendo las reglas del servidor', modal: ['¿A quién reportas y qué hizo?', 'Usuario, qué ocurrió, cuándo y dónde'] },
  dudas: { emoji: '❓', nombre: 'Dudas o Quejas', desc: 'En esta categoría el equipo de staff te podrá responder a tu duda o queja', modal: ['Cuéntanos tu duda o queja', 'Escribe aquí con el mayor detalle posible'] },
  creador: { emoji: '🎥', nombre: 'Postulación Creador de Contenido', desc: 'Postúlate para ser nuestro creador de contenido. Podrás ganar premios como: **Dinero IC, autos, casas** y mucho más', modal: ['Tu canal y tu contenido', 'Link de tu canal (TikTok, YouTube, Twitch) y qué contenido haces'] },
  compras: { emoji: '🏪', nombre: 'Compras OOC', desc: 'Aquí puedes comprar cosas de nuestra tienda como: **VIPs, membresías**, etc.', modal: ['¿Qué quieres comprar?', 'Producto que te interesa (VIP, membresía, etc.)'] },
  gobierno: { emoji: '🏛️', nombre: 'Postulaciones Gobierno', desc: 'Aquí puedes postularte para el Gobierno', modal: ['Cargo al que te postulas', 'Cargo o entidad y por qué te postulas'] },
  otro: { emoji: '📩', nombre: 'Otro', desc: 'Aquí puedes abrir si es otra cosa', modal: ['Cuéntanos tu caso', 'En qué te podemos ayudar'] },
};
// Etiquetas "🎥 Nombre" (compatibles con el resto del código) + tipos antiguos para tickets que ya existían
const TIPOS = Object.fromEntries(Object.entries(INFO).map(([k, v]) => [k, `${v.emoji} ${v.nombre}`]));
const LEGACY = { soporte: '🛠️ Soporte general', apelacion: '⚖️ Apelación de sanción' };
const etiqueta = (t) => TIPOS[t] || LEGACY[t] || t;
const emoji = (t) => INFO[t]?.emoji || (LEGACY[t] || '🎫').split(' ')[0];

const botones = (completo = true) => new ActionRowBuilder().addComponents(
  ...(completo ? [new ButtonBuilder().setCustomId('tk:humano').setLabel('Hablar con staff').setEmoji('🙋').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('tk:claim').setLabel('Reclamar').setEmoji('✋').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('tk:resumen').setLabel('Resumen').setEmoji('📋').setStyle(ButtonStyle.Secondary)] : []),
  new ButtonBuilder().setCustomId('tk:close').setLabel('Cerrar').setEmoji('🔒').setStyle(ButtonStyle.Danger));

async function crear(i, tipo, motivo) {
  const g = i.guild;
  const ex = db.prepare("SELECT channel FROM tickets WHERE guild=? AND user=? AND status!='closed'").get(g.id, i.user.id);
  if (ex && g.channels.cache.has(ex.channel)) return R.warn(i, `Ya tienes un ticket abierto: <#${ex.channel}>`);
  if (ex) db.prepare("UPDATE tickets SET status='closed' WHERE channel=?").run(ex.channel);
  await i.deferReply({ flags: 64 });

  const staff = cfg.get(g.id, 'rol_staff');
  const perms = [
    { id: g.roles.everyone.id, deny: [P.ViewChannel] },
    { id: i.user.id, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles] },
    { id: g.members.me.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ReadMessageHistory, P.EmbedLinks] },
  ];
  if (staff) perms.push({ id: staff, allow: [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.ManageMessages] });

  const nombre = `${tipo}-${i.user.username}`.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 50) || 'ticket';
  const ch = await g.channels.create({ name: nombre, type: ChannelType.GuildText, parent: cfg.get(g.id, 'categoria_tickets') || undefined, permissionOverwrites: perms, topic: `Ticket de ${i.user.id}` });
  db.prepare('INSERT INTO tickets(guild,channel,user,tipo,status,date) VALUES(?,?,?,?,?,?)').run(g.id, ch.id, i.user.id, tipo, 'open', Date.now());

  const info = INFO[tipo];
  const e = emb(C.brand, `${emoji(tipo)}  ${info?.nombre || 'Ticket'}`,
    `Hola ${i.user}, soy **Bogota Community RP** 👋\nTe haré unas preguntas rápidas para tener todo listo y que el staff te atienda más rápido.\n\n-# ¿Prefieres hablar ya con una persona? Pulsa **Hablar con staff**.`)
    .setThumbnail(i.user.displayAvatarURL({ size: 256 }))
    .addFields({ name: '👤 Solicitante', value: `${i.user}`, inline: true }, { name: '🏷️ Categoría', value: info?.nombre || 'Ticket', inline: true }, { name: '📊 Estado', value: '🟡 En entrevista', inline: true },
      { name: '📝 Motivo', value: `>>> ${(motivo || 'No especificado').slice(0, 900)}` });
  await ch.send({ content: `${i.user}`, embeds: [e], components: [botones()], allowedMentions: { users: [i.user.id] } });
  await R.ok(i, `Tu ticket fue creado: ${ch}`);
  intake.iniciar(ch, { user: i.user.id, tipo, motivo }).catch((err) => log.error('tickets.intake', err));
}

async function manejarBoton(i) {
  const accion = i.customId.split(':')[1];
  const t = db.prepare('SELECT * FROM tickets WHERE channel=?').get(i.channelId);
  if (!t) return R.err(i, 'Este canal no es un ticket registrado.');
  const staff = esStaff(i.member);
  const it = intake.fila(i.channelId);
  const esMiembro = i.user.id === t.user || !!db.prepare('SELECT 1 FROM ticket_miembros WHERE channel=? AND user=?').get(i.channelId, i.user.id);

  if (accion === 'humano') {
    if (!esMiembro && !staff) return R.deny(i, 'Solo los participantes del ticket o el staff pueden usar esto.');
    db.prepare("UPDATE tickets SET status='human' WHERE channel=? AND status IN ('open','ready')").run(i.channelId);
    const rol = cfg.get(i.guild.id, 'rol_staff');
    await i.reply({ content: rol ? `<@&${rol}>` : undefined, embeds: [emb(C.info, '🙋  Atención del staff solicitada', `${i.user} pidió que un miembro del staff lo atienda.\n-# La IA queda en pausa en este ticket.`)], allowedMentions: { roles: rol ? [rol] : [] } });
    if (it) await intake.enviarResumen(i.channel, it, i.member).catch((e) => log.error('tickets.humano', e));
    return;
  }
  if (accion === 'claim') {
    if (!staff) return R.deny(i, 'Solo el staff puede reclamar tickets.');
    db.prepare("UPDATE tickets SET status='human', claimed_by=? WHERE channel=?").run(i.user.id, i.channelId);
    await i.reply({ embeds: [emb(C.ok, '✋  Ticket reclamado', `${i.user} se encargará de este ticket.`)], allowedMentions: { parse: [] } });
    if (i.user.id !== t.user) i.client.users.fetch(t.user).then((u) => dm(u, dmEmbed(i.guild, C.ok, '✋  Un staff te está atendiendo', `**${i.member.displayName}** tomó tu ticket.\n\n[➜ Ir a mi ticket](${enlace(i.guild, i.channelId)})`))).catch(() => {});
    if (it && !it.resumen_enviado) await intake.enviarResumen(i.channel, it, i.member).catch((e) => log.error('tickets.claim', e));
    return;
  }
  if (accion === 'resumen') {
    if (!staff) return R.deny(i, 'Solo el staff puede ver el resumen.');
    if (!it) return R.err(i, 'Este ticket no tiene entrevista registrada.');
    await i.deferReply({ flags: 64 });
    return i.editReply({ embeds: [await intake.resumenEmbed(i.channel, it, i.member)] });
  }
  if (accion === 'close') {
    if (!esMiembro && !staff) return R.deny(i, 'Solo los participantes del ticket o el staff pueden cerrarlo.');
    await i.reply({ embeds: [emb(C.warn, '🔒  Cerrando ticket', `Este canal se eliminará ${tsr(Date.now() + 5000)}.\n-# Se guardará una transcripción en el registro del staff.`)] });
    const avisar = [t.user, ...db.prepare('SELECT user FROM ticket_miembros WHERE channel=?').all(i.channelId).map((x) => x.user)];
    for (const id of new Set(avisar)) if (id !== i.user.id) i.client.users.fetch(id).then((u) => dm(u, dmEmbed(i.guild, C.info, '🔒  Tu ticket fue cerrado', `${kv([['Categoría', etiqueta(t.tipo)], ['Cerrado por', i.member.displayName]])}\n\nSi necesitas algo más, abre otro ticket.`))).catch(() => {});
    db.prepare("UPDATE tickets SET status='closed' WHERE channel=?").run(i.channelId);
    intake.olvidar(i.channelId);
    const msgs = await i.channel.messages.fetch({ limit: 100 }).catch(() => null);
    if (msgs) {
      const txt = [...msgs.values()].reverse().map((m) => `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content || (m.embeds.length ? `[embed] ${m.embeds[0].description || m.embeds[0].title || ''}`.slice(0, 400) : '')}`).join('\n');
      const ch = await canal(i.guild, 'tickets_logs');
      const resumen = it ? (it.resumen || '').slice(0, 900) : '';
      if (ch) ch.send({
        embeds: [emb(C.info, '🎫  Ticket cerrado', kv([['Canal', i.channel.name], ['Dueño', `<@${t.user}>`], ['Categoría', etiqueta(t.tipo)], ['Reclamado por', t.claimed_by ? `<@${t.claimed_by}>` : 'nadie'], ['Cerrado por', `${i.user}`]]) + (resumen ? `\n\n**📋 Resumen**\n>>> ${resumen}` : '')).setThumbnail(i.guild.iconURL({ size: 128 }))],
        files: [new AttachmentBuilder(Buffer.from(txt || 'sin mensajes', 'utf8'), { name: `transcripcion-${i.channel.name}.txt` })], allowedMentions: { parse: [] },
      }).catch(() => {});
    }
    setTimeout(() => { i.channel.delete().catch(() => {}); if (t.vc) i.guild.channels.cache.get(t.vc)?.delete().catch(() => {}); }, 5000);
  }
}


// ---------- /soporte (solo staff): abre un canal y llama hasta 4 personas, con DM a cada una ----------
async function crearSoporte(i, miembros, motivo) {
  const g = i.guild;
  await i.deferReply({ flags: 64 });
  const staff = cfg.get(g.id, 'rol_staff');
  const perms = new Map([
    [g.roles.everyone.id, { id: g.roles.everyone.id, deny: [P.ViewChannel] }],
    [g.members.me.id, { id: g.members.me.id, allow: [P.ViewChannel, P.SendMessages, P.ManageChannels, P.ReadMessageHistory, P.EmbedLinks] }],
    [i.user.id, { id: i.user.id, allow: [...PERM_USER, P.ManageMessages] }],
  ]);
  if (staff) perms.set(staff, { id: staff, allow: [...PERM_USER, P.ManageMessages] });
  for (const m of miembros) if (!perms.has(m.id) || m.id !== i.user.id) perms.set(m.id, { id: m.id, allow: PERM_USER });

  const nombre = `soporte-${miembros[0].user.username}`.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 50) || 'soporte';
  const ch = await g.channels.create({ name: nombre, type: ChannelType.GuildText, parent: cfg.get(g.id, 'categoria_tickets') || undefined, permissionOverwrites: [...perms.values()], topic: `Soporte abierto por ${i.user.id}` });
  // canal de voz del soporte (mismos accesos que el de texto)
  let vc = null;
  try {
    const voz = new Map([
      [g.roles.everyone.id, { id: g.roles.everyone.id, deny: [P.ViewChannel, P.Connect] }],
      [g.members.me.id, { id: g.members.me.id, allow: [P.ViewChannel, P.Connect, P.ManageChannels, P.MoveMembers] }],
      [i.user.id, { id: i.user.id, allow: [...PERM_VOZ, P.MuteMembers, P.MoveMembers] }],
    ]);
    if (staff) voz.set(staff, { id: staff, allow: [...PERM_VOZ, P.MuteMembers, P.MoveMembers] });
    for (const m of miembros) if (m.id !== i.user.id) voz.set(m.id, { id: m.id, allow: PERM_VOZ });
    vc = await g.channels.create({ name: `🔊｜${nombre}`, type: ChannelType.GuildVoice, parent: cfg.get(g.id, 'categoria_tickets') || undefined, permissionOverwrites: [...voz.values()] });
  } catch (e) { log.error('soporte.vc', e); }
  db.prepare('INSERT INTO tickets(guild,channel,user,tipo,status,claimed_by,date,vc) VALUES(?,?,?,?,?,?,?,?)').run(g.id, ch.id, miembros[0].id, 'soporte', 'human', i.user.id, Date.now(), vc?.id || null);
  for (const m of miembros) db.prepare('INSERT OR IGNORE INTO ticket_miembros(channel,user) VALUES(?,?)').run(ch.id, m.id);

  const e = emb(C.warn, '🛠️  Soporte', `**Motivo**\n>>> ${motivo}`).setThumbnail(g.iconURL({ size: 128 })).addFields(
    { name: `👥 Llamados (${miembros.length}/${MAX_PERSONAS})`, value: miembros.map((m) => `<@${m.id}>`).join('\n') }, { name: '🛡️ Staff a cargo', value: `${i.user}`, inline: true }, ...(vc ? [{ name: '🔊 Canal de voz', value: `<#${vc.id}>`, inline: true }] : []));
  await ch.send({ content: miembros.map((m) => `<@${m.id}>`).join(' '), embeds: [e], components: [botones(false)], allowedMentions: { users: miembros.map((m) => m.id) } });

  const sinDM = [];
  for (const m of miembros) {
    const ok = await dm(m.user, dmEmbed(g, C.warn, '🛠️  Te llamaron a un soporte', `${kv([['Motivo', motivo], ['Staff', i.member.displayName]])}\n\n[➜ Ir al soporte](${enlace(g, ch.id)})${vc ? `\n[🔊 Entrar al canal de voz](${enlace(g, vc.id)})` : ''}`));
    if (!ok) sinDM.push(`<@${m.id}>`);
  }
  const reg = await canal(g, 'tickets_logs');
  if (reg) reg.send({ embeds: [emb(C.info, '🛠️  Soporte abierto', kv([['Canal', `${ch}`], ['Staff', `${i.user}`], ['Llamados', miembros.map((m) => `<@${m.id}>`).join(', ')], ['Motivo', motivo]]))], allowedMentions: { parse: [] } }).catch(() => {});
  const res = emb(C.ok, '✅  Soporte creado', kv([['Texto', `${ch}`], ['Voz', vc ? `${vc}` : '⚠️ no se pudo crear (revisa el permiso Gestionar canales)'], ['DM enviados', `${miembros.length - sinDM.length}/${miembros.length}`]])
    + (sinDM.length ? `\n\n⚠️ No pude enviar DM a ${sinDM.join(', ')} (tienen los privados cerrados; ya los mencioné en el canal).` : ''));
  return i.editReply({ embeds: [res], allowedMentions: { parse: [] } });
}

async function agregarPersona(i, usuario, miembro) {
  const t = db.prepare("SELECT * FROM tickets WHERE channel=? AND status!='closed'").get(i.channelId);
  if (!t) return R.err(i, 'Úsalo dentro de un ticket o soporte abierto.');
  const actuales = new Set([t.user, ...db.prepare('SELECT user FROM ticket_miembros WHERE channel=?').all(i.channelId).map((x) => x.user)]);
  if (actuales.has(usuario.id)) return R.warn(i, 'Esa persona ya está en el soporte.');
  if (actuales.size >= MAX_PERSONAS) return R.deny(i, `Máximo ${MAX_PERSONAS} personas por soporte.`);
  await i.channel.permissionOverwrites.edit(usuario.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true });
  const vcCh = t.vc && i.guild.channels.cache.get(t.vc);
  if (vcCh) await vcCh.permissionOverwrites.edit(usuario.id, { ViewChannel: true, Connect: true, Speak: true, Stream: true, UseVAD: true }).catch(() => {});
  db.prepare('INSERT OR IGNORE INTO ticket_miembros(channel,user) VALUES(?,?)').run(i.channelId, usuario.id);
  await i.reply({ content: `${usuario}`, embeds: [emb(C.ok, '➕  Persona agregada', kv([['Agregado', `${usuario}`], ['Por', `${i.user}`], ['Cupo', `${actuales.size + 1}/${MAX_PERSONAS}`]]))], allowedMentions: { users: [usuario.id] } });
  const ok = await dm(usuario, dmEmbed(i.guild, C.warn, '🛠️  Te agregaron a un soporte', `${kv([['Staff', i.member.displayName]])}\n\n[➜ Ir al soporte](${enlace(i.guild, i.channelId)})${vcCh ? `\n[🔊 Entrar al canal de voz](${enlace(i.guild, vcCh.id)})` : ''}`));
  if (!ok) R.warn(i, 'No pude enviarle DM (los tiene cerrados), pero ya lo mencioné aquí.');
}

module.exports = { TIPOS, INFO, etiqueta, emoji, MAX_PERSONAS, crear, crearSoporte, agregarPersona, manejarBoton };
