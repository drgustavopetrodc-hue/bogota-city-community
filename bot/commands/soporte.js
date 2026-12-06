const { SlashCommandBuilder } = require('discord.js');
const { esStaff } = require('../permisos');
const { R } = require('../utils');
const { crearSoporte } = require('../lib/tickets');

const u = (o, n, d, req = false) => o.setName(n).setDescription(d).setRequired(req);
const data = new SlashCommandBuilder().setName('soporte').setDescription('🛠️ (Staff) Abre un soporte y llama hasta a 4 personas')
  .addUserOption((o) => u(o, 'usuario', 'Usuario al que vas a atender', true))
  .addStringOption((o) => o.setName('motivo').setDescription('Motivo del soporte').setRequired(true).setMaxLength(800))
  .addUserOption((o) => u(o, 'persona2', 'Segunda persona (opcional)'))
  .addUserOption((o) => u(o, 'persona3', 'Tercera persona (opcional)'))
  .addUserOption((o) => u(o, 'persona4', 'Cuarta persona (opcional)'));

async function execute(i) {
  if (!esStaff(i.member)) return R.deny(i, '⛔ Solo el staff puede abrir un soporte.');
  const vistos = new Set(), usuarios = [];
  for (const k of ['usuario', 'persona2', 'persona3', 'persona4']) {
    const x = i.options.getUser(k);
    if (x && !x.bot && !vistos.has(x.id)) { vistos.add(x.id); usuarios.push(x); }
  }
  if (!usuarios.length) return R.err(i, '❌ Debes etiquetar al menos a un usuario (no bots).');
  const miembros = [];
  for (const x of usuarios) {
    const m = await i.guild.members.fetch(x.id).catch(() => null);
    if (!m) return R.err(i, `❌ ${x} no está en el servidor.`, { allowedMentions: { parse: [] } });
    miembros.push(m);
  }
  return crearSoporte(i, miembros, i.options.getString('motivo'));
}
module.exports = { data, execute };
