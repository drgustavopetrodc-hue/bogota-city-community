const { SlashCommandBuilder, PermissionFlagsBits: P } = require('discord.js');
const { cfg } = require('../db');
const { esAdmin, esSuper } = require('../permisos');
const { C, EPH, emb, tarjeta, kv, R, tsr } = require('../utils');
const seg = require('../lib/seguridad');
const log = require('../lib/log');

const UMBRALES = { estructura: 'Borrar canales/roles/emojis', creacion: 'Crear canales/roles en masa', bans: 'Banear en masa', kicks: 'Expulsar en masa', webhooks: 'Crear webhooks', escalada: 'Darse permisos de administrador' };
const data = new SlashCommandBuilder().setName('seguridad').setDescription('🔐 Seguridad del servidor (anti-nuke, anti-raid, anti-spam, anti-toxicidad)')
  .addSubcommand((s) => s.setName('estado').setDescription('Ver el estado completo de la seguridad'))
  .addSubcommand((s) => s.setName('modulo').setDescription('(Dueño) Activar/desactivar un módulo')
    .addStringOption((o) => o.setName('nombre').setDescription('Módulo').setRequired(true).addChoices(...Object.entries(seg.MODULOS).map(([value, name]) => ({ name: name.slice(0, 100), value }))))
    .addBooleanOption((o) => o.setName('activar').setDescription('Activar').setRequired(true)))
  .addSubcommand((s) => s.setName('whitelist').setDescription('(Dueño) Usuarios de confianza: inmunes a toda la seguridad')
    .addStringOption((o) => o.setName('accion').setDescription('Acción').setRequired(true).addChoices({ name: 'Agregar', value: 'add' }, { name: 'Quitar', value: 'del' }))
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
  .addSubcommand((s) => s.setName('bot').setDescription('(Dueño) Autorizar un bot (si no, se expulsa al agregarlo)')
    .addStringOption((o) => o.setName('accion').setDescription('Acción').setRequired(true).addChoices({ name: 'Autorizar', value: 'add' }, { name: 'Quitar autorización', value: 'del' }))
    .addStringOption((o) => o.setName('id').setDescription('ID del bot').setRequired(true).setMinLength(17).setMaxLength(20)))
  .addSubcommand((s) => s.setName('umbral').setDescription('(Dueño) Cuántas acciones en cuántos segundos disparan el anti-nuke')
    .addStringOption((o) => o.setName('tipo').setDescription('Tipo de acción').setRequired(true).addChoices(...Object.entries(UMBRALES).map(([value, name]) => ({ name, value }))))
    .addIntegerOption((o) => o.setName('cantidad').setDescription('Acciones').setMinValue(1).setMaxValue(50).setRequired(true))
    .addIntegerOption((o) => o.setName('segundos').setDescription('En cuántos segundos').setMinValue(5).setMaxValue(300).setRequired(true)))
  .addSubcommand((s) => s.setName('castigo').setDescription('(Dueño) Qué se le hace a quien intenta un nuke')
    .addStringOption((o) => o.setName('modo').setDescription('Castigo').setRequired(true).addChoices({ name: 'Quitarle los roles y silenciarlo (se puede perdonar)', value: 'roles' }, { name: 'Banearlo', value: 'ban' })))
  .addSubcommand((s) => s.setName('raid').setDescription('Activar/desactivar el modo raid a mano')
    .addStringOption((o) => o.setName('accion').setDescription('Acción').setRequired(true).addChoices({ name: 'Activar', value: 'activar' }, { name: 'Desactivar', value: 'desactivar' }))
    .addIntegerOption((o) => o.setName('minutos').setDescription('Duración al activar (por defecto 15)').setMinValue(1).setMaxValue(720)))
  .addSubcommand((s) => s.setName('raid-config').setDescription('(Dueño) Ajusta la detección de raids')
    .addIntegerOption((o) => o.setName('entradas').setDescription('Entradas que disparan el raid (por defecto 7)').setMinValue(3).setMaxValue(50))
    .addIntegerOption((o) => o.setName('segundos').setDescription('En cuántos segundos (por defecto 10)').setMinValue(3).setMaxValue(120))
    .addIntegerOption((o) => o.setName('edad_minima').setDescription('Días mínimos de la cuenta para entrar (0 = sin límite)').setMinValue(0).setMaxValue(365))
    .addStringOption((o) => o.setName('accion').setDescription('Qué hacer con los sospechosos en un raid').addChoices({ name: 'Expulsar', value: 'kick' }, { name: 'Banear', value: 'ban' })))
  .addSubcommand((s) => s.setName('toxicidad').setDescription('(Dueño) Sensibilidad del anti-toxicidad')
    .addStringOption((o) => o.setName('nivel').setDescription('Nivel').setRequired(true).addChoices({ name: 'Bajo: solo odio, amenazas y acoso grave', value: 'bajo' }, { name: 'Medio: + insultos dirigidos a alguien (recomendado)', value: 'medio' }, { name: 'Alto: cualquier grosería', value: 'alto' })))
  .addSubcommand((s) => s.setName('palabras').setDescription('Palabras prohibidas propias de tu servidor')
    .addStringOption((o) => o.setName('accion').setDescription('Acción').setRequired(true).addChoices({ name: 'Agregar', value: 'add' }, { name: 'Quitar', value: 'del' }, { name: 'Ver lista', value: 'lista' }))
    .addStringOption((o) => o.setName('palabra').setDescription('Palabra o frase').setMaxLength(40)))
  .addSubcommand((s) => s.setName('links').setDescription('Dominios permitidos (el resto de links se borra)')
    .addStringOption((o) => o.setName('accion').setDescription('Acción').setRequired(true).addChoices({ name: 'Permitir dominio', value: 'add' }, { name: 'Quitar dominio', value: 'del' }, { name: 'Ver lista', value: 'lista' }))
    .addStringOption((o) => o.setName('dominio').setDescription('Ej: youtube.com').setMaxLength(60)))
  .addSubcommand((s) => s.setName('copia').setDescription('Guardar ahora una copia de canales y roles (se usa para restaurar)'))
  .addSubcommand((s) => s.setName('restaurar').setDescription('Recrear los canales y roles que falten respecto a la última copia'))
  .addSubcommand((s) => s.setName('perdonar').setDescription('(Dueño) Devolver roles y levantar el silencio a alguien castigado por error')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
  .addSubcommand((s) => s.setName('lockdown').setDescription('Bloquear todos los canales de texto (emergencia)'))
  .addSubcommand((s) => s.setName('unlock').setDescription('Terminar el lockdown'))
  .addSubcommand((s) => s.setName('calma').setDescription('Terminar el pánico: desactiva el raid y desbloquea los canales'));

const SOLO_DUENO = new Set(['modulo', 'whitelist', 'bot', 'umbral', 'castigo', 'raid-config', 'toxicidad', 'perdonar']);
const esDueno = (i) => esSuper(i.user) || i.guild.ownerId === i.user.id;
const editarLista = (g, clave, accion, valor) => {
  const l = new Set(seg.lista(g, clave)); if (accion === 'add') l.add(valor); else l.delete(valor);
  cfg.set(g, clave, [...l].join(',')); return [...l];
};

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const g = i.guild, sub = i.options.getSubcommand();
  if (SOLO_DUENO.has(sub) && !esDueno(i)) return R.deny(i, '🔒 Este ajuste solo lo puede hacer el **dueño del servidor**. (Así, si le roban la cuenta a un admin, no puede apagar la seguridad.)');

  if (sub === 'estado') {
    const me = g.members.me, raid = seg.estadoRaid(g.id), snap = seg.infoSnapshot(g.id), bloq = !!cfg.get(g.id, 'lockdown_ids');
    const wl = seg.lista(g.id, 'seg_whitelist'), bots = seg.lista(g.id, 'seg_bots_ok'), pal = seg.lista(g.id, 'seg_palabras'), lk = seg.lista(g.id, 'seg_links_ok');
    const u = (k) => { const [a, b] = (cfg.get(g.id, `seg_umbral_${k}`) || '').split('/').map(Number); const v = a > 0 && b > 0 ? [a, b] : seg.UMBRAL[k]; return `${v[0]}/${v[1]}s`; };
    const permisos = me.permissions.has(P.Administrator) ? '🟢 Administrador' : me.permissions.has(P.ViewAuditLog) ? '🟡 Ver auditoría (recomiendo Administrador)' : '🔴 **Falta "Ver registro de auditoría"**: sin él el anti-nuke no funciona';
    const e = emb(raid.activo || bloq ? C.err : C.info, '🔐  Seguridad del servidor', Object.entries(seg.MODULOS).map(([k, n]) => `${seg.on(g.id, k) ? '🟢' : '🔴'} ${n}`).join('\n'))
      .setThumbnail(g.iconURL({ size: 128 })).addFields(
        { name: '🤖 Permisos del bot', value: permisos, inline: false },
        { name: '🚨 Raid', value: raid.activo ? `**ACTIVO** hasta ${tsr(raid.hasta)}` : `Inactivo · ${seg.num(g.id, 'raid_joins', 7)} entradas en ${seg.num(g.id, 'raid_segundos', 10)}s${seg.num(g.id, 'edad_minima', 0) ? ` · edad mín. ${seg.num(g.id, 'edad_minima', 0)}d` : ''}`, inline: true },
        { name: '🔒 Lockdown', value: bloq ? '**ACTIVO**' : 'Inactivo', inline: true },
        { name: '⚖️ Castigo anti-nuke', value: cfg.get(g.id, 'seg_castigo', 'roles') === 'ban' ? 'Ban' : 'Quitar roles + silencio', inline: true },
        { name: '📏 Umbrales anti-nuke', value: Object.entries(UMBRALES).map(([k, n]) => `${n}: \`${u(k)}\``).join('\n') },
        { name: '☣️ Toxicidad', value: `Nivel **${cfg.get(g.id, 'seg_toxicidad', 'medio')}** · ${pal.length} palabra(s) propia(s)`, inline: true },
        { name: '📸 Copia para restaurar', value: snap ? `${tsr(snap.t)} · ${snap.canales} canales · ${snap.roles} roles` : 'Aún no hay copia', inline: true },
        { name: '📊 Desde que encendí', value: `Nukes frenados: **${seg.stats.nukes}** · Raids: **${seg.stats.raids}** · Bots: **${seg.stats.bots}**\nSpam: **${seg.stats.spam}** · Links: **${seg.stats.links}** · Toxicidad: **${seg.stats.toxico}**\nExpulsados: **${seg.stats.expulsados}** · Restaurado: **${seg.stats.restaurado}**` },
        { name: '✅ Whitelist', value: wl.map((x) => `<@${x}>`).join(', ') || 'nadie', inline: true },
        { name: '🤖 Bots autorizados', value: bots.map((x) => `<@${x}>`).join(', ') || 'ninguno', inline: true },
        ...(lk.length ? [{ name: '🔗 Dominios permitidos', value: lk.join(', ').slice(0, 900) }] : []));
    return i.reply({ embeds: [e], flags: EPH, allowedMentions: { parse: [] } });
  }
  if (sub === 'modulo') { const n = i.options.getString('nombre'), a = i.options.getBoolean('activar'); cfg.set(g.id, `seg_${n}`, a ? '1' : '0'); log.info(`Seguridad: ${n} ${a ? 'ON' : 'OFF'} por ${i.user.id}`); return R.info(i, `${a ? '✅ Activado' : '❌ Desactivado'}: ${seg.MODULOS[n]}`); }
  if (sub === 'whitelist') {
    const t = i.options.getUser('usuario'), l = editarLista(g.id, 'seg_whitelist', i.options.getString('accion'), t.id);
    return R.ok(i, `Whitelist actualizada (${t.username}). Hay ${l.length} usuario(s) de confianza.\n-# Quienes estén aquí NO son vigilados por el anti-nuke, anti-spam ni anti-toxicidad: agrega solo a gente de total confianza.`);
  }
  if (sub === 'bot') {
    const id = i.options.getString('id').trim(); if (!/^\d{17,20}$/.test(id)) return R.err(i, 'Esa no es una ID válida.');
    editarLista(g.id, 'seg_bots_ok', i.options.getString('accion'), id);
    return R.ok(i, i.options.getString('accion') === 'add' ? `🤖 Bot \`${id}\` autorizado: ya puede entrar y no será expulsado.` : `Autorización quitada a \`${id}\`.`);
  }
  if (sub === 'umbral') { const k = i.options.getString('tipo'), a = i.options.getInteger('cantidad'), b = i.options.getInteger('segundos'); cfg.set(g.id, `seg_umbral_${k}`, `${a}/${b}`); return R.ok(i, `📏 **${UMBRALES[k]}**: se activa con **${a}** acciones en **${b}s**.`); }
  if (sub === 'castigo') { cfg.set(g.id, 'seg_castigo', i.options.getString('modo')); return R.ok(i, `⚖️ Castigo anti-nuke: **${i.options.getString('modo') === 'ban' ? 'ban' : 'quitar roles + silencio'}**.`); }
  if (sub === 'raid-config') {
    const ent = i.options.getInteger('entradas'), seg_ = i.options.getInteger('segundos'), edad = i.options.getInteger('edad_minima'), acc = i.options.getString('accion');
    if (ent != null) cfg.set(g.id, 'seg_raid_joins', ent); if (seg_ != null) cfg.set(g.id, 'seg_raid_segundos', seg_); if (edad != null) cfg.set(g.id, 'seg_edad_minima', edad); if (acc) cfg.set(g.id, 'seg_raid_accion', acc);
    return R.ok(i, `🚨 Raid: **${seg.num(g.id, 'raid_joins', 7)}** entradas en **${seg.num(g.id, 'raid_segundos', 10)}s** · edad mínima **${seg.num(g.id, 'edad_minima', 0)}** día(s) · acción **${cfg.get(g.id, 'seg_raid_accion', 'kick') === 'ban' ? 'ban' : 'expulsar'}**.`);
  }
  if (sub === 'toxicidad') { cfg.set(g.id, 'seg_toxicidad', i.options.getString('nivel')); return R.ok(i, `☣️ Sensibilidad del anti-toxicidad: **${i.options.getString('nivel')}**.`); }
  if (sub === 'palabras' || sub === 'links') {
    const clave = sub === 'palabras' ? 'seg_palabras' : 'seg_links_ok', accion = i.options.getString('accion');
    let v = (i.options.getString(sub === 'palabras' ? 'palabra' : 'dominio') || '').trim().toLowerCase();
    if (sub === 'links') v = v.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
    if (accion === 'lista') { const l = seg.lista(g.id, clave); return i.reply({ embeds: [emb(C.info, sub === 'palabras' ? '🚫  Palabras prohibidas' : '🔗  Dominios permitidos', l.map((x) => `• ${x}`).join('\n') || 'Ninguno todavía.')], flags: EPH }); }
    if (!v || v.includes(',')) return R.err(i, `Escribe ${sub === 'palabras' ? 'la palabra' : 'el dominio'} (una sola, sin comas).`);
    const l = editarLista(g.id, clave, accion, v);
    return R.ok(i, `${accion === 'add' ? '➕ Agregado' : '➖ Quitado'}: **${v}** (${l.length} en la lista).`);
  }
  if (sub === 'raid') {
    if (i.options.getString('accion') === 'activar') {
      const min = i.options.getInteger('minutos') || 15; await i.deferReply({ flags: EPH });
      await seg.activarRaid(g, min * 60000, `Activado a mano por ${i.user.tag}`);
      return R.warn(i, `🚨 **Modo raid activo** por ${min} min: invitaciones cerradas y se expulsa a cuentas nuevas o sospechosas.`);
    }
    await i.deferReply({ flags: EPH }); await seg.finRaid(g, true);
    return R.ok(i, '✅ Modo raid desactivado e invitaciones reabiertas.');
  }
  if (sub === 'copia') { await i.deferReply({ flags: EPH }); const s = seg.tomarSnapshot(g, true); return R.ok(i, `📸 Copia guardada: **${s.canales.length}** canales y **${s.roles.length}** roles.\n-# Se actualiza sola cada 10 min y cuando cambias canales o roles.`); }
  if (sub === 'restaurar') {
    await i.deferReply({ flags: EPH });
    const r = await seg.restaurarFaltantes(g);
    if (!r) return R.err(i, 'Aún no hay copia guardada. Usa `/seguridad copia` cuando el servidor esté en buen estado.');
    if (r.nada) return R.info(i, '✅ No falta ningún canal ni rol respecto a la última copia.');
    return R.embed(i, tarjeta(C.ok, '♻️', 'Restauración', kv([['Roles recreados', r.roles], ['Canales recreados', r.canales], ['Errores', r.errores]])));
  }
  if (sub === 'perdonar') {
    await i.deferReply({ flags: EPH });
    const r = await seg.perdonar(g, i.options.getUser('usuario').id);
    return r.ok ? R.ok(i, `🕊️ ${r.texto}`) : R.err(i, r.texto);
  }
  if (sub === 'lockdown') {
    await i.deferReply({ flags: EPH }); const n = await seg.bloquear(g);
    return R.warn(i, `🔒 **Lockdown activo:** ${n} canales bloqueados.\n-# Usa \`/seguridad unlock\` para terminarlo.`);
  }
  if (sub === 'unlock') { await i.deferReply({ flags: EPH }); const n = await seg.desbloquear(g); return R.ok(i, `🔓 **Lockdown terminado:** ${n} canales desbloqueados.`); }
  // calma
  await i.deferReply({ flags: EPH });
  await seg.finRaid(g, true); const n = await seg.desbloquear(g);
  return R.ok(i, `😮‍💨 Todo en calma: raid desactivado y ${n} canal(es) desbloqueado(s).`);
}
module.exports = { data, execute };
