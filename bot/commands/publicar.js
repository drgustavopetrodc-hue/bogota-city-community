const { SlashCommandBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } = require('discord.js');
const { esStaff } = require('../permisos');
const { C, emb, canal, R } = require('../utils');

const TIPOS = { anuncio: { n: '📢 Anuncio', staff: true, color: C.gold }, noticia: { n: '📰 Noticia', staff: true, color: C.info }, social: { n: '📱 Red social', staff: false, color: C.neon } };

const data = new SlashCommandBuilder().setName('publicar').setDescription('📢 Crea una publicación')
  .addStringOption((o) => o.setName('tipo').setDescription('Tipo').setRequired(true).addChoices(...Object.entries(TIPOS).map(([value, v]) => ({ name: v.n + (v.staff ? ' (staff)' : ''), value }))));

const campo = (id, label, style, req, max) => new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(id).setLabel(label).setStyle(style).setRequired(req).setMaxLength(max));

async function execute(i) {
  const t = i.options.getString('tipo');
  if (TIPOS[t].staff && !esStaff(i.member)) return R.deny(i, '⛔ Solo el staff puede publicar eso.');
  return i.showModal(new ModalBuilder().setCustomId(`pubmodal:${t}`).setTitle(TIPOS[t].n).addComponents(
    campo('titulo', 'Título', TextInputStyle.Short, t !== 'social', 100),
    campo('contenido', 'Contenido', TextInputStyle.Paragraph, true, 1500),
    campo('imagen', 'URL de imagen (opcional)', TextInputStyle.Short, false, 300)));
}

const components = {
  async pubmodal(i) {
    const t = i.customId.split(':')[1], tipo = TIPOS[t];
    if (!tipo || (tipo.staff && !esStaff(i.member))) return R.deny(i, '⛔ No permitido.');
    const ch = (t === 'social' && (await canal(i.guild, 'social'))) || (await canal(i.guild, 'publicaciones'));
    if (!ch) return R.warn(i, '⚠️ Configura el canal con `/config canal tipo:Publicaciones`.');
    const titulo = i.fields.getTextInputValue('titulo'), img = i.fields.getTextInputValue('imagen');
    const e = emb(tipo.color, titulo ? `${tipo.n}  ·  ${titulo}` : tipo.n, i.fields.getTextInputValue('contenido'));
    if (t === 'social') e.setAuthor({ name: `@${i.user.username}`, iconURL: i.user.displayAvatarURL() });
    else e.setFooter({ text: `Publicado por ${i.user.username}`, iconURL: i.user.displayAvatarURL() }).setThumbnail(i.guild.iconURL({ size: 128 }));
    if (/^https?:\/\//i.test(img)) e.setImage(img);
    const m = await ch.send({ embeds: [e] });
    if (t === 'social') { await m.react('❤️').catch(() => {}); await m.react('🔁').catch(() => {}); }
    return R.ok(i, `✅ Publicado en ${ch}.`);
  },
};
module.exports = { data, execute, components };
