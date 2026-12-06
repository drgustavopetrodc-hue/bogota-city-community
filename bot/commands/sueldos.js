const { SlashCommandBuilder } = require('discord.js');
const { esAdmin } = require('../permisos');
const { C, EPH, money, R, tarjeta, kv } = require('../utils');
const tr = require('../lib/trabajos');

const nombreOpt = (o, d = 'Nombre del trabajo') => o.setName('nombre').setDescription(d).setRequired(true).setMaxLength(40).setAutocomplete(true);
const sueldoOpt = (o, req = true) => o.setName('sueldo').setDescription('Sueldo por turno (/economia trabajar)').setMinValue(0).setMaxValue(tr.MAX_SUELDO).setRequired(req);
const rolOpt = (o, req = true) => o.setName('rol').setDescription('Rol de Discord que tiene este trabajo').setRequired(req);

const data = new SlashCommandBuilder().setName('sueldos').setDescription('💼 Trabajos y sueldos del servidor')
  .addSubcommand((s) => s.setName('crear').setDescription('(Admin) Crea un trabajo con su sueldo y su rol')
    .addStringOption((o) => o.setName('nombre').setDescription('Nombre del trabajo (ej: Policía)').setRequired(true).setMaxLength(40)).addIntegerOption((o) => sueldoOpt(o)).addRoleOption((o) => rolOpt(o)))
  .addSubcommand((s) => s.setName('editar').setDescription('(Admin) Cambia el sueldo, el rol o el nombre de un trabajo')
    .addStringOption((o) => nombreOpt(o)).addIntegerOption((o) => sueldoOpt(o, false)).addRoleOption((o) => rolOpt(o, false))
    .addStringOption((o) => o.setName('nuevo_nombre').setDescription('Nuevo nombre (opcional)').setMaxLength(40)))
  .addSubcommand((s) => s.setName('eliminar').setDescription('(Admin) Elimina un trabajo (no borra el rol de Discord)').addStringOption((o) => nombreOpt(o)))
  .addSubcommand((s) => s.setName('asignar').setDescription('(Admin) Le da a alguien un trabajo (le pone su rol)')
    .addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)).addStringOption((o) => nombreOpt(o)))
  .addSubcommand((s) => s.setName('despedir').setDescription('(Admin) Le quita el trabajo (y su rol) a alguien').addUserOption((o) => o.setName('usuario').setDescription('Usuario').setRequired(true)))
  .addSubcommand((s) => s.setName('base').setDescription('(Admin) Sueldo de quien NO tiene trabajo (sin monto = vuelve al aleatorio 500–1.500)').addIntegerOption((o) => o.setName('monto').setDescription('Sueldo base por turno').setMinValue(0).setMaxValue(tr.MAX_SUELDO)))
  .addSubcommand((s) => s.setName('espera').setDescription('(Admin) Minutos de espera entre turnos de /economia trabajar').addIntegerOption((o) => o.setName('minutos').setDescription('Minutos (por defecto 60)').setMinValue(1).setMaxValue(10080).setRequired(true)))
  .addSubcommand((s) => s.setName('lista').setDescription('Ver los trabajos y sus sueldos'))
  .addSubcommand((s) => s.setName('mio').setDescription('Ver tu trabajo y tu sueldo'));

const ADMIN = new Set(['crear', 'editar', 'eliminar', 'asignar', 'despedir', 'base', 'espera']);
const sinPing = { allowedMentions: { parse: [] } };
const fila = (t) => `**${t.nombre}** — ${money(t.sueldo)} · ${t.rol ? `<@&${t.rol}>` : '`sin rol`'}`;

async function autocomplete(i) {
  const q = String(i.options.getFocused() || '').toLowerCase();
  return i.respond(tr.listar(i.guild.id).filter((t) => t.nombre.toLowerCase().includes(q)).slice(0, 25).map((t) => ({ name: `${t.nombre} · ${money(t.sueldo)}`.slice(0, 100), value: t.nombre })));
}

async function execute(i) {
  const sub = i.options.getSubcommand(), g = i.guild.id;
  if (ADMIN.has(sub) && !esAdmin(i.member)) return R.deny(i, '⛔ Solo administradores.');
  try {
    if (sub === 'crear') {
      const r = i.options.getRole('rol'), t = tr.crear(g, { nombre: i.options.getString('nombre'), sueldo: i.options.getInteger('sueldo'), rol: r.id });
      return R.embed(i, tarjeta(C.ok, '💼', 'Trabajo creado', kv([['Trabajo', `**${t.nombre}**`], ['Sueldo por turno', `**${money(t.sueldo)}**`], ['Rol', `<@&${t.rol}>`]])), { eph: true, ...sinPing });
    }
    if (sub === 'editar') {
      const sueldo = i.options.getInteger('sueldo'), r = i.options.getRole('rol'), nn = i.options.getString('nuevo_nombre');
      if (sueldo === null && !r && !nn) return R.info(i, 'No cambiaste nada. Indica un **sueldo**, un **rol** o un **nuevo_nombre**.');
      const t = tr.editar(g, i.options.getString('nombre'), { sueldo, rol: r?.id, nuevoNombre: nn });
      return R.embed(i, tarjeta(C.ok, '✏️', 'Trabajo actualizado', kv([['Trabajo', `**${t.nombre}**`], ['Sueldo por turno', `**${money(t.sueldo)}**`], ['Rol', t.rol ? `<@&${t.rol}>` : '`sin rol`']])), { eph: true, ...sinPing });
    }
    if (sub === 'eliminar') return tr.borrar(g, i.options.getString('nombre')) ? R.ok(i, '🗑️ Trabajo eliminado. El rol de Discord sigue existiendo.') : R.err(i, 'No existe ese trabajo.');
    if (sub === 'asignar') {
      const u = i.options.getUser('usuario'), m = await i.guild.members.fetch(u.id).catch(() => null);
      if (!m) return R.err(i, 'Ese usuario no está en el servidor.');
      const t = await tr.asignar(m, i.options.getString('nombre'));
      return R.embed(i, tarjeta(C.ok, '🤝', 'Trabajo asignado', kv([['Usuario', `${m}`], ['Trabajo', `**${t.nombre}**`], ['Sueldo por turno', `**${money(t.sueldo)}**`], ['Rol entregado', `<@&${t.rol}>`]])), { eph: true, ...sinPing });
    }
    if (sub === 'despedir') {
      const m = await i.guild.members.fetch(i.options.getUser('usuario').id).catch(() => null);
      if (!m) return R.err(i, 'Ese usuario no está en el servidor.');
      const q = await tr.quitar(m);
      return q.length ? R.ok(i, `Le quité ${q.map((x) => `**${x.nombre}**`).join(', ')} a ${m}.`, sinPing) : R.info(i, 'Esa persona no tiene ningún trabajo.');
    }
    if (sub === 'base') {
      const monto = i.options.getInteger('monto'); tr.fijarBase(g, monto);
      return R.ok(i, monto === null ? 'Sueldo base: vuelve al **aleatorio $500–$1.500**.' : `Sueldo base (sin trabajo): **${money(monto)}** por turno.`);
    }
    if (sub === 'espera') { const m = i.options.getInteger('minutos'); tr.fijarEspera(g, m); return R.ok(i, `Espera entre turnos de \`/economia trabajar\`: **${m} min**.`); }
    if (sub === 'mio') {
      const t = tr.deMiembro(i.member), b = tr.base(g);
      return R.embed(i, tarjeta(C.info, '💼', 'Tu trabajo', t ? kv([['Trabajo', `**${t.nombre}**`], ['Sueldo por turno', `**${money(t.sueldo)}**`], ['Rol', `<@&${t.rol}>`]]) : `No tienes un trabajo asignado. Sueldo base: **${b === null ? '$500–$1.500' : money(b)}** por turno.`), { eph: true, ...sinPing });
    }
    // lista
    const l = tr.listar(g), b = tr.base(g);
    return i.reply({ embeds: [tarjeta(C.gold, '💼', 'Trabajos y sueldos', (l.map(fila).join('\n') || '*Aún no hay trabajos. Un administrador los crea con `/sueldos crear`.*') + `\n\n-# Sin trabajo: ${b === null ? '$500–$1.500 aleatorio' : money(b)} · Espera entre turnos: ${tr.esperaMin(g)} min`)], flags: EPH, ...sinPing });
  } catch (e) {
    if (e.code === 50013 || e.code === 50001) return R.err(i, '❌ No tengo permiso para manejar ese rol (mi rol debe estar **por encima** del rol del trabajo y tener *Gestionar roles*).');
    return R.err(i, `❌ ${e.message || 'Error inesperado.'}`);
  }
}
module.exports = { data, execute, autocomplete };
