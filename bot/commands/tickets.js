const path = require('path');
const { SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, AttachmentBuilder, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, MessageFlags } = require('discord.js');
const { cfg } = require('../db');
const { esAdmin } = require('../permisos');
const { C, R } = require('../utils');
const { INFO, crear, manejarBoton } = require('../lib/tickets');

const BANNER_LOCAL = path.join(__dirname, '..', 'assets', 'ticket-banner.png');
const TITULO = 'Tickets Bogota Community RP';

const data = new SlashCommandBuilder().setName('tickets').setDescription('🎫 Panel de tickets con IA')
  .addSubcommand((s) => s.setName('panel').setDescription('Publica el panel de tickets en este canal')
    .addStringOption((o) => o.setName('titulo').setDescription('Título del panel (ej: Tickets Bogota Community RP)').setMaxLength(80))
    .addStringOption((o) => o.setName('banner').setDescription('URL de la imagen del banner (por defecto usa el banner incluido)'))
    .addBooleanOption((o) => o.setName('restaurar_banner').setDescription('Volver al banner por defecto')));

const txt = (s) => new TextDisplayBuilder().setContent(s);
const sep = (div = true) => new SeparatorBuilder().setDivider(div).setSpacing(SeparatorSpacingSize.Small);

// Panel estilo "Tickets Bogota Community RP": banner + categorías + menú desplegable (Components V2)
function panel(g) {
  const banner = cfg.get(g.id, 'tk_banner') || 'attachment://ticket-banner.png';
  const titulo = cfg.get(g.id, 'tk_titulo') || TITULO;
  const c = new ContainerBuilder().setAccentColor(C.brand)
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)))
    .addSeparatorComponents(sep(false))
    .addTextDisplayComponents(txt(`# 🎫 ${titulo}\nBienvenido a los tickets del servidor, a continuación te mostraré variedad de categorías que puedes elegir:`));
  for (const v of Object.values(INFO)) c.addSeparatorComponents(sep()).addTextDisplayComponents(txt(`### ${v.emoji} | ${v.nombre}\n${v.desc}`));
  c.addSeparatorComponents(sep()).addTextDisplayComponents(txt('-# ⚠️ Recuerda que abrir tickets sin ninguna razón es sancionable'))
    .addActionRowComponents(new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('tkmenu').setPlaceholder('🕸 Ticket 🕸')
      .addOptions(Object.entries(INFO).map(([value, v]) => ({ label: v.nombre, emoji: v.emoji, value })))));
  return { components: [c], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } };
}

async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, 'Solo los administradores pueden publicar el panel.');
  const g = i.guild, banner = i.options.getString('banner'), titulo = i.options.getString('titulo');
  if (banner) {
    if (!/^https?:\/\//i.test(banner)) return R.err(i, 'El banner debe ser un link que empiece con `http(s)://`.');
    cfg.set(g.id, 'tk_banner', banner);
  }
  if (i.options.getBoolean('restaurar_banner')) cfg.del(g.id, 'tk_banner');
  if (titulo) cfg.set(g.id, 'tk_titulo', titulo);
  const p = panel(g);
  if (!cfg.get(g.id, 'tk_banner')) p.files = [new AttachmentBuilder(BANNER_LOCAL, { name: 'ticket-banner.png' })];
  await i.channel.send(p);
  return R.ok(i, 'Panel de tickets publicado.');
}

const components = {
  tk: manejarBoton,
  async tkmenu(i) {
    const tipo = i.values[0], info = INFO[tipo];
    if (!info) return R.err(i, 'Esa categoría ya no existe.');
    const [titulo, ph] = info.modal;
    await i.showModal(new ModalBuilder().setCustomId(`tkmodal:${tipo}`).setTitle(info.nombre.slice(0, 45)).addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('motivo').setLabel(titulo.slice(0, 45)).setPlaceholder(ph.slice(0, 100)).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(800))));
    // reinicia el menú para que se pueda volver a elegir la misma categoría
    i.message.edit({ components: panel(i.guild).components, flags: MessageFlags.IsComponentsV2 }).catch(() => {});
  },
  async tkmodal(i) { return crear(i, i.customId.split(':')[1], i.fields.getTextInputValue('motivo')); },
};
module.exports = { data, execute, components, panel };
