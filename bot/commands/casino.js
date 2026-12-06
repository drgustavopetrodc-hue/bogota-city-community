const { SlashCommandBuilder } = require('discord.js');
const pj = require('../lib/pj');
const { cfg, eco } = require('../db');
const { C, money, rand, R, tarjeta } = require('../utils');

const ROJOS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const SIMBOLOS = ['🍒', '🍋', '🍇', '🔔', '💎', '7️⃣'];
const bet = (o) => o.setName('apuesta').setDescription('Cuánto apuestas (mín. $100)').setMinValue(100).setRequired(true);

const data = new SlashCommandBuilder().setName('casino').setDescription('🎰 Juegos de casino')
  .addSubcommand((s) => s.setName('slots').setDescription('Tragamonedas').addIntegerOption(bet))
  .addSubcommand((s) => s.setName('ruleta').setDescription('Ruleta: rojo/negro x2, verde x14').addIntegerOption(bet)
    .addStringOption((o) => o.setName('color').setDescription('Color').setRequired(true).addChoices({ name: '🔴 Rojo', value: 'rojo' }, { name: '⚫ Negro', value: 'negro' }, { name: '🟢 Verde (0)', value: 'verde' })))
  .addSubcommand((s) => s.setName('dados').setDescription('Dados contra la casa (gana el mayor)').addIntegerOption(bet))
  .addSubcommand((s) => s.setName('moneda').setDescription('Cara o sello').addIntegerOption(bet)
    .addStringOption((o) => o.setName('lado').setDescription('Lado').setRequired(true).addChoices({ name: 'Cara', value: 'cara' }, { name: 'Sello', value: 'sello' })));

async function validar(i, apuesta) {
  const g = i.guild.id, canal = cfg.get(g, 'canal_casino');
  if (canal && i.channelId !== canal) { await R.info(i, `🎰 El casino solo funciona en <#${canal}>.`); return false; }
  const max = Number(cfg.get(g, 'casino_max', '50000'));
  if (apuesta > max) { await R.info(i, `🎰 La apuesta máxima es **${money(max)}**.`); return false; }
  const w = eco.get(g, pj.key(g, i.user.id));
  if (w.cash < apuesta) { await R.err(i, `💸 No tienes suficiente efectivo (tienes ${money(w.cash)}).`); return false; }
  if (Date.now() - w.last_casino < 4000) { await R.warn(i, '⏳ Espera unos segundos entre jugadas.'); return false; }
  eco.add(i.guild.id, pj.key(i.guild.id, i.user.id), 'cash', -apuesta); eco.setTime(i.guild.id, pj.key(i.guild.id, i.user.id), 'last_casino', Date.now());
  return true;
}
const resultado = (i, icono, titulo, cuerpo, apuesta, premio) => {
  if (premio > 0) eco.add(i.guild.id, pj.key(i.guild.id, i.user.id), 'cash', premio);
  const neto = premio - apuesta, w = eco.get(i.guild.id, pj.key(i.guild.id, i.user.id));
  const color = neto > 0 ? C.ok : neto === 0 ? C.warn : C.err;
  const veredicto = neto > 0 ? `🎉 **¡Ganaste ${money(neto)}!**` : neto === 0 ? '🤝 **Empate:** recuperas tu apuesta' : `💀 **Perdiste ${money(apuesta)}**`;
  const e = tarjeta(color, icono, titulo, `${cuerpo}\n\n${veredicto}`).setThumbnail(i.user.displayAvatarURL({ size: 128 }))
    .addFields({ name: '🎟️ Apuesta', value: `\`${money(apuesta)}\``, inline: true }, { name: neto >= 0 ? '📈 Resultado' : '📉 Resultado', value: `\`${neto > 0 ? '+' : ''}${money(neto)}\``, inline: true }, { name: '💵 Efectivo', value: `\`${money(w.cash)}\``, inline: true });
  return i.reply({ embeds: [e] });
};

async function execute(i) {
  const sub = i.options.getSubcommand(), a = i.options.getInteger('apuesta');
  if (!(await validar(i, a))) return;

  if (sub === 'slots') {
    const r = [0, 0, 0].map(() => SIMBOLOS[rand(0, 5)]);
    const iguales = new Set(r).size;
    let mult = 0; if (iguales === 1) mult = r[0] === '7️⃣' ? 20 : 10; else if (iguales === 2) mult = 1.5;
    return resultado(i, '🎰', 'Tragamonedas', `## ┃ ${r.join(' ┃ ')} ┃`, a, Math.floor(a * mult));
  }
  if (sub === 'ruleta') {
    const n = rand(0, 36), color = n === 0 ? 'verde' : ROJOS.has(n) ? 'rojo' : 'negro', el = i.options.getString('color');
    const mult = color !== el ? 0 : el === 'verde' ? 14 : 2;
    return resultado(i, '🎡', 'Ruleta', `## ${{ rojo: '🔴', negro: '⚫', verde: '🟢' }[color]} ${n}\n-# Apostaste a ${el}`, a, a * mult);
  }
  if (sub === 'dados') {
    const t = () => rand(1, 6) + rand(1, 6), tu = t(), casa = t();
    return resultado(i, '🎲', 'Dados', `### 🧑 Tú: \`${tu}\`   ·   🏦 Casa: \`${casa}\``, a, tu > casa ? a * 2 : tu === casa ? a : 0);
  }
  const gana = Math.random() < 0.48 ? i.options.getString('lado') : (i.options.getString('lado') === 'cara' ? 'sello' : 'cara');
  return resultado(i, '🪙', 'Moneda', `## 🪙 ${gana.toUpperCase()}\n-# Elegiste ${i.options.getString('lado')}`, a, gana === i.options.getString('lado') ? a * 2 : 0);
}
module.exports = { data, execute };
