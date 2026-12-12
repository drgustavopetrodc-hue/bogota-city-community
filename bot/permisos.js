// Permisos centralizados. Super admin = Juan (bypass total).
const { PermissionFlagsBits: P } = require('discord.js');
const { cfg } = require('./db');

const SUPER = '908543532573282336';
const MAESTRO = '908543532573282336';   // único usuario que puede enseñarle cosas nuevas a la IA
const DELEGADOS_DUENO = new Set(['1335396733152264264']);
const esMaestro = (x) => (x?.id ?? x) === MAESTRO;
const esSuper = (x) => (x?.id ?? x) === SUPER;
const esDueno = (guild, user) => {
  const id = user?.id ?? user;
  return id === guild?.ownerId || esSuper(id) || DELEGADOS_DUENO.has(id);
};
const tieneRol = (m, key) => { const id = cfg.get(m.guild.id, key); return !!id && m.roles.cache.has(id); };

const esAdmin = (m) => esSuper(m) || m.guild.ownerId === m.id || m.permissions.has(P.Administrator) || tieneRol(m, 'rol_admin');
const esStaff = (m) => esAdmin(m) || tieneRol(m, 'rol_staff') || m.permissions.has(P.ManageMessages);
const esPolicia = (m) => esStaff(m) || tieneRol(m, 'rol_policia');

module.exports = { SUPER, MAESTRO, esMaestro, esSuper, esDueno, esAdmin, esStaff, esPolicia };
