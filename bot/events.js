const { Events } = require('discord.js');
const { db, cfg } = require('./db');
const { esStaff } = require('./permisos');
const { C, emb, tarjeta, log, aplicarEstado, dm, dmEmbed, enlace } = require('./utils');
const iaMod = require('./lib/ia');
const intake = require('./lib/intake');
const backup = require('./lib/backup');
const logger = require('./lib/log');
const seg = require('./lib/seguridad');   // anti-nuke, anti-raid, anti-bots, anti-spam, anti-toxicidad (+ restauración)

// DM a quien el staff etiqueta dentro de su ticket/soporte ("cada vez que los llaman")
const dmCool = new Map();
function avisarLlamados(msg) {
  try {
    if (!msg.mentions.users.size || !msg.member || !esStaff(msg.member)) return;
    const t = db.prepare("SELECT user FROM tickets WHERE channel=? AND status!='closed'").get(msg.channel.id);
    if (!t) return;
    const permitidos = new Set([t.user, ...db.prepare('SELECT user FROM ticket_miembros WHERE channel=?').all(msg.channel.id).map((x) => x.user)]);
    for (const u of msg.mentions.users.values()) {
      const k = msg.channel.id + u.id;
      if (u.bot || u.id === msg.author.id || !permitidos.has(u.id) || Date.now() - (dmCool.get(k) || 0) < 45000) continue;
      dmCool.set(k, Date.now());
      dm(u, dmEmbed(msg.guild, C.warn, '📣  Te están llamando en tu soporte', `**${msg.member.displayName}** te mencionó:\n>>> ${(msg.content || '').slice(0, 300)}\n\n[➜ Ir al soporte](${enlace(msg.guild, msg.channel.id)})`));
    }
  } catch (e) { logger.error('avisarLlamados', e); }
}

module.exports = (client) => {
  seg.registrarEventos(client);      // auditoría en tiempo real, copias de canales/roles y arranque de la seguridad

  // ---------- Listo: restaurar estado + liberar arrestos vencidos ----------
  client.once(Events.ClientReady, async () => {
    backup.iniciar();
    require('./lib/llm').calentar();
    setTimeout(() => iaMod.verificarInicio(client), 6000);
    for (const g of client.guilds.cache.values()) await aplicarEstado(client, g);
    setInterval(async () => {
      const vencidos = db.prepare('SELECT * FROM arrests WHERE active=1 AND until<=?').all(Date.now());
      for (const a of vencidos) {
        db.prepare('UPDATE arrests SET active=0 WHERE id=?').run(a.id);
        const g = client.guilds.cache.get(a.guild); if (!g) continue;
        const rol = cfg.get(g.id, 'rol_arrestado');
        const m = await g.members.fetch(a.user).catch(() => null);
        if (m && rol) m.roles.remove(rol).catch(() => {});
        if (m) dm(m, dmEmbed(g, C.ok, '🔓  Cumpliste tu arresto', `Quedaste en libertad. ¡Pórtate bien! 😉\n-# Arresto #${a.id}`));
        log(g, 'logs', tarjeta(C.ok, '🔓', 'Arresto cumplido', `<@${a.user}> fue liberado automáticamente.\n-# Arresto #${a.id}`), { allowedMentions: { parse: [] } });
      }
    }, 30000);
  });

  // Si borran un canal de ticket a mano, se marca como cerrado
  client.on(Events.ChannelDelete, (c) => { try { const tv = db.prepare('SELECT vc FROM tickets WHERE channel=?').get(c.id); if (tv?.vc) c.guild?.channels.cache.get(tv.vc)?.delete().catch(() => {}); db.prepare("UPDATE tickets SET status='closed' WHERE channel=?").run(c.id); intake.olvidar(c.id); } catch { /* nada */ } });

  // ---------- Bienvenidas ----------
  client.on(Events.GuildMemberAdd, async (m) => {
    if (await seg.alEntrar(m)) return;      // raid / cuenta sospechosa: ya fue expulsado, sin bienvenida
    const g = m.guild;
    const noVer = cfg.get(g.id, 'rol_no_verificado'), auto = cfg.get(g.id, 'rol_autorol');
    for (const r of [noVer, auto]) if (r) m.roles.add(r).catch(() => {});
    const id = cfg.get(g.id, 'canal_bienvenidas');
    const ch = id && (g.channels.cache.get(id) || (await g.channels.fetch(id).catch(() => null)));
    if (!ch) return;
    const txt = (cfg.get(g.id, 'mensaje_bienvenida') || 'Bienvenido/a {user} a **{server}**. Eres el miembro #{count}. ¡Verifícate para acceder al servidor!')
      .replaceAll('{user}', `${m}`).replaceAll('{server}', g.name).replaceAll('{count}', g.memberCount);
    const e = emb(C.brand, '👋  ¡Bienvenido/a!', `## ${m.displayName}\n${txt}`).setThumbnail(m.displayAvatarURL({ size: 256 }))
      .addFields({ name: '👥 Miembro', value: `\`#${g.memberCount}\``, inline: true }, { name: '📅 Cuenta creada', value: `<t:${Math.floor(m.user.createdTimestamp / 1000)}:R>`, inline: true })
      .setFooter({ text: g.name, iconURL: g.iconURL() || undefined });
    const banner = cfg.get(g.id, 'bienvenida_banner'); if (banner) e.setImage(banner);
    ch.send({ content: `${m}`, embeds: [e], allowedMentions: { users: [m.id] } }).catch(() => {});
  });

  // ---------- Mensajes: seguridad (spam, links, estafas, toxicidad, bots/webhooks) + IA + tickets ----------
  client.on(Events.MessageCreate, async (msg) => {
    if (!msg.guild) return;
    try {
      if (msg.webhookId || msg.author.bot) return void (await seg.mensaje(msg));     // bots y webhooks que spamean
      if (/^\.pj2(\s|$)/i.test(msg.content)) return require('./commands/pj2').prefijo(msg).catch((e) => logger.error('pj2.prefijo', e));   // .pj2 = código de Personaje 2 (solo admins)
      if (await seg.mensaje(msg)) return;                                           // el mensaje infractor ya fue borrado/sancionado
    } catch (e) { logger.error('seguridad.mensaje', e); }
    iaMod.manejarMensaje(msg).catch((e) => logger.error('ia.manejarMensaje', e));
    intake.onMessage(msg).catch((e) => logger.error('intake.onMessage', e));
    avisarLlamados(msg);
  });
};
