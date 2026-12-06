const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const { cfg } = require('../db');
const { esPolicia } = require('../permisos');
const { C, emb, canal, R } = require('../utils');

const TIPOS = { robo: '💰 Robo', persecucion: '🚓 Persecución', disparos: '🔫 Disparos', incendio: '🔥 Incendio', medica: '🚑 Emergencia médica', accidente: '💥 Accidente', otro: '📢 Otro' };

const data = new SlashCommandBuilder().setName('alerta').setDescription('🚨 Envía una alerta a las autoridades')
  .addStringOption((o) => o.setName('tipo').setDescription('Tipo de emergencia').setRequired(true).addChoices(...Object.entries(TIPOS).map(([value, name]) => ({ name, value }))))
  .addStringOption((o) => o.setName('ubicacion').setDescription('Dónde ocurre').setRequired(true).setMaxLength(100))
  .addStringOption((o) => o.setName('descripcion').setDescription('Qué está pasando').setRequired(true).setMaxLength(500));

async function execute(i) {
  const ch = await canal(i.guild, 'alertas');
  if (!ch) return R.warn(i, '⚠️ Configura el canal con `/config canal tipo:Alertas policiales`.');
  const pol = cfg.get(i.guild.id, 'rol_policia');
  const e = emb(C.err, `🚨  ALERTA · ${TIPOS[i.options.getString('tipo')]}`, `>>> ${i.options.getString('descripcion')}`).setThumbnail(i.user.displayAvatarURL({ size: 128 }))
    .addFields({ name: '📍 Ubicación', value: i.options.getString('ubicacion'), inline: true }, { name: '👤 Reportó', value: `${i.user}`, inline: true }, { name: '📊 Estado', value: '🔴 Sin atender', inline: true });
  const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('al:atender').setLabel('Atender').setEmoji('🚔').setStyle(ButtonStyle.Success));
  await ch.send({ content: pol ? `<@&${pol}>` : undefined, embeds: [e], components: [row] });
  return R.ok(i, `✅ Alerta enviada a ${ch}.`);
}
const components = {
  async al(i) {
    if (!esPolicia(i.member)) return R.deny(i, '⛔ Solo autoridades.');
    const e = EmbedBuilder.from(i.message.embeds[0]).setColor(C.ok);
    const campos = e.data.fields.map((f) => (f.name.endsWith('Estado') ? { name: '📊 Estado', value: `🟢 Atendida por ${i.user}`, inline: true } : f));
    await i.update({ embeds: [e.setFields(campos)], components: [] });
  },
};
module.exports = { data, execute, components };
