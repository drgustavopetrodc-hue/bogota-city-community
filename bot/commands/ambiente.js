const { SlashCommandBuilder } = require('discord.js');
const { cfg } = require('../db');
const { esStaff } = require('../permisos');
const { C, EPH, canal, R, tarjeta } = require('../utils');

// "Entornos" = estado/ambiente del RP en este momento (reglas especiales)
const ENTORNOS = {
  normal: { emoji: '🟢', nombre: 'Normal', desc: 'Se permite el rol normal con todas las reglas habituales.' },
  peacetime: { emoji: '☮️', nombre: 'Peacetime', desc: 'No se permiten delitos ni persecuciones. Rol tranquilo.' },
  toque: { emoji: '🌙', nombre: 'Toque de queda', desc: 'Prohibido circular civiles fuera de zonas permitidas. Autoridades patrullan.' },
  emergencia: { emoji: '🚨', nombre: 'Estado de emergencia', desc: 'Situación crítica en la ciudad. Obedece a las autoridades.' },
  tormenta: { emoji: '⛈️', nombre: 'Tormenta', desc: 'Clima extremo: rol de visibilidad reducida y accidentes.' },
  evento: { emoji: '🎉', nombre: 'Evento especial', desc: 'Hay un evento en curso. Sigue las indicaciones del staff.' },
};

const data = new SlashCommandBuilder().setName('ambiente').setDescription('🌆 Ambiente actual del RP (peacetime, toque de queda...)')
  .addSubcommand((s) => s.setName('cambiar').setDescription('Cambia el entorno (staff)')
    .addStringOption((o) => o.setName('tipo').setDescription('Entorno').setRequired(true).addChoices(...Object.entries(ENTORNOS).map(([value, v]) => ({ name: `${v.emoji} ${v.nombre}`, value }))))
    .addStringOption((o) => o.setName('detalle').setDescription('Detalle extra').setMaxLength(300)))
  .addSubcommand((s) => s.setName('ver').setDescription('Ver el entorno actual'));

async function execute(i) {
  const g = i.guild;
  if (i.options.getSubcommand() === 'ver') {
    const e = ENTORNOS[cfg.get(g.id, 'entorno', 'normal')], d = cfg.get(g.id, 'entorno_detalle');
    return i.reply({ embeds: [tarjeta(C.info, e.emoji, `Entorno: ${e.nombre}`, `${e.desc}${d ? `\n\n📝 **Detalle:** ${d}` : ''}`)], flags: EPH });
  }
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const t = i.options.getString('tipo'), d = i.options.getString('detalle'), e = ENTORNOS[t];
  cfg.set(g.id, 'entorno', t); d ? cfg.set(g.id, 'entorno_detalle', d) : cfg.del(g.id, 'entorno_detalle');
  const ch = (await canal(g, 'apertura')) || (await canal(g, 'alertas'));
  if (ch) await ch.send({ embeds: [tarjeta(C.gold, e.emoji, `ENTORNO · ${e.nombre.toUpperCase()}`, `### ${e.desc}${d ? `\n\n📝 **Detalle:** ${d}` : ''}`).setFooter({ text: `Cambiado por ${i.user.username}`, iconURL: i.user.displayAvatarURL() })] });
  return R.ok(i, `✅ Entorno cambiado a **${e.nombre}**.`);
}
module.exports = { data, execute, ENTORNOS };
