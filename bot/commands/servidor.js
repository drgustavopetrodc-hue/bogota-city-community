const { SlashCommandBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, TextDisplayBuilder, SeparatorBuilder, SeparatorSpacingSize, MessageFlags } = require('discord.js');
const { db, cfg } = require('../db');
const { esStaff } = require('../permisos');
const { C, EPH, canal, fmtDur, tsr, aplicarEstado, R, tarjeta, kv } = require('../utils');
const { ENTORNOS } = require('./ambiente');

const data = new SlashCommandBuilder().setName('servidor').setDescription('🏙️ Votación de apertura, apertura y cierre del servidor de RP')
  .addSubcommand((s) => s.setName('apertura').setDescription('Abre la votación para abrir el servidor')
    .addIntegerOption((o) => o.setName('meta').setDescription('Votos necesarios (por defecto 10)').setMinValue(1).setMaxValue(500))
    .addStringOption((o) => o.setName('hora').setDescription('Ej: 8:00 PM'))
    .addStringOption((o) => o.setName('nota').setDescription('Nota extra').setMaxLength(300)))
  .addSubcommand((s) => s.setName('abrir').setDescription('Abre el servidor y publica el código')
    .addStringOption((o) => o.setName('codigo').setDescription('Código del servidor de ER:LC').setRequired(true)))
  .addSubcommand((s) => s.setName('cerrar').setDescription('Cierra el servidor').addStringOption((o) => o.setName('motivo').setDescription('Motivo')))
  .addSubcommand((s) => s.setName('estado').setDescription('Ver el estado actual'));

const ping = (g) => (cfg.get(g, 'rol_apertura') ? `<@&${cfg.get(g, 'rol_apertura')}>` : '@everyone');
const espejo = (s) => [...new Intl.Segmenter().segment(s)].map((x) => x.segment).reverse().join('');
const barra = (n, meta) => { const p = Math.min(1, n / meta), l = Math.round(p * 10); return `${'▰'.repeat(l)}${'▱'.repeat(10 - l)} ${Math.round(p * 100)}%`; };
const txt = (s) => new TextDisplayBuilder().setContent(s);
const sep = () => new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small);

// Panel de votación estilo "Servidor en Votación" (Components V2)
function panel(g, d, n) {
  const nombre = cfg.get(g.id, 'ap_nombre') || g.name, deco = cfg.get(g.id, 'ap_deco', '🎃🪦');
  const banner = cfg.get(g.id, 'ap_banner'), norm = cfg.get(g.id, 'ap_normativa');
  const lleno = n >= d.meta;
  const c = new ContainerBuilder().setAccentColor(lleno ? C.ok : 0xf5c518);
  if (banner) c.addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(banner)));
  c.addSeparatorComponents(sep())
    .addTextDisplayComponents(txt(
      `## __Servidor en Votación__\n📣 | Anuncio de apertura\n\n${deco} APERTURA - ${nombre.toUpperCase()} ${espejo(deco)}\n\n` +
      `Estimados usuarios de **${nombre}**, les informamos que nuestra comunidad se encuentra en estos momentos en Apertura (Votación) para poder abrir servidor.` +
      `${d.hora ? `\n🕒 **Hora estimada:** ${d.hora}` : ''}${d.nota ? `\n📝 ${d.nota}` : ''}\n\n` +
      `**¿Cómo votar?:** Deben pulsar el botón **Votar** y ya estaría.\n\n**Aclaración:** si votas debes unirte sí o sí.\n\n` +
      `**Votos ${n}**\n${barra(n, d.meta)}${lleno ? '\n✅ **¡Meta alcanzada!**' : ''}`))
    .addSeparatorComponents(sep())
    .addTextDisplayComponents(txt(`## __Información__\n> 👤 **Administrador:** <@${d.admin}>\n> 🔒 **Votos:** ${n}/${d.meta}`))
    .addSeparatorComponents(sep());
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('ap:votar').setLabel(`Votar (${n}/${d.meta})`).setEmoji('🤍').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('ap:votantes').setLabel('Mostrar Votantes').setEmoji('👥').setStyle(ButtonStyle.Secondary));
  if (norm) row.addComponents(new ButtonBuilder().setLabel('Normativa').setEmoji('📜').setStyle(ButtonStyle.Link).setURL(norm));
  return c.addActionRowComponents(row);
}

async function execute(i) {
  const g = i.guild, sub = i.options.getSubcommand();
  if (sub === 'estado') {
    const abierto = cfg.get(g.id, 'estado', 'cerrado') === 'abierto';
    const ent = ENTORNOS[cfg.get(g.id, 'entorno', 'normal')];
    const e = tarjeta(abierto ? C.ok : C.err, abierto ? '🟢' : '🔴', abierto ? 'Servidor ABIERTO' : 'Servidor CERRADO', kv([...(abierto ? [['Abierto', tsr(Number(cfg.get(g.id, 'estado_inicio')))], ['Código', `\`${cfg.get(g.id, 'codigo', '—')}\``]] : []), ['Entorno', `${ent.emoji} ${ent.nombre}`]])).setThumbnail(g.iconURL({ size: 128 }));
    return i.reply({ embeds: [e], flags: EPH });
  }
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const ch = await canal(g, 'apertura');
  if (!ch) return R.warn(i, '⚠️ Configura el canal con `/config canal tipo:Apertura`.');

  if (sub === 'apertura') {
    const d = { meta: i.options.getInteger('meta') || 10, admin: i.user.id, hora: i.options.getString('hora'), nota: i.options.getString('nota'), alcanzada: false };
    await ch.send({ content: ping(g.id), allowedMentions: { parse: ['everyone', 'roles'] } });
    const m = await ch.send({ components: [panel(g, d, 0)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    cfg.set(g.id, 'ap_' + m.id, JSON.stringify(d));
    return R.ok(i, `✅ Votación de apertura publicada en ${ch}.`);
  }
  if (sub === 'abrir') {
    if (cfg.get(g.id, 'estado', 'cerrado') === 'abierto') return R.warn(i, '⚠️ El servidor ya está abierto. Ciérralo primero.');
    const codigo = i.options.getString('codigo');
    cfg.set(g.id, 'estado', 'abierto'); cfg.set(g.id, 'estado_inicio', Date.now()); cfg.set(g.id, 'codigo', codigo);
    const ent = ENTORNOS[cfg.get(g.id, 'entorno', 'normal')];
    await ch.send({ content: ping(g.id), allowedMentions: { parse: ['everyone', 'roles'] }, embeds: [tarjeta(C.ok, '🟢', '¡SERVIDOR ABIERTO!', `## ¡Ya puedes entrar a rolear! 🚗💨\n\n${kv([['Código del servidor', `\`${codigo}\``], ['Entorno', `${ent.emoji} ${ent.nombre}`]])}\n\n-# Recuerda leer las reglas y respetar al staff.`).setThumbnail(g.iconURL({ size: 256 })).setFooter({ text: `Abierto por ${i.user.username}`, iconURL: i.user.displayAvatarURL() })] });
    aplicarEstado(i.client, g);
    return R.ok(i, '✅ Servidor abierto y anunciado.');
  }
  if (cfg.get(g.id, 'estado', 'cerrado') !== 'abierto') return R.warn(i, '⚠️ El servidor ya está cerrado.');
  const dur = Date.now() - Number(cfg.get(g.id, 'estado_inicio', Date.now()));
  cfg.set(g.id, 'estado', 'cerrado'); cfg.del(g.id, 'codigo');
  await ch.send({ embeds: [tarjeta(C.err, '🔴', 'SERVIDOR CERRADO', `## Gracias por rolear con nosotros 💛\n\n${kv([['Duración', fmtDur(dur)], ['Motivo', i.options.getString('motivo')]])}`).setThumbnail(g.iconURL({ size: 256 })).setFooter({ text: `Cerrado por ${i.user.username}`, iconURL: i.user.displayAvatarURL() })] });
  aplicarEstado(i.client, g);
  return R.ok(i, '✅ Servidor cerrado.');
}

const components = {
  async ap(i) {
    const g = i.guild.id, accion = i.customId.split(':')[1], raw = cfg.get(g, 'ap_' + i.message.id);
    if (!raw) return R.warn(i, '⚠️ Esta votación ya no está activa.');
    const d = JSON.parse(raw);
    if (accion === 'votantes') {
      const rows = db.prepare('SELECT user FROM apertura_votes WHERE guild=? AND msg=?').all(g, i.message.id);
      let lista = rows.map((r) => `<@${r.user}>`).join(' ');
      if (lista.length > 1800) lista = lista.slice(0, 1800).replace(/<@\d*$/, '') + ' …';
      return i.reply({ embeds: [tarjeta(C.info, '👥', `Votantes (${rows.length}/${d.meta})`, `${barra(rows.length, d.meta)}\n\n${lista || 'Aún no hay votos.'}`)], flags: EPH, allowedMentions: { parse: [] } });
    }
    const k = [g, i.message.id, i.user.id];
    if (db.prepare('SELECT 1 FROM apertura_votes WHERE guild=? AND msg=? AND user=?').get(...k)) db.prepare('DELETE FROM apertura_votes WHERE guild=? AND msg=? AND user=?').run(...k);
    else db.prepare('INSERT INTO apertura_votes(guild,msg,user) VALUES(?,?,?)').run(...k);
    const n = db.prepare('SELECT COUNT(*) c FROM apertura_votes WHERE guild=? AND msg=?').get(g, i.message.id).c;
    await i.update({ components: [panel(i.guild, d, n)], flags: MessageFlags.IsComponentsV2, allowedMentions: { parse: [] } });
    if (n >= d.meta && !d.alcanzada) {
      d.alcanzada = true; cfg.set(g, 'ap_' + i.message.id, JSON.stringify(d));
      i.channel.send({ content: `<@${d.admin}>`, embeds: [tarjeta(C.ok, '✅', '¡Meta de votos alcanzada!', `Se llegó a **${n}/${d.meta}** votos.\n> <@${d.admin}> ya pueden abrir el servidor con \`/servidor abrir\`.`)], allowedMentions: { users: [d.admin] } }).catch(() => {});
    }
  },
};
module.exports = { data, execute, components, panel };
