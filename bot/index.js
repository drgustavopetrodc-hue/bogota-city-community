const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { Client, GatewayIntentBits: G, Partials, Collection, REST, Routes, MessageFlags, Events } = require('discord.js');
const log = require('./lib/log');
const { publishStatusAnnouncement } = require('./lib/status-announcements');
const { setMarca, R } = require('./utils');

if (!process.env.TOKEN) { log.error('❌ Falta TOKEN en el archivo .env'); process.exit(78); }

const client = new Client({
  intents: [G.Guilds, G.GuildMembers, G.GuildMessages, G.MessageContent, G.GuildModeration],
  partials: [Partials.GuildMember],
  // por defecto NADIE puede hacer pings masivos (@everyone) a través del bot; los comandos que lo necesitan lo piden explícitamente
  allowedMentions: { parse: ['users', 'roles'], repliedUser: false },
});
client.commands = new Collection();
client.components = new Collection();

const dir = path.join(__dirname, 'commands');
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
  try {
    const m = require(path.join(dir, f));
    if (!m.data) continue;
    client.commands.set(m.data.name, m);
    for (const [k, fn] of Object.entries(m.components || {})) client.components.set(k, fn);
  } catch (e) { log.error(`No se pudo cargar commands/${f}`, e); }
}
require('./events')(client);

async function anunciarEstado(status) {
  try {
    const result = await publishStatusAnnouncement(client, status);
    if (!result.updateFound) {
      log.warn(`El aviso de ${status} no incluyó el resumen de actualizaciones: ${result.updateError?.message || 'no hay un anuncio reciente en el canal fuente.'}`);
    }
    if (!result.pinged) {
      log.warn(`El aviso de ${status} se publicó sin @here; el bot no tiene permiso para mencionar a todos.`);
    }
  } catch (error) {
    log.warn(`No se pudo publicar el aviso de ${status}: ${error.message}`);
  }
}

client.once(Events.ClientReady, async () => {
  setMarca(client);
  // el nombre real de la cuenta del bot en Discord (Discord limita los cambios de nombre a ~2 por hora; si falla, se reintenta al próximo arranque)
  const nombreBot = process.env.BOT_NOMBRE || 'Bogota Community RP';
  if (client.user.username !== nombreBot) client.user.setUsername(nombreBot).then(() => log.info(`Nombre del bot cambiado a ${nombreBot}`)).catch((e) => log.warn('No pude cambiar el nombre del bot (¿límite de cambios por hora?):', e.message));
  log.info(`✅ Bogota Community RP conectado como ${client.user.tag} · ${client.commands.size} comandos`);
  const servidores = client.guilds.cache.map((g) => `${g.name} (${g.id})`);
  log.info(`📌 El bot está en ${servidores.length} servidor(es): ${servidores.join(' | ') || 'ninguno'}`);
  const sharedGuildId = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  if (process.env.DISCORD_GUILD_ID && process.env.GUILD_ID &&
      process.env.DISCORD_GUILD_ID !== process.env.GUILD_ID) {
    log.warn('⚠️ DISCORD_GUILD_ID y GUILD_ID son distintos; ambos deben tener el ID del mismo servidor.');
  }
  if (sharedGuildId && !client.guilds.cache.has(sharedGuildId)) {
    log.warn(`⚠️ El servidor compartido (${sharedGuildId}) no coincide con ningún servidor donde está el bot. Revisa DISCORD_GUILD_ID y GUILD_ID.`);
  }
  const body = [...client.commands.values()].map((c) => c.data.toJSON());
  const rest = new REST().setToken(process.env.TOKEN);
  const gid = /^\d{17,20}$/.test(process.env.GUILD_ID || '') ? process.env.GUILD_ID : null;   // el texto de ejemplo (id_de_tu_servidor) se ignora
  if (process.env.GUILD_ID && !gid) log.info('GUILD_ID del .env no es un ID válido (¿dejaste el texto de ejemplo?): se ignora y los comandos se registran de forma global para todos tus servidores.');
  if (gid && !client.guilds.cache.has(gid)) log.warn(`⚠️ GUILD_ID (${gid}) no coincide con ningún servidor donde está el bot. Usa uno de los IDs de arriba o borra GUILD_ID.`);
  if (gid) {
    try {
      await rest.put(Routes.applicationGuildCommands(client.user.id, gid), { body });
      log.info('✅ Comandos registrados en el servidor');
      await anunciarEstado('startup');
      return;
    }
    catch (e) { log.error(`No pude registrar en GUILD_ID (${e.code || e.message}). Reinvita el bot con el scope applications.commands. Intento registro GLOBAL...`); }
  }
  try { await rest.put(Routes.applicationCommands(client.user.id), { body }); log.info('✅ Comandos registrados de forma global (pueden tardar unos minutos en aparecer)'); }
  catch (e) { log.error('Error registrando comandos', e); }
  await anunciarEstado('startup');
});

const ultimo = new Map(); // anti-spam de comandos por usuario
client.on(Events.InteractionCreate, async (i) => {
  try {
    if (!i.guild) return;
    if (i.isChatInputCommand()) {
      const ahora = Date.now();
      if (ahora - (ultimo.get(i.user.id) || 0) < 1200) return R.warn(i, '⏳ Más despacio, parce. Espera un momentico entre comandos.');
      ultimo.set(i.user.id, ahora);
      if (ultimo.size > 2000) for (const [k, t] of ultimo) if (ahora - t > 60000) ultimo.delete(k);
      await client.commands.get(i.commandName)?.execute(i);
    } else if (i.isAutocomplete()) {
      await client.commands.get(i.commandName)?.autocomplete?.(i);
      return;
    } else if (i.isButton() || i.isModalSubmit() || i.isStringSelectMenu()) await client.components.get(i.customId.split(':')[0])?.(i);
  } catch (e) {
    if (i.isAutocomplete?.()) return i.respond([]).catch(() => {});
    log.error(`Error en ${i.commandName || i.customId}`, e);
    R.err(i, 'Ocurrió un error ejecutando esto. Avisa al staff.').catch(() => {});
  }
});

client.on(Events.Error, (e) => log.error('Discord error', e));
client.on(Events.Warn, (m) => log.warn('Discord warn', m));
client.on(Events.ShardError, (e) => log.error('Shard error', e));
client.on(Events.ShardDisconnect, (ev, id) => log.warn(`Shard ${id} desconectado (${ev.code}); discord.js reconecta solo`));
process.on('unhandledRejection', (e) => log.error('unhandledRejection', e));
process.on('uncaughtException', (e) => log.error('uncaughtException', e));

let cerrando = false;
async function cerrarPorSenal(signal) {
  if (cerrando) return;
  cerrando = true;
  log.info(`Recibida señal ${signal}; anunciando el reinicio antes de cerrar.`);
  await anunciarEstado('restart');
  client.destroy();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    cerrarPorSenal(signal).catch((error) => {
      log.error(`Error al cerrar el bot por ${signal}`, error);
      client.destroy();
      process.exit(1);
    });
  });
}

client.login(process.env.TOKEN).catch((e) => {
  log.error('No se pudo iniciar sesión', e);
  process.exit(/token/i.test(String(e.code || e.message)) ? 78 : 1);
});
