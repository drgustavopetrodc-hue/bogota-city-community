const { SlashCommandBuilder, ChannelType } = require('discord.js');
const { cfg } = require('../db');
const { esAdmin } = require('../permisos');
const { C, emb, EPH, R } = require('../utils');

const CANALES = {
  bienvenidas: 'Bienvenidas', logs: 'Logs generales', sanciones: 'Sanciones / moderación', alertas: 'Alertas policiales',
  apertura: 'Apertura y anuncios del servidor', estado: 'Canal de estado (se renombra 🟢/🔴)', publicaciones: 'Publicaciones / anuncios',
  social: 'Red social (publicaciones de usuarios)', revision_verificacion: 'Revisión de verificaciones', solicitudes: 'Solicitudes de roles',
  tickets_logs: 'Logs de tickets', cedulas: 'Cédulas creadas', entorno: 'Reportes de entorno (/entorno)', casino: 'Casino (solo aquí se juega)',
};
const ROLES = {
  admin: 'Administrador', staff: 'Staff', policia: 'Policía / autoridades', verificado: 'Verificado', no_verificado: 'No verificado (al entrar)',
  arrestado: 'Arrestado', autorol: 'Rol automático al entrar', apertura: 'Rol a mencionar en aperturas', ciudadano: 'Ciudadano (se da al crear la cédula)',
};
const choices = (o) => Object.entries(o).map(([value, name]) => ({ name, value }));

const data = new SlashCommandBuilder().setName('config').setDescription('⚙️ Configura el bot (solo administradores)')
  .addSubcommand((s) => s.setName('canal').setDescription('Asignar un canal').addStringOption((o) => o.setName('tipo').setDescription('Para qué es').setRequired(true).addChoices(...choices(CANALES)))
    .addChannelOption((o) => o.setName('canal').setDescription('Canal').addChannelTypes(ChannelType.GuildText).setRequired(true)))
  .addSubcommand((s) => s.setName('rol').setDescription('Asignar un rol').addStringOption((o) => o.setName('tipo').setDescription('Para qué es').setRequired(true).addChoices(...choices(ROLES)))
    .addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true)))
  .addSubcommand((s) => s.setName('categoria').setDescription('Categoría donde se crean los tickets').addChannelOption((o) => o.setName('categoria').setDescription('Categoría').addChannelTypes(ChannelType.GuildCategory).setRequired(true)))
  .addSubcommand((s) => s.setName('mensaje').setDescription('Mensaje de bienvenida ({user} {server} {count})').addStringOption((o) => o.setName('texto').setDescription('Texto').setRequired(true).setMaxLength(1000)))
  .addSubcommand((s) => s.setName('casino').setDescription('Apuesta máxima del casino').addIntegerOption((o) => o.setName('maximo').setDescription('Monto máximo').setMinValue(100).setRequired(true)))
  .addSubcommand((s) => s.setName('ia').setDescription('Configurar la IA de los tickets')
    .addBooleanOption((o) => o.setName('activar').setDescription('Activar o desactivar').setRequired(true))
    .addStringOption((o) => o.setName('info').setDescription('Reglas / info del servidor para que la IA responda mejor').setMaxLength(3000)))
  .addSubcommand((s) => s.setName('facciones').setDescription('Facciones legales que reciben ping en los delitos de /entorno')
    .addStringOption((o) => o.setName('accion').setDescription('Qué hacer').setRequired(true).addChoices({ name: 'Agregar', value: 'add' }, { name: 'Quitar', value: 'del' }, { name: 'Ver lista', value: 'ver' }))
    .addRoleOption((o) => o.setName('rol').setDescription('Rol de la facción (policía, ejército...)')))
  .addSubcommand((s) => s.setName('cedula').setDescription('Ciudad de expedición de las cédulas').addStringOption((o) => o.setName('ciudad').setDescription('Ej: Bogotá D.C.').setRequired(true).setMaxLength(40)))
  .addSubcommand((s) => s.setName('apertura').setDescription('Personaliza la votación de apertura')
    .addStringOption((o) => o.setName('banner').setDescription('URL de la imagen del banner'))
    .addStringOption((o) => o.setName('normativa').setDescription('URL del botón Normativa (link a las reglas)'))
    .addStringOption((o) => o.setName('comunidad').setDescription('Nombre de la comunidad (ej: Bogota Community RP)').setMaxLength(60))
    .addStringOption((o) => o.setName('decoracion').setDescription('Emojis a los lados del título (ej: 🎃🪦)').setMaxLength(12)))
  .addSubcommand((s) => s.setName('bienvenida').setDescription('Imagen (banner) del mensaje de bienvenida')
    .addStringOption((o) => o.setName('banner').setDescription('URL de la imagen (escribe "quitar" para borrarla)').setRequired(true)))
  .addSubcommand((s) => s.setName('ver').setDescription('Ver la configuración actual'));

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const g = i.guild.id, sub = i.options.getSubcommand();
  if (sub === 'canal') { const t = i.options.getString('tipo'), c = i.options.getChannel('canal'); cfg.set(g, 'canal_' + t, c.id); return i.reply({ embeds: [emb(C.ok, '✅  Canal configurado', `> **${CANALES[t]}**\n> ➜ ${c}`)], flags: EPH }); }
  if (sub === 'rol') { const t = i.options.getString('tipo'), r = i.options.getRole('rol'); cfg.set(g, 'rol_' + t, r.id); return i.reply({ embeds: [emb(C.ok, '✅  Rol configurado', `> **${ROLES[t]}**\n> ➜ ${r}`)], flags: EPH, allowedMentions: { parse: [] } }); }
  if (sub === 'categoria') { const c = i.options.getChannel('categoria'); cfg.set(g, 'categoria_tickets', c.id); return i.reply({ embeds: [emb(C.ok, '✅  Categoría de tickets', `> Los tickets nuevos se crearán en **${c}**`)], flags: EPH }); }
  if (sub === 'mensaje') { cfg.set(g, 'mensaje_bienvenida', i.options.getString('texto')); return R.ok(i, '✅ Mensaje de bienvenida guardado.'); }
  if (sub === 'casino') { cfg.set(g, 'casino_max', i.options.getInteger('maximo')); return R.ok(i, '✅ Apuesta máxima actualizada.'); }
  if (sub === 'ia') {
    cfg.set(g, 'ia_activa', i.options.getBoolean('activar') ? '1' : '0');
    const info = i.options.getString('info'); if (info) cfg.set(g, 'ia_prompt', info);
    const aviso = require('../lib/llm').hayClaves() ? '' : '\n⚠️ Falta `GROQ_API_KEY` en el `.env`; sin ella la IA no responde.';
    return R.ok(i, `✅ IA de tickets: **${i.options.getBoolean('activar') ? 'activada' : 'desactivada'}**.${aviso}`);
  }
  if (sub === 'facciones') {
    const l = new Set((cfg.get(g, 'facciones_legales', '') || '').split(',').filter(Boolean)), acc = i.options.getString('accion'), r = i.options.getRole('rol');
    if (acc !== 'ver') { if (!r) return R.err(i, '❌ Elige el rol de la facción.'); acc === 'add' ? l.add(r.id) : l.delete(r.id); cfg.set(g, 'facciones_legales', [...l].join(',')); }
    return R.embed(i, emb(C.info, '🚔  Facciones legales', [...l].map((x) => `> <@&${x}>`).join('\n') || '> *ninguna (se usará el rol de Policía si existe)*'), { allowedMentions: { parse: [] } });
  }
  if (sub === 'bienvenida') {
    const v = i.options.getString('banner').trim();
    if (v.toLowerCase() === 'quitar') { cfg.del(g, 'bienvenida_banner'); return R.ok(i, 'Banner de bienvenida eliminado.'); }
    if (!/^https?:\/\//i.test(v)) return R.err(i, 'El banner debe ser un link que empiece con `http(s)://`.');
    cfg.set(g, 'bienvenida_banner', v); return R.ok(i, 'Banner de bienvenida guardado. Se verá con el próximo miembro que entre.');
  }
  if (sub === 'cedula') { cfg.set(g, 'cedula_ciudad', i.options.getString('ciudad')); return R.ok(i, '✅ Ciudad de expedición actualizada.'); }
  if (sub === 'apertura') {
    const set = [];
    for (const [opt, key] of [['banner', 'ap_banner'], ['normativa', 'ap_normativa'], ['comunidad', 'ap_nombre'], ['decoracion', 'ap_deco']]) {
      const v = i.options.getString(opt); if (!v) continue;
      if ((opt === 'banner' || opt === 'normativa') && !/^https?:\/\//i.test(v)) return R.err(i, `❌ \`${opt}\` debe ser un link que empiece con http(s)://`);
      cfg.set(g, key, v); set.push(opt);
    }
    return set.length ? R.ok(i, `Actualizado: **${set.join(', ')}**. Se verá en la próxima \`/servidor apertura\`.`) : R.info(i, 'No cambiaste nada.');
  }
  const ch = (k) => (cfg.get(g, 'canal_' + k) ? `<#${cfg.get(g, 'canal_' + k)}>` : '`sin configurar`');
  const ro = (k) => (cfg.get(g, 'rol_' + k) ? `<@&${cfg.get(g, 'rol_' + k)}>` : '`sin configurar`');
  const e = emb(C.info, '⚙️  Configuración del bot', '-# Usa `/config canal`, `/config rol` y el resto de subcomandos para cambiar estos valores.').setThumbnail(i.guild.iconURL({ size: 128 }))
    .addFields(
      { name: '📺 Canales', value: Object.entries(CANALES).map(([k, n]) => `${cfg.get(g, 'canal_' + k) ? '🟢' : '🔴'} ${n}: ${ch(k)}`).join('\n').slice(0, 1024) },
      { name: '🎭 Roles', value: Object.entries(ROLES).map(([k, n]) => `${cfg.get(g, 'rol_' + k) ? '🟢' : '🔴'} ${n}: ${ro(k)}`).join('\n').slice(0, 1024) },
      { name: '🎫 Tickets', value: `Categoría: ${cfg.get(g, 'categoria_tickets') ? `<#${cfg.get(g, 'categoria_tickets')}>` : '`sin configurar`'}\nIA: ${cfg.get(g, 'ia_activa', '1') === '1' ? '✅ activa' : '❌ apagada'}`, inline: true },
      { name: '🪪 Cédulas', value: `Ciudad: **${cfg.get(g, 'cedula_ciudad', 'Bogotá D.C.')}**`, inline: true },
      { name: '🎰 Casino', value: `Apuesta máx: **$${Number(cfg.get(g, 'casino_max', '50000')).toLocaleString('es-CO')}**`, inline: true });
  return i.reply({ embeds: [e], flags: EPH, allowedMentions: { parse: [] } });
}
module.exports = { data, execute };
