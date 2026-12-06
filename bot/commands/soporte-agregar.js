const { SlashCommandBuilder } = require('discord.js');
const { esStaff } = require('../permisos');
const { R } = require('../utils');
const { agregarPersona } = require('../lib/tickets');

const data = new SlashCommandBuilder().setName('soporte-agregar').setDescription('➕ (Staff) Agrega una persona al soporte actual (máx. 4)')
  .addUserOption((o) => o.setName('usuario').setDescription('Persona a agregar').setRequired(true));

async function execute(i) {
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff.');
  const u = i.options.getUser('usuario');
  if (u.bot) return R.err(i, '❌ No puedes agregar un bot.');
  if (!(await i.guild.members.fetch(u.id).catch(() => null))) return R.err(i, '❌ Esa persona no está en el servidor.');
  return agregarPersona(i, u);
}
module.exports = { data, execute };
