// /mdt — Terminal de datos móvil para las fuerzas públicas: expediente completo de un personaje (cédula, antecedentes, multas,
// patrimonio, objetos y compras). Usa el personaje que la persona tenga ACTIVO (o el que se elija). Solo lectura.
const { SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { db, cfg } = require('../db');
const { esPolicia } = require('../permisos');
const { C, EPH, emb, money, tsd, tsr, kv, log, R } = require('../utils');
const pj = require('../lib/pj');
const inv = require('../lib/inventario');

// Fuerzas públicas = staff, rol de Policía y las facciones legales configuradas con /config facciones
const autorizado = (m) => esPolicia(m) || (cfg.get(m.guild.id, 'facciones_legales', '') || '').split(',').filter(Boolean).some((id) => m.roles.cache.has(id));

const data = new SlashCommandBuilder().setName('mdt').setDescription('🚔 Terminal de datos de las fuerzas públicas: expediente de una persona')
  .addStringOption((o) => o.setName('persona').setDescription('Busca por nombre, NUIP o usuario de Roblox').setAutocomplete(true))
  .addUserOption((o) => o.setName('usuario').setDescription('O elige al jugador (se consulta el personaje que tenga activo)'))
  .addIntegerOption((o) => o.setName('personaje').setDescription('Personaje 1 o 2 (solo con "usuario"; por defecto el activo)').addChoices({ name: 'Personaje 1', value: 1 }, { name: 'Personaje 2', value: 2 }));

const dinero = (n) => (n < 0 ? `-${money(-n)}` : money(n));
function edad(txt) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(txt || '')); if (!m) return null;
  const h = new Date(); let e = h.getFullYear() - Number(m[3]);
  if (h.getMonth() + 1 < Number(m[2]) || (h.getMonth() + 1 === Number(m[2]) && h.getDate() < Number(m[1]))) e--;
  return e;
}
const idUsuario = (key) => pj.base(key);
const keyDeCustomId = (id) => { const [, uid, slot] = id.split(':'); return slot ? `${uid}:2` : uid; };

// ---------- datos del expediente (solo lectura) ----------
function expediente(g, key) {
  const slot = pj.slotDe(key), uid = idUsuario(key), ahora = Date.now();
  const c = pj.cedula(g, key);
  const w = db.prepare('SELECT cash,bank,dirty FROM eco WHERE guild=? AND user=?').get(g, key) || { cash: 0, bank: 0, dirty: 0 };
  const objetos = inv.lista(g, key);
  const valorObjetos = objetos.reduce((a, f) => a + (f.precio > 0 ? f.precio * f.cantidad : 0), 0);
  const arrestos = db.prepare('SELECT * FROM arrests WHERE guild=? AND user=? AND COALESCE(pj,1)=? ORDER BY id DESC').all(g, uid, slot);
  const multas = db.prepare('SELECT * FROM fines WHERE guild=? AND user=? AND COALESCE(pj,1)=? ORDER BY id DESC').all(g, uid, slot);
  const pendientes = multas.filter((f) => !f.paid), deuda = pendientes.reduce((a, f) => a + f.amount, 0);
  const vigente = arrestos.find((a) => a.active && a.until > ahora) || null;
  const patrimonio = w.cash + w.bank + valorObjetos - deuda;
  return { g, key, slot, uid, c, w, objetos, valorObjetos, arrestos, multas, pendientes, deuda, vigente, patrimonio, compras: inv.compras(g, key, 8), gasto: inv.gastoTotal(g, key) };
}
const nombreDe = (x) => (x.c ? `${x.c.nombres} ${x.c.apellidos}` : 'Persona sin identificar');
const corta = (s, n = 3800) => (s.length > n ? `${s.slice(0, n)}…` : s);

// ---------- pestañas ----------
const PESTANAS = {
  resumen: { emoji: '🪪', nombre: 'Resumen', desc: 'Identidad y estado actual' },
  delitos: { emoji: '📁', nombre: 'Antecedentes', desc: 'Arrestos y delitos' },
  multas: { emoji: '🧾', nombre: 'Multas', desc: 'Pendientes y pagadas' },
  finanzas: { emoji: '💰', nombre: 'Finanzas', desc: 'Dinero y patrimonio neto' },
  posesiones: { emoji: '🎒', nombre: 'Posesiones', desc: 'Objetos y compras' },
};

function pagina(tab, x, quien, avatar) {
  const color = x.vigente ? C.err : x.pendientes.length ? C.warn : C.blue;
  const e = emb(color, `🚔  MDT · ${nombreDe(x)} · PJ${x.slot}`, '').setFooter({ text: `MDT · consulta de ${quien.username}`, iconURL: quien.displayAvatarURL?.() || undefined });
  if (avatar) e.setThumbnail(avatar);

  if (tab === 'resumen') {
    const estado = x.vigente ? `### 🔴 ARRESTADO\n> Cargos: **${x.vigente.reason}**\n> Sale ${tsr(x.vigente.until)}` : x.pendientes.length ? `### 🟡 Con multas pendientes\n> ${x.pendientes.length} sin pagar · **${money(x.deuda)}**` : '### 🟢 Sin novedades';
    e.setDescription(estado);
    const c = x.c, ed = c ? edad(c.nacimiento) : null;
    e.addFields({
      name: '🪪 Identidad',
      value: c ? kv([['Nombre', `**${c.nombres} ${c.apellidos}**`], ['NUIP', `\`${c.nuip}\``], ['Nacimiento', `${c.nacimiento}${ed !== null ? ` (${ed} años)` : ''}`], ['Lugar', c.lugar_nac], ['Sexo · RH', `${c.sexo} · ${c.rh}`], ['Estatura', c.estatura], ['Roblox', c.roblox_user ? `\`${c.roblox_user}\`` : ''], ['Cédula', c.expira > Date.now() ? `✅ vigente hasta ${tsd(c.expira)}` : `⚠️ vencida ${tsd(c.expira)}`], ['Jugador', `<@${x.uid}>`]])
        : `⚠️ **Sin cédula registrada** para este personaje.\n${kv([['Jugador', `<@${x.uid}>`]])}`,
    }, { name: '💰 Patrimonio neto', value: `**${dinero(x.patrimonio)}**`, inline: true },
    { name: '📁 Antecedentes', value: `**${x.arrestos.length}** ${x.arrestos.length === 1 ? 'arresto' : 'arrestos'}${x.arrestos.length >= 3 ? '\n⚠️ Reincidente' : ''}`, inline: true },
    { name: '🧾 Multas', value: `**${x.pendientes.length}** pendientes\n${money(x.deuda)}`, inline: true });
  }

  if (tab === 'delitos') {
    const filas = x.arrestos.slice(0, 10).map((a) => `**#${a.id}** · ${tsd(a.date)} · ${a.active && a.until > Date.now() ? `🔴 vigente (sale ${tsr(a.until)})` : '✅ cumplido'}\n> **Cargos:** ${a.reason}\n> 👮 <@${a.mod}>`);
    e.setDescription(corta(`**${x.arrestos.length}** ${x.arrestos.length === 1 ? 'arresto' : 'arrestos'} registrados${x.arrestos.length >= 3 ? ' · ⚠️ **Reincidente**' : ''}\n\n${filas.join('\n\n') || '✨ Sin antecedentes penales.'}${x.arrestos.length > 10 ? `\n\n-# Mostrando los 10 más recientes de ${x.arrestos.length}` : ''}`));
  }

  if (tab === 'multas') {
    const pagado = x.multas.filter((f) => f.paid).reduce((a, f) => a + f.amount, 0);
    const filas = x.multas.slice(0, 12).map((f) => `${f.paid ? '✅' : '🔴'} **#${f.id}** · \`${money(f.amount)}\` · ${tsd(f.date)}\n> ${f.reason}`);
    e.setDescription(corta(`${kv([['Pendientes', `**${x.pendientes.length}** · ${money(x.deuda)}`], ['Pagadas', `**${x.multas.length - x.pendientes.length}** · ${money(pagado)}`]])}\n\n${filas.join('\n') || '✨ Sin multas.'}${x.multas.length > 12 ? `\n\n-# Mostrando las 12 más recientes de ${x.multas.length}` : ''}`));
  }

  if (tab === 'finanzas') {
    e.setDescription(`### 💰 Patrimonio neto: ${dinero(x.patrimonio)}\n-# Efectivo + banco + valor de objetos − multas pendientes (el dinero sucio no cuenta)`).addFields(
      { name: '💵 Efectivo', value: `\`${money(x.w.cash)}\``, inline: true }, { name: '🏦 Banco', value: `\`${money(x.w.bank)}\``, inline: true }, { name: '🕶️ Dinero sucio', value: `\`${money(x.w.dirty)}\``, inline: true },
      { name: '🎒 Valor de objetos', value: `\`${money(x.valorObjetos)}\``, inline: true }, { name: '🧾 Deuda en multas', value: `\`-${money(x.deuda)}\``, inline: true }, { name: '🛍️ Gastado en la tienda', value: `\`${money(x.gasto)}\``, inline: true });
  }

  if (tab === 'posesiones') {
    const objs = x.objetos.map((f) => `${f.emoji || '📦'} **${f.nombre}** ×${f.cantidad}${f.precio > 0 ? ` · \`${money(f.precio * f.cantidad)}\`` : ' · *sin valor de tienda*'}`);
    const comp = x.compras.map((k) => `${tsd(k.fecha)} · **${k.cantidad}× ${k.nombre}** · \`${money(k.total)}\``);
    e.setDescription(corta(`### 🎒 Objetos (${x.objetos.length})\n${objs.join('\n') || '✨ No lleva nada.'}\n\n### 🛍️ Compras recientes\n${comp.join('\n') || '✨ No ha comprado en la tienda.'}\n\n-# Valor total de los objetos: ${money(x.valorObjetos)}`));
  }
  return e;
}

const menu = (key, tab) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
  .setCustomId(`mdt:${idUsuario(key)}${pj.slotDe(key) === 2 ? ':2' : ''}`).setPlaceholder('📂 Cambiar de sección')
  .addOptions(Object.entries(PESTANAS).map(([value, p]) => ({ label: p.nombre, description: p.desc, emoji: p.emoji, value, default: value === tab }))));

const avatarDe = async (client, uid) => (await client.users.fetch(uid).catch(() => null))?.displayAvatarURL({ size: 256 }) || null;

// ---------- búsqueda ----------
const esClave = (t) => /^\d{17,20}(:2)?$/.test(String(t || ''));
function buscarCedulas(g, texto, max = 25) {
  const q = `%${String(texto || '').toLowerCase().trim()}%`;
  return db.prepare("SELECT * FROM cedulas WHERE guild=? AND (lower(nombres||' '||apellidos) LIKE ? OR nuip LIKE ? OR lower(roblox_user) LIKE ?) ORDER BY nombres LIMIT ?").all(g, q, q, q, max);
}
async function autocomplete(i) {
  if (!autorizado(i.member)) return i.respond([]);
  const filas = buscarCedulas(i.guild.id, i.options.getFocused());
  return i.respond(filas.map((c) => ({ name: `${c.nombres} ${c.apellidos} · ${c.nuip}${pj.slotDe(c.user) === 2 ? ' · PJ2' : ''}`.slice(0, 100), value: c.user })));
}

async function execute(i) {
  if (!autorizado(i.member)) return R.deny(i, 'El MDT es solo para las **fuerzas públicas** (policía y facciones legales) y el staff.');
  const g = i.guild.id, texto = i.options.getString('persona'), usuario = i.options.getUser('usuario');
  let key;
  if (texto) {
    if (esClave(texto)) key = texto;
    else {
      const m = buscarCedulas(g, texto, 6);
      if (!m.length) return R.err(i, `No encontré a nadie con **${texto}**.\n-# Busca por nombre, NUIP o usuario de Roblox.`);
      if (m.length > 1) return R.warn(i, `Hay **${m.length}** coincidencias. Elige una de la lista que aparece al escribir:\n${m.slice(0, 5).map((c) => `> ${c.nombres} ${c.apellidos} · \`${c.nuip}\``).join('\n')}`);
      key = m[0].user;
    }
  } else if (usuario) {
    if (usuario.bot) return R.err(i, 'Los bots no tienen expediente.');
    key = pj.clave(usuario.id, i.options.getInteger('personaje') ?? pj.activo(g, usuario.id));
  } else return R.info(i, 'Indica a quién consultar: escribe en **persona** (nombre, NUIP o Roblox) o elige un **usuario**.');

  await i.deferReply({ flags: EPH });
  const x = expediente(g, key);
  log(i.guild, 'logs', emb(C.info, '🚔  Consulta MDT', kv([['Oficial', `${i.user}`], ['Consultó', `${nombreDe(x)} (PJ${x.slot})`], ['Jugador', `<@${x.uid}>`]])), { allowedMentions: { parse: [] } });
  return i.editReply({ embeds: [pagina('resumen', x, i.user, await avatarDe(i.client, x.uid))], components: [menu(key, 'resumen')] });
}

const components = {
  async mdt(i) {
    if (!autorizado(i.member)) return R.deny(i, 'Ya no tienes acceso al MDT.');
    const key = keyDeCustomId(i.customId), tab = i.values[0], x = expediente(i.guild.id, key);
    return i.update({ embeds: [pagina(PESTANAS[tab] ? tab : 'resumen', x, i.user, await avatarDe(i.client, x.uid))], components: [menu(key, tab)] });
  },
};

module.exports = { data, execute, autocomplete, components, expediente, autorizado };
