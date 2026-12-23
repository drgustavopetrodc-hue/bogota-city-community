const {
  ContainerBuilder,
  MessageFlags,
  PermissionsBitField,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} = require('discord.js');

const STATUS_CHANNEL_ID = process.env.DISCORD_STATUS_CHANNEL_ID || '1581456711166857216';
const UPDATES_CHANNEL_ID = process.env.DISCORD_UPDATES_CHANNEL_ID || '1571736056531783740';

function componentData(component) {
  return typeof component.toJSON === 'function' ? component.toJSON() : component;
}

function textBlocksFromMessage(message) {
  const blocks = [];
  for (const component of message.components ?? []) {
    const data = componentData(component);
    if (data.type === 17) {
      for (const child of data.components ?? []) {
        if (child.type === 10 && typeof child.content === 'string') blocks.push(child.content);
      }
    } else if (data.type === 10 && typeof data.content === 'string') {
      blocks.push(data.content);
    }
  }
  if (!blocks.length && message.content) {
    blocks.push(...message.content.split(/\n{2,}/));
  }
  return blocks;
}

function isGenericTitleBlock(block) {
  const text = block.trim();
  if (!text.startsWith('**') || !text.endsWith('**')) return false;
  const title = text.slice(2, -2).trim();
  return [...title].every((character) => '.-_… \t\r\n'.includes(character));
}

async function latestUpdateBlocks(client) {
  const channel = await client.channels.fetch(UPDATES_CHANNEL_ID);
  if (!channel?.isTextBased() || !channel.messages) {
    throw new Error(`El canal de actualizaciones ${UPDATES_CHANNEL_ID} no permite leer mensajes.`);
  }

  const history = await channel.messages.fetch({ limit: 10 });
  const announcement = history.find((message) => {
    const blocks = textBlocksFromMessage(message);
    return message.author?.id === client.user.id &&
      blocks.some((text) => text.includes('Actualización de Bogotá RP')) &&
      !blocks.some(isGenericTitleBlock);
  });
  if (!announcement) return [];

  return textBlocksFromMessage(announcement)
    .map((block) => block
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter((line) => !line.includes('Actualización de Bogotá RP'))
      .join('\n')
      .trim())
    .filter(Boolean);
}

function withMarkdownLineBreaks(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n/g, '  \n');
}

async function publishStatusAnnouncement(client, status) {
  if (status !== 'startup' && status !== 'restart') {
    throw new Error(`Estado de bot desconocido: ${status}`);
  }

  let updateBlocks = [];
  let updateError = null;
  try {
    updateBlocks = await latestUpdateBlocks(client);
  } catch (error) {
    updateError = error;
  }

  const updateFound = updateBlocks.length > 0;
  if (!updateFound) {
    updateBlocks = [updateError
      ? 'No se pudo leer el resumen de la actualización.'
      : 'No se encontró un resumen reciente de actualizaciones.'];
  }
  if (updateBlocks.length > 4) {
    updateBlocks = [...updateBlocks.slice(0, 3), updateBlocks.slice(3).join('\n\n')];
  }

  const channel = await client.channels.fetch(STATUS_CHANNEL_ID);
  if (!channel?.isTextBased() || typeof channel.send !== 'function') {
    throw new Error(`El canal de estado ${STATUS_CHANNEL_ID} no está disponible para enviar mensajes.`);
  }

  const pingHere = Boolean(
    channel.guild &&
    channel.permissionsFor(client.user)?.has(PermissionsBitField.Flags.MentionEveryone),
  );
  const timestamp = `<t:${Math.floor(Date.now() / 1000)}:F>`;
  const isRestart = status === 'restart';
  const title = isRestart
    ? '🛠️ BOT OFICIAL EN MANTENIMIENTO / REINICIO'
    : '✅ BOT OFICIAL EN FUNCIONAMIENTO';
  const description = isRestart
    ? 'El bot inicia el reinicio para aplicar actualizaciones.'
    : 'El bot inició correctamente y sus comandos están disponibles.';
  const heading = `📢 **BOGOTÁ RP**\n**${title}**${pingHere ? '\n@here' : ''}\n${description}  \n**Hora:** ${timestamp}  \n📦 **Tema de la actualización:**`;
  const container = new ContainerBuilder()
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(withMarkdownLineBreaks(heading)))
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
    );

  for (const [index, block] of updateBlocks.entries()) {
    if (index) {
      container.addSeparatorComponents(
        new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Large),
      );
    }
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(withMarkdownLineBreaks(block)),
    );
  }

  await channel.send({
    components: [container],
    flags: MessageFlags.IsComponentsV2,
    allowedMentions: { parse: pingHere ? ['everyone'] : [] },
  });

  return { pinged: pingHere, updateFound, updateError };
}

module.exports = { publishStatusAnnouncement };
