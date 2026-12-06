const pj = require('../lib/pj');
const { SlashCommandBuilder } = require('discord.js');
const { cfg, eco } = require('../db');
const { C, EPH, emb, money, rand, fmtDur, log, tarjeta, kv, R } = require('../utils');

const data = new SlashCommandBuilder().setName('lavar').setDescription('🧼 Lava dinero sucio (riesgo de ser detectado)')
  .addIntegerOption((o) => o.setName('monto').setDescription('Dinero sucio a lavar').setMinValue(1).setRequired(true));

async function execute(i) {
  const g = i.guild.id, u = pj.key(i.guild.id, i.user.id), m = i.options.getInteger('monto'), w = eco.get(g, u);
  const left = w.last_launder + 30 * 60000 - Date.now();
  if (left > 0) return R.warn(i, `⏳ Debes esperar **${fmtDur(left)}** para volver a lavar.`);
  if (w.dirty < m) return R.err(i, `No tienes tanto dinero sucio (tienes ${money(w.dirty)}).`);

  eco.setTime(g, u, 'last_launder', Date.now());
  eco.add(g, u, 'dirty', -m);
  if (Math.random() < 0.2) { // 20% de ser detectado
    const ch = cfg.get(g, 'canal_alertas'), pol = cfg.get(g, 'rol_policia');
    if (ch) i.guild.channels.cache.get(ch)?.send({ content: pol ? `<@&${pol}>` : undefined, embeds: [tarjeta(C.err, '🚨', 'Movimiento financiero sospechoso', 'Se detectó una posible operación de **lavado de dinero** en un negocio de la ciudad.\n-# Investiguen.')] }).catch(() => {});
    log(i.guild, 'logs', emb(C.warn, '🕶️ Lavado detectado', `${i.user} perdió ${money(m)} sucios al ser detectado.`));
    return i.reply({ embeds: [tarjeta(C.err, '🚨', '¡Te descubrieron!', `La operación falló y perdiste los **${money(m)}**.\n-# Las autoridades fueron alertadas.`)], flags: EPH });
  }
  const comision = rand(20, 35), limpio = Math.floor(m * (1 - comision / 100));
  eco.add(g, u, 'cash', limpio);
  return i.reply({ embeds: [tarjeta(C.ok, '🧼', 'Dinero lavado', kv([['Lavado', money(m)], ['Comisión', `${comision}%`], ['Recibes', `**${money(limpio)}** en efectivo limpio`]]))], flags: EPH });
}
module.exports = { data, execute };
