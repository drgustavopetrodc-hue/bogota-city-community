const { SlashCommandBuilder, AttachmentBuilder } = require('discord.js');
const fs = require('fs');
const { db } = require('../db');
const { esAdmin } = require('../permisos');
const { C, EPH, emb, fmtDur, R } = require('../utils');
const llm = require('../lib/llm');
const backup = require('../lib/backup');
const ced = require('../lib/cedula');
const log = require('../lib/log');

const data = new SlashCommandBuilder().setName('sistema').setDescription('🩺 Estado y mantenimiento del bot (admins)')
  .addSubcommand((s) => s.setName('estado').setDescription('Salud del bot: ping, IA, base de datos, copias'))
  .addSubcommand((s) => s.setName('ia-test').setDescription('Prueba cada llave/modelo de Groq'))
  .addSubcommand((s) => s.setName('backup').setDescription('Crea y descarga una copia de la base de datos'))
  .addSubcommand((s) => s.setName('reiniciar').setDescription('Reinicia el bot'));

const hace = (t) => (t ? `hace ${fmtDur(Date.now() - t)}` : 'nunca');
async function execute(i) {
  if (!esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  const sub = i.options.getSubcommand();
  if (sub === 'estado') {
    const ia = llm.estado(), b = backup.archivos()[0];
    const dbSize = (() => { try { return (fs.statSync(require('path').join(__dirname, '..', 'data', 'bot.db')).size / 1024).toFixed(0); } catch { return '?'; } })();
    const ping = i.client.ws.ping, sano = ia.claves && ia.stats.ultimoOk;
    const e = emb(ping < 250 ? C.ok : C.warn, '🩺  Estado de Bogota Community RP', `${ping < 250 ? '🟢 **Todo en orden**' : '🟡 **Latencia alta**'}\n-# ${i.client.guilds.cache.size} servidor(es) · ${i.client.commands.size} comandos`).setThumbnail(i.client.user.displayAvatarURL({ size: 256 })).addFields(
      { name: '🏓 Ping', value: `\`${ping} ms\``, inline: true }, { name: '⏱️ Encendido', value: `\`${fmtDur(process.uptime() * 1000)}\``, inline: true },
      { name: '🧠 Memoria', value: `\`${(process.memoryUsage().rss / 1048576).toFixed(0)} MB\``, inline: true },
      { name: `${ia.hayIA ? (sano ? '🟢' : '🟡') : '🔴'} IA (Groq)`, value: ia.hayIA ? `${ia.claves} llave(s) · modelos: ${ia.modelos.join(', ')}\nOK: **${ia.stats.ok}** · fallos: **${ia.stats.fallos}** · en pausa: **${ia.enFrio}**\n⚡ Velocidad media: ${ia.latenciaMs ? `${ia.latenciaMs} ms` : 'sin datos'} · Último acierto: ${hace(ia.stats.ultimoOk)}${ia.stats.ultimoModelo ? `\n🧩 Modelo en uso: \`${ia.stats.ultimoModelo}\`` : ''}${ia.stats.ultimoError ? `\n⚠️ Último error: ${ia.stats.ultimoError.slice(0, 200)}` : ''}` : '❌ Falta `GROQ_API_KEY` (los tickets usan la base de conocimiento y preguntas escritas)' },
      { name: '📚 Conocimiento', value: `${require('../lib/saber').resumen().fragmentos} fragmentos en \`knowledge/\`\n${(() => { const d = require('../lib/saber').resumenDocs(i.guild.id); return `${d.documentos} documento(s) aprendido(s)`; })()}`, inline: true },
      { name: '🪪 Cédulas (imagen)', value: ced.disponible() ? '🟢 Motor listo' : '🔴 Sin canvas (solo embed)', inline: true },
      { name: '💾 Base de datos', value: `\`${dbSize} KB\``, inline: true }, { name: '🗄️ Último backup', value: b ? hace(b.t) : 'ninguno', inline: true },
      { name: '⚙️ Supervisor', value: process.env.SUPERVISOR ? '🟢 Activo (se reinicia solo)' : '🟡 Inactivo — usa `node start.js`', inline: true });
    return i.reply({ embeds: [e], flags: EPH });
  }
  if (sub === 'ia-test') {
    await i.deferReply({ flags: EPH });
    if (!llm.hayClaves()) return R.err(i, 'No hay `GROQ_API_KEY` en el `.env`.');
    const r = await llm.probarTodo();
    const lineas = r.map((x) => (x.ok ? `✅ \`${x.modelo}\` · llave ${x.llave} · ${x.ms} ms` : `❌ \`${x.modelo}\` · llave ${x.llave}\n   ${x.error}`));
    const tip = r.some((x) => x.status === 401) ? '\n\n💡 **401** = la llave es inválida. Crea una en console.groq.com/keys y ponla en `GROQ_API_KEY` (puedes poner varias separadas por coma en `GROQ_API_KEYS`).' : r.some((x) => [400, 403, 404].includes(x.status)) ? '\n\n💡 Un modelo marcado ❌ con 400/403/404 fue retirado o está bloqueado en tu cuenta. Revisa console.groq.com/docs/models y ajusta `GROQ_MODELS` / `GROQ_VISION_MODELS`.' : '';
    return i.editReply({ embeds: [emb(r.some((x) => x.ok) ? C.ok : C.err, '🧪  Prueba de IA', `${lineas.join('\n')}${tip}`.slice(0, 4000))] });
  }
  if (sub === 'backup') {
    await i.deferReply({ flags: EPH });
    try {
      const r = backup.hacer(), grande = r.bytes > 24 * 1024 * 1024;
      return i.editReply({ embeds: [emb(C.ok, '💾  Copia creada', `> **Archivo:** \`${r.nombre}\`\n> **Tamaño:** ${(r.bytes / 1024).toFixed(0)} KB${grande ? '\n\n⚠️ Es muy grande para enviarla; está en `data/backups`.' : ''}`)], files: grande ? [] : [new AttachmentBuilder(r.ruta, { name: r.nombre })] });
    } catch (e) { log.error('sistema.backup', e); return R.err(i, 'No se pudo crear la copia.'); }
  }
  if (!process.env.SUPERVISOR) return R.warn(i, '⚠️ No hay supervisor: si lo reinicio no volverá a encender solo. Usa `node start.js` como comando de inicio.');
  await R.info(i, '🔄 Reiniciando...');
  setTimeout(() => process.kill(process.pid, 'SIGTERM'), 800);
}
module.exports = { data, execute };
