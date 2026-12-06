const { SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { db, cfg, insertId } = require('../db');
const { esAdmin, esStaff } = require('../permisos');
const { C, emb, canal, R, dm, dmEmbed } = require('../utils');

const lista = (g) => (cfg.get(g, 'roles_solicitables', '') || '').split(',').filter(Boolean);
const data = new SlashCommandBuilder().setName('solicitud-roles').setDescription('🎭 Solicitud de roles')
  .addSubcommand((s) => s.setName('agregar').setDescription('Permitir solicitar un rol').addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true)))
  .addSubcommand((s) => s.setName('quitar').setDescription('Dejar de permitir un rol').addRoleOption((o) => o.setName('rol').setDescription('Rol').setRequired(true)))
  .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel en este canal'));

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const g = i.guild, sub = i.options.getSubcommand(), l = new Set(lista(g.id));
  if (sub === 'agregar' || sub === 'quitar') {
    const r = i.options.getRole('rol'); sub === 'agregar' ? l.add(r.id) : l.delete(r.id);
    cfg.set(g.id, 'roles_solicitables', [...l].join(','));
    return R.embed(i, emb(C.ok, '🎭  Roles solicitables', [...l].map((x) => `> <@&${x}>`).join('\n') || '> *ninguno*'), { allowedMentions: { parse: [] } });
  }
  const roles = [...l].map((id) => g.roles.cache.get(id)).filter(Boolean).slice(0, 25);
  if (!roles.length) return R.warn(i, '⚠️ Primero agrega roles con `/solicitud-roles agregar`.');
  const menu = new StringSelectMenuBuilder().setCustomId('rr:menu').setPlaceholder('Elige el rol que quieres solicitar').addOptions(roles.map((r) => ({ label: r.name.slice(0, 100), value: r.id })));
  await i.channel.send({ embeds: [emb(C.brand, '🎭  SOLICITUD DE ROLES', '### ¿Quieres un rol especial?\nSelecciona el rol en el menú y explica brevemente por qué lo quieres.\n\n> 1️⃣ Elige el rol\n> 2️⃣ Cuéntanos tu motivo\n> 3️⃣ El staff revisará tu solicitud\n\n-# Recibirás un mensaje privado con la respuesta.').setThumbnail(i.guild.iconURL({ size: 256 }))], components: [new ActionRowBuilder().addComponents(menu)] });
  return R.ok(i, '✅ Panel publicado.');
}

const components = {
  async rr(i) {
    if (i.isStringSelectMenu()) {
      const id = i.values[0];
      if (i.member.roles.cache.has(id)) return R.ok(i, '✅ Ya tienes ese rol.');
      return i.showModal(new ModalBuilder().setCustomId(`rrmodal:${id}`).setTitle('Solicitud de rol').addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('motivo').setLabel('¿Por qué lo solicitas?').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(500))));
    }
    const [, accion, id] = i.customId.split(':');
    if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
    const r = db.prepare('SELECT * FROM role_requests WHERE id=?').get(id);
    if (!r || r.status !== 'pending') return R.info(i, 'Esta solicitud ya fue procesada.');
    const ok = accion === 'ok', m = await i.guild.members.fetch(r.user).catch(() => null);
    if (ok) {
      if (!m) return R.err(i, '❌ El usuario ya no está en el servidor.');
      const dado = await m.roles.add(r.role).then(() => true).catch(() => false);
      if (!dado) return R.err(i, '❌ No pude dar el rol (el rol del bot debe estar por encima).');
    }
    db.prepare('UPDATE role_requests SET status=? WHERE id=?').run(ok ? 'approved' : 'denied', r.id);
    if (m) dm(m, dmEmbed(i.guild, ok ? C.ok : C.err, ok ? '✅  Rol aprobado' : '❌  Rol denegado', `Tu solicitud del rol **${i.guild.roles.cache.get(r.role)?.name || 'rol'}** fue **${ok ? 'aprobada' : 'denegada'}** por ${i.member.displayName}.`));
    const eb = EmbedBuilder.from(i.message.embeds[0]).setColor(ok ? C.ok : C.err).setFooter({ text: `${ok ? 'Aprobada' : 'Denegada'} por ${i.user.username}`, iconURL: i.user.displayAvatarURL() });
    eb.setFields(eb.data.fields.map((f) => (f.name.endsWith('Estado') ? { name: '📊 Estado', value: ok ? '🟢 Aprobada' : '🔴 Denegada', inline: true } : f)));
    return i.update({ embeds: [eb], components: [] });
  },
  async rrmodal(i) {
    const roleId = i.customId.split(':')[1], ch = await canal(i.guild, 'solicitudes');
    if (!ch) return R.warn(i, '⚠️ El staff aún no configuró el canal de solicitudes.');
    const motivo = i.fields.getTextInputValue('motivo');
    const id = insertId(db.prepare('INSERT INTO role_requests(guild,user,role,motivo,date) VALUES(?,?,?,?,?)').run(i.guild.id, i.user.id, roleId, motivo, Date.now()));
    const e = emb(C.warn, `🎭  Solicitud de rol #${id}`, null).setThumbnail(i.user.displayAvatarURL({ size: 256 }))
      .addFields({ name: '👤 Usuario', value: `${i.user}`, inline: true }, { name: '🏷️ Rol', value: `<@&${roleId}>`, inline: true }, { name: '📊 Estado', value: '🟡 Pendiente', inline: true }, { name: '📝 Motivo', value: `>>> ${motivo}` });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`rr:ok:${id}`).setLabel('Aprobar').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`rr:no:${id}`).setLabel('Denegar').setEmoji('❌').setStyle(ButtonStyle.Danger));
    await ch.send({ embeds: [e], components: [row] });
    return R.ok(i, '✅ Solicitud enviada al staff.');
  },
};
module.exports = { data, execute, components };
