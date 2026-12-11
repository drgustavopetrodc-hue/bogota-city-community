const { Events } = require('discord.js');
const { randomUUID } = require('crypto');
const { db, cfg } = require('./db');
const { esStaff } = require('./permisos');
const { C, emb, tarjeta, log, aplicarEstado, dm, dmEmbed, enlace } = require('./utils');
const iaMod = require('./lib/ia');
const intake = require('./lib/intake');
const backup = require('./lib/backup');
const logger = require('./lib/log');
const seg = require('./lib/seguridad');   // anti-nuke, anti-raid, anti-bots, anti-spam, anti-toxicidad (+ restauración)
const PERMIT_REMINDER_INTERVAL = 30 * 60 * 1000;
const PERMIT_REMINDER_WINDOW = 24 * 60 * 60 * 1000;
const VEHICLE_PERMIT_PRICE = 1200000;
const warnedPermitDms = new Set();

function programarAvisosPermisos(client, guild) {
  let running = false;
  const revisar = async () => {
    if (running) return;
    running = true;
    try {
      const now = Date.now();
      const duePermits = db.prepare(`SELECT p.id AS permitId, p.tipo, p.validUntil,
        c.id AS citizenId, c.discordId, v.placa, v.marca, v.modelo
        FROM "VehiclePermit" p
        INNER JOIN Vehicle v ON v.id=p.vehicleId
        INNER JOIN Citizen c ON c.id=v.citizenId
        WHERE p.validUntil > ? AND p.validUntil <= ?
        ORDER BY c.discordId, p.validUntil`).all(now, now + PERMIT_REMINDER_WINDOW);
      const createInvoice = db.prepare(`INSERT INTO "VehiclePermitInvoice"
        (id, vehiclePermitId, citizenId, tipo, amount, validUntil, status, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDIENTE', ?)
        ON CONFLICT(vehiclePermitId, validUntil) DO NOTHING`);
      const getInvoice = db.prepare(`SELECT id, status FROM "VehiclePermitInvoice"
        WHERE vehiclePermitId=? AND validUntil=?`);
      const getReminder = db.prepare('SELECT valid_until FROM permit_reminders WHERE permit_id=?');
      const grouped = new Map();

      for (const permit of duePermits) {
        const validUntil = Number(permit.validUntil);
        if (!Number.isFinite(validUntil)) continue;
        createInvoice.run(
          randomUUID(),
          permit.permitId,
          permit.citizenId,
          permit.tipo,
          VEHICLE_PERMIT_PRICE,
          validUntil,
          now,
        );
        const invoice = getInvoice.get(permit.permitId, validUntil);
        if (!invoice || invoice.status !== 'PENDIENTE') continue;
        const reminder = getReminder.get(permit.permitId);
        if (reminder && Number(reminder.valid_until) === validUntil) continue;

        const discordId = permit.discordId.replace(/:2$/, '');
        const permits = grouped.get(discordId) || [];
        permits.push({ ...permit, invoiceId: invoice.id, validUntil });
        grouped.set(discordId, permits);
      }

      const saveReminder = db.prepare(`INSERT INTO permit_reminders (permit_id, valid_until, notified_at)
        VALUES (?, ?, ?)
        ON CONFLICT(permit_id) DO UPDATE SET
          valid_until=excluded.valid_until, notified_at=excluded.notified_at`);

      for (const [discordId, permits] of grouped) {
        const user = await client.users.fetch(discordId).catch(() => null);
        if (!user) {
          if (!warnedPermitDms.has(discordId)) {
            warnedPermitDms.add(discordId);
            logger.warn(`No se pudo enviar la factura de permisos por vencer a Discord ${discordId}.`);
          }
          continue;
        }

        for (let offset = 0; offset < permits.length; offset += 20) {
          const batch = permits.slice(offset, offset + 20);
          const invoice = dmEmbed(
            guild,
            C.warn,
            '🧾 Factura preventiva · permisos por vencer',
            'Estos permisos vencen dentro de las próximas 24 horas. Puedes renovarlos desde el portal, en Ciudadanía → Trámites.',
          ).addFields(
            ...batch.map((permit) => ({
              name: `Factura #${permit.invoiceId.slice(0, 8)} · ${permit.tipo === 'SOAT' ? 'SOAT' : 'Tecnomecánica'} · ${permit.placa}`,
              value: `${permit.marca} ${permit.modelo} · ${permit.discordId.endsWith(':2') ? 'Personaje 2' : 'Personaje 1'}\nVence <t:${Math.floor(permit.validUntil / 1000)}:F>\nValor: $${VEHICLE_PERMIT_PRICE.toLocaleString('es-CO')} COP`,
            })),
            {
              name: 'Total de esta factura',
              value: `$${(batch.length * VEHICLE_PERMIT_PRICE).toLocaleString('es-CO')} COP`,
            },
          );
          if (!(await dm(user, invoice))) {
            if (!warnedPermitDms.has(discordId)) {
              warnedPermitDms.add(discordId);
              logger.warn(`Discord no aceptó la factura de permisos por vencer para ${discordId}; se reintentará.`);
            }
            break;
          }
          for (const permit of batch) {
            saveReminder.run(permit.permitId, permit.validUntil, Date.now());
          }
        }
      }
    } catch (error) {
      logger.error('No se pudieron revisar los permisos vehiculares por vencer:', error);
    } finally {
      running = false;
    }
  };

  void revisar();
  setInterval(() => void revisar(), PERMIT_REMINDER_INTERVAL);
}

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
    const sharedGuildId = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
    const sharedGuild = sharedGuildId && client.guilds.cache.get(sharedGuildId);
    if (sharedGuild) programarAvisosPermisos(client, sharedGuild);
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
