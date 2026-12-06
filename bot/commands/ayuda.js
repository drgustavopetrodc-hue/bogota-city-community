const { SlashCommandBuilder, ActionRowBuilder, StringSelectMenuBuilder } = require('discord.js');
const { C, EPH, emb, LINEA } = require('../utils');

// 🛡️ = requiere permisos (staff / policía / admin)
const CATS = {
  servidor: { emoji: '🏙️', nombre: 'Servidor', desc: 'Apertura, cierre y ambiente del rol', cmds: [
    ['/servidor apertura', 'Abre la votación para abrir el servidor 🛡️'], ['/servidor abrir', 'Abre el servidor y publica el código 🛡️'], ['/servidor cerrar', 'Cierra el servidor 🛡️'], ['/servidor estado', 'Ver si está abierto o cerrado'],
    ['/ambiente ver', 'Ver el ambiente actual del RP'], ['/ambiente cambiar', 'Peacetime, toque de queda, etc. 🛡️']] },
  economia: { emoji: '💰', nombre: 'Economía e inventario', desc: 'Dinero, tienda y objetos (independientes por personaje)', cmds: [
    ['/economia balance', 'Ver tu cartera'], ['/economia trabajar', 'Cobra el sueldo de tu trabajo (según tu rol)'], ['/sueldos lista · mio', 'Ver los trabajos con sus sueldos y tu trabajo actual'], ['/sueldos crear · editar · eliminar · asignar · despedir · base · espera', 'Configura trabajos, sueldos y roles 🛡️'], ['/economia diario', 'Reclama tu pago diario'], ['/economia depositar · retirar', 'Mueve dinero entre efectivo y banco'],
    ['/economia transferir', 'Envía efectivo a otra persona'], ['/economia top', 'Los más ricos del servidor'], ['/inventario ver · dar · usar · tirar', 'Tus objetos: míralos, entrégalos o úsalos'], ['/tienda ver · comprar', 'Compra objetos con tu efectivo'], ['/tienda crear · editar · reponer · eliminar', 'Gestiona la tienda: precio, stock (cuántos se pueden vender), reposición 🛡️'], ['/inventario entregar · retirar', 'El staff da o quita objetos 🛡️'], ['/lavar', 'Lava dinero sucio (hay riesgo)'], ['/casino slots · ruleta · dados · moneda', 'Apuesta tu efectivo']] },
  autoridades: { emoji: '🚔', nombre: 'Autoridades', desc: 'Arrestos, multas y alertas', cmds: [
    ['/arresto arrestar · liberar', 'Arresta o libera a un usuario 🛡️'], ['/arresto historial · activos', 'Antecedentes y arrestados actuales 🛡️'], ['/multa poner · anular', 'Gestiona multas 🛡️'], ['/multa pagar · lista', 'Paga o consulta multas'],
    ['/mdt', 'Expediente completo de una persona: cédula, antecedentes, multas, patrimonio y compras 🛡️'], ['/alerta', 'Envía una emergencia a las autoridades'], ['/entorno', 'Reporta lo que ve tu personaje (con foto)']] },
  moderacion: { emoji: '🔨', nombre: 'Moderación', desc: 'Sanciones y seguridad', cmds: [
    ['/advertencia dar · lista · quitar · limpiar', 'Advertencias (3 = silencio de 1h) 🛡️'], ['/sancion aplicar · historial · revocar', 'Sanciones progresivas por infringir reglas 🛡️'],
    ['/moderacion ban · kick · timeout · clear…', 'Herramientas de moderación 🛡️'], ['/seguridad estado · lockdown · calma · raid · restaurar', 'Anti-nuke, anti-raid, anti-bots, anti-spam y anti-toxicidad 🛡️'], ['/seguridad modulo · whitelist · bot · umbral · toxicidad…', 'Ajustes de seguridad (solo el dueño del servidor) 👑']] },
  comunidad: { emoji: '🎫', nombre: 'Comunidad', desc: 'Tickets, soporte e IA', cmds: [
    ['/tickets panel', 'Publica el panel de tickets 🛡️'], ['/soporte', 'Abre un soporte con canal de voz (hasta 4 personas) 🛡️'], ['/soporte-agregar', 'Suma a alguien al soporte actual 🛡️'], ['/ia ordenar', 'La IA ejecuta en el servidor lo que le ordenes 🔒'], ['/ia preguntar', 'Pregúntale a la IA (en tickets cualquiera; fuera de ellos solo mi creador)'],
    ['/verificacion panel', 'Publica el panel de verificación 🛡️'], ['/solicitud-roles', 'Solicita un rol'], ['/publicar', 'Anuncios, noticias y red social']] },
  identidad: { emoji: '🪪', nombre: 'Identidad y personajes', desc: 'Cédula, Personaje 1 y Personaje 2', cmds: [
    ['/cedula crear', 'Crea la cédula de tu Personaje 1 con tu avatar de Roblox'], ['/cedula crear personaje:2 codigo:…', 'Crea la cédula de tu Personaje 2 (necesita un código de un admin)'], ['/personaje ver · cambiar', 'Mira tus 2 personajes y cambia con cuál juegas'], ['/cedula ver', 'Mira tu cédula (o la de otra persona; opción personaje 1/2)'], ['/cedula foto', 'Actualiza la foto de tu cédula'], ['/cedula buscar', 'Buscar por NUIP 🛡️'], ['/cedula eliminar', 'Elimina una cédula 🛡️']] },
  admin: { emoji: '⚙️', nombre: 'Administración', desc: 'Configuración y mantenimiento', cmds: [
    ['/config ver · canal · rol · categoria…', 'Configura el bot 🛡️'], ['/sistema estado · ia-test · backup · reiniciar', 'Salud y mantenimiento 🛡️'], ['/pj2 codigo · lista · revocar', 'Genera códigos de un solo uso para el Personaje 2 🛡️'], ['.pj2', 'Atajo: te manda un código por DM (solo admins) 🛡️'], ['/ia ensenar · lista · olvidar', 'Solo el creador del bot 🔒'], ['/ia documento · documentos · olvidar-doc · canal', 'La IA lee documentos y aprende de ellos (solo el creador) 🔒']] },
};

const menu = (actual) => new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('ayuda:menu').setPlaceholder('📖 Elige una categoría para ver sus comandos')
  .addOptions([{ label: 'Inicio', emoji: '🏠', value: 'inicio', default: actual === 'inicio' }, ...Object.entries(CATS).map(([value, c]) => ({ label: c.nombre, description: c.desc, emoji: c.emoji, value, default: actual === value }))]));

function pagina(k, client) {
  if (k === 'inicio' || !CATS[k]) {
    return emb(C.brand, '📖  Centro de ayuda · Bogota Community RP', `Hola 👋 soy **Bogota Community RP**, el bot de tu servidor de roleplay.\nUsa el menú de abajo para ver los comandos de cada categoría.\n\n${Object.values(CATS).map((c) => `${c.emoji} **${c.nombre}**\n-# ${c.desc}`).join('\n')}\n\n-# 🛡️ requiere permisos · 🔒 solo el creador`).setThumbnail(client.user.displayAvatarURL({ size: 256 }));
  }
  const c = CATS[k];
  return emb(C.brand, `${c.emoji}  ${c.nombre}`, `*${c.desc}*\n${LINEA}\n${c.cmds.map(([cmd, d]) => `**\`${cmd}\`**\n> ${d}`).join('\n\n')}`).setThumbnail(client.user.displayAvatarURL({ size: 128 }));
}

const data = new SlashCommandBuilder().setName('ayuda').setDescription('📖 Lista de comandos del bot');
async function execute(i) { return i.reply({ embeds: [pagina('inicio', i.client)], components: [menu('inicio')], flags: EPH }); }
const components = { async ayuda(i) { const k = i.values[0]; return i.update({ embeds: [pagina(k, i.client)], components: [menu(k)] }); } };
module.exports = { data, execute, components };
