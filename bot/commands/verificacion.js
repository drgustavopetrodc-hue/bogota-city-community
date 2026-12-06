const { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { db, cfg, insertId } = require('../db');
const { esAdmin, esStaff } = require('../permisos');
const { C, emb, canal, R, dm, dmEmbed } = require('../utils');

const data = new SlashCommandBuilder().setName('verificacion').setDescription('✅ Sistema de verificación')
  .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel de verificación en este canal'));

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ver:start').setLabel('Verificarme').setEmoji('✅').setStyle(ButtonStyle.Success));
  await i.channel.send({ embeds: [emb(C.brand, '✅  VERIFICACIÓN', `### Para acceder al servidor debes verificarte\n\n> 1️⃣ Pulsa **Verificarme**\n> 2️⃣ Llena el formulario con tus datos de RP\n> 3️⃣ Espera la revisión del staff\n\n-# 📜 Mientras esperas, lee las reglas del servidor.`).setThumbnail(i.guild.iconURL({ size: 256 })).setFooter({ text: i.guild.name, iconURL: i.guild.iconURL() || undefined })], components: [row] });
  return R.ok(i, '✅ Panel publicado.');
}
const campo = (id, label, style, max, ph) => new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(true).setMaxLength(max).setPlaceholder(ph || ''));

const components = {
  async ver(i) {
    const [, accion, id] = i.customId.split(':');
    if (accion === 'start') {
      const ver = cfg.get(i.guild.id, 'rol_verificado');
      if (ver && i.member.roles.cache.has(ver)) return R.ok(i, '✅ Ya estás verificado.');
      if (db.prepare("SELECT 1 FROM verifs WHERE guild=? AND user=? AND status='pending'").get(i.guild.id, i.user.id)) return R.warn(i, '⏳ Ya tienes una solicitud pendiente.');
      return i.showModal(new ModalBuilder().setCustomId('vermodal').setTitle('Verificación').addComponents(
        campo('nombre', 'Nombre de tu personaje (RP)', TextInputStyle.Short, 60, 'Nombre Apellido'),
        campo('edad', 'Tu edad real', TextInputStyle.Short, 3),
        campo('roblox', 'Usuario de Roblox', TextInputStyle.Short, 40),
        campo('motivo', '¿Por qué quieres unirte?', TextInputStyle.Paragraph, 500)));
    }
    // aprobar / denegar
    if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
    const v = db.prepare('SELECT * FROM verifs WHERE id=?').get(id);
    if (!v || v.status !== 'pending') return R.info(i, 'Esta solicitud ya fue procesada.');
    const ok = accion === 'ok';
    db.prepare('UPDATE verifs SET status=? WHERE id=?').run(ok ? 'approved' : 'denied', v.id);
    const m = await i.guild.members.fetch(v.user).catch(() => null);
    if (ok && m) {
      const ver = cfg.get(i.guild.id, 'rol_verificado'), nov = cfg.get(i.guild.id, 'rol_no_verificado');
      if (ver) await m.roles.add(ver).catch(() => {});
      if (nov) await m.roles.remove(nov).catch(() => {});
      await m.setNickname(v.nombre.slice(0, 32)).catch(() => {});
    }
    if (m) dm(m, dmEmbed(i.guild, ok ? C.ok : C.err, ok ? '✅  Verificación aprobada' : '❌  Verificación denegada', ok ? `¡Bienvenido a **${i.guild.name}**! 🎉\nYa puedes acceder al servidor.` : 'Tu solicitud fue rechazada.\n-# Puedes volver a intentarlo revisando bien tus datos.'));
    const e = EmbedBuilder.from(i.message.embeds[0]).setColor(ok ? C.ok : C.err).setFooter({ text: `${ok ? 'Aprobada' : 'Denegada'} por ${i.user.username}`, iconURL: i.user.displayAvatarURL() });
    e.addFields({ name: '📊 Estado', value: ok ? '🟢 Aprobada' : '🔴 Denegada', inline: true });
    return i.update({ embeds: [e], components: [] });
  },
  async vermodal(i) {
    const f = (k) => i.fields.getTextInputValue(k);
    const ch = await canal(i.guild, 'revision_verificacion');
    if (!ch) return R.warn(i, '⚠️ El staff aún no configuró el canal de revisión.');
    const id = insertId(db.prepare('INSERT INTO verifs(guild,user,nombre,edad,roblox,motivo,date) VALUES(?,?,?,?,?,?,?)').run(i.guild.id, i.user.id, f('nombre'), f('edad'), f('roblox'), f('motivo'), Date.now()));
    const e = emb(C.warn, `📝  Solicitud de verificación #${id}`, null).setThumbnail(i.user.displayAvatarURL({ size: 256 }))
      .addFields({ name: '👤 Usuario', value: `${i.user} (\`${i.user.id}\`)` }, { name: '🎭 Personaje', value: f('nombre'), inline: true }, { name: '🎂 Edad', value: f('edad'), inline: true }, { name: '🎮 Roblox', value: f('roblox'), inline: true }, { name: '📝 Motivo', value: `>>> ${f('motivo')}` });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`ver:ok:${id}`).setLabel('Aprobar').setEmoji('✅').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`ver:no:${id}`).setLabel('Denegar').setEmoji('❌').setStyle(ButtonStyle.Danger));
    await ch.send({ embeds: [e], components: [row] });
    return R.ok(i, '✅ Solicitud enviada. El staff la revisará pronto.');
  },
};
module.exports = { data, execute, components };
