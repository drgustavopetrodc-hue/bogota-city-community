const { SlashCommandBuilder } = require('discord.js');
const { eco } = require('../db');
const { C, EPH, money, tarjeta, kv, R } = require('../utils');
const pj = require('../lib/pj');

const data = new SlashCommandBuilder().setName('personaje').setDescription('🎭 Tus personajes (PJ1 y PJ2)')
  .addSubcommand((s) => s.setName('ver').setDescription('Mira tus dos personajes y cuál tienes activo'))
  .addSubcommand((s) => s.setName('cambiar').setDescription('Cambia de personaje: dinero, inventario y multas se cambian con él')
    .addIntegerOption((o) => o.setName('personaje').setDescription('Con cuál quieres jugar').setRequired(true).addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 })));

// Ficha de un personaje para el embed
function ficha(g, uid, slot, activo) {
  const k = pj.clave(uid, slot), c = pj.cedula(g, k);
  if (!c) {
    return slot === 1 ? '🪪 Aún no tiene cédula.\n-# Regístrala desde Registraduría en la página web.'
      : '🔒 **Bloqueado.** Pídele un código a un administrador y regístralo con el Personaje 2 desde Registraduría en la página web.';
  }
  const w = eco.get(g, k);
  return `${activo ? '🟢 **ACTIVO**\n' : ''}**${c.nombres} ${c.apellidos}**\n${kv([['NUIP', `\`${c.nuip}\``], ['💵 Efectivo', money(w.cash)], ['🏦 Banco', money(w.bank)]])}`;
}

async function execute(i) {
  const g = i.guild.id, uid = i.user.id, sub = i.options.getSubcommand(), act = pj.activo(g, uid);

  if (sub === 'ver') {
    const e = tarjeta(C.brand, '🎭', 'Tus personajes', `Juegas ahora como **Personaje ${act}**.\n-# Cambia con \`/personaje cambiar\`. Cada personaje tiene su propio dinero, inventario y multas.`)
      .setThumbnail(i.user.displayAvatarURL({ size: 256 }))
      .addFields({ name: '1️⃣ Personaje 1', value: ficha(g, uid, 1, act === 1), inline: true }, { name: '2️⃣ Personaje 2', value: ficha(g, uid, 2, act === 2), inline: true });
    return i.reply({ embeds: [e], flags: EPH });
  }

  const slot = i.options.getInteger('personaje');
  if (slot === 2 && !pj.tienePj2(g, uid)) return R.warn(i, 'Todavía no tienes el **Personaje 2**. Pídele un código a un administrador y regístralo desde Registraduría en la página web.');
  if (slot === act) return R.info(i, `Ya estás jugando con el **Personaje ${slot}**.`);
  pj.fijar(g, uid, slot);
  const k = pj.clave(uid, slot), nombre = pj.nombre(g, k), w = eco.get(g, k);
  let apodo = false;   // si el bot puede, el apodo pasa a ser el nombre del personaje (el staff lo ve más fácil)
  if (nombre) apodo = await i.member.setNickname(nombre.slice(0, 32), 'Cambio de personaje').then(() => true).catch(() => false);
  return i.reply({ embeds: [tarjeta(C.ok, '🎭', `Ahora juegas como ${nombre || `Personaje ${slot}`}`, `${kv([['Personaje', `PJ${slot}`], ['💵 Efectivo', money(w.cash)], ['🏦 Banco', money(w.bank)]])}\n\n-# Tu dinero, inventario y multas ahora son los de este personaje.${apodo ? ' Tu apodo se actualizó.' : ''}`).setThumbnail(i.user.displayAvatarURL({ size: 128 }))], flags: EPH });
}
module.exports = { data, execute };
