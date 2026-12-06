const { SlashCommandBuilder } = require('discord.js');
const pj = require('../lib/pj');
const { db, eco, insertId } = require('../db');
const { esAdmin } = require('../permisos');
const { C, EPH, money, tarjeta, kv, R } = require('../utils');
const inv = require('../lib/inventario');

const MAX_STOCK = 1000000;
const itemOpt = (o) => o.setName('item').setDescription('Objeto').setAutocomplete(true).setRequired(true);
const stockOpt = (d) => (o) => o.setName('stock').setDescription(d).setMinValue(0).setMaxValue(MAX_STOCK);
const campos = (s) => s
  .addStringOption((o) => o.setName('emoji').setDescription('Emoji del objeto').setMaxLength(40))
  .addStringOption((o) => o.setName('descripcion').setDescription('Descripción corta').setMaxLength(150))
  .addBooleanOption((o) => o.setName('usable').setDescription('¿Se puede usar con /inventario usar?'))
  .addStringOption((o) => o.setName('uso').setDescription('Texto que se muestra al usarlo (ej: "se come la empanada")').setMaxLength(200));

const data = new SlashCommandBuilder().setName('tienda').setDescription('🛒 Tienda de objetos')
  .addSubcommand((s) => s.setName('ver').setDescription('Mira lo que se vende').addBooleanOption((o) => o.setName('todos').setDescription('(Admin) Incluir objetos que no están a la venta y ver ventas')))
  .addSubcommand((s) => s.setName('comprar').setDescription('Compra un objeto con tu efectivo').addStringOption(itemOpt).addIntegerOption((o) => o.setName('cantidad').setDescription('Cantidad (por defecto 1)').setMinValue(1).setMaxValue(inv.MAX_CANT)))
  .addSubcommand((s) => campos(s.setName('crear').setDescription('(Admin) Crea un objeto nuevo')
    .addStringOption((o) => o.setName('nombre').setDescription('Nombre del objeto').setMaxLength(40).setRequired(true))
    .addIntegerOption((o) => o.setName('precio').setDescription('Precio (0 = no se vende, solo lo entrega el staff)').setMinValue(0).setMaxValue(1000000000).setRequired(true))
    .addIntegerOption(stockOpt('Cuántas unidades se pueden vender (si no lo pones, es ilimitado)'))))
  .addSubcommand((s) => campos(s.setName('editar').setDescription('(Admin) Edita un objeto').addStringOption(itemOpt)
    .addIntegerOption((o) => o.setName('precio').setDescription('Nuevo precio (0 = no se vende)').setMinValue(0).setMaxValue(1000000000))
    .addStringOption((o) => o.setName('nombre').setDescription('Nuevo nombre').setMaxLength(40))
    .addIntegerOption(stockOpt('Fija cuántas unidades quedan por vender'))
    .addBooleanOption((o) => o.setName('ilimitado').setDescription('Quitar el límite de stock (se vende sin límite)'))))
  .addSubcommand((s) => s.setName('reponer').setDescription('(Admin) Suma unidades al stock de un objeto').addStringOption(itemOpt)
    .addIntegerOption((o) => o.setName('cantidad').setDescription('Cuántas unidades agregas').setMinValue(1).setMaxValue(MAX_STOCK).setRequired(true)))
  .addSubcommand((s) => s.setName('eliminar').setDescription('(Admin) Elimina un objeto de la tienda').addStringOption(itemOpt));

async function autocomplete(i) {
  const g = i.guild.id, sub = i.options.getSubcommand(), comprar = sub === 'comprar';
  const filas = inv.catalogo(g, { soloVenta: comprar }).filter((f) => !comprar || inv.quedan(f) > 0);   // al comprar no se ofrecen los agotados
  return inv.sugerir(i, filas, (f) => `${f.emoji || '📦'} ${f.nombre}${f.precio ? ` — ${money(f.precio)}` : ''}${inv.quedan(f) !== Infinity ? ` (${inv.quedan(f) > 0 ? `quedan ${f.stock}` : 'AGOTADO'})` : ''}`);
}

async function execute(i) {
  const g = i.guild.id, u = pj.key(g, i.user.id), sub = i.options.getSubcommand();   // u = clave del personaje ACTIVO

  if (sub === 'ver') {
    const admin = i.options.getBoolean('todos') && esAdmin(i.member);
    // disponibles primero; los agotados al final
    const filas = inv.catalogo(g, { soloVenta: !admin }).sort((a, b) => (inv.quedan(b) > 0) - (inv.quedan(a) > 0)).slice(0, 40);
    const linea = (f) => {
      const agotado = inv.quedan(f) <= 0;
      return `${f.emoji || '📦'} **${f.nombre}** · ${f.precio ? `\`${money(f.precio)}\`` : '🔒 *solo staff*'}${inv.textoStock(f) ? ` · ${inv.textoStock(f)}` : ''}${f.usable ? ' · 🍽️ usable' : ''}${admin ? ` · 🧾 vendidos: ${f.vendidos || 0}` : ''}${f.descripcion && !agotado ? `\n-# ${f.descripcion}` : ''}`;
    };
    const desc = filas.length ? filas.map(linea).join('\n') : '🛒 La tienda está vacía por ahora.';
    return i.reply({ embeds: [tarjeta(C.gold, '🛒', 'Tienda del servidor', `${desc}\n\n-# Compra con \`/tienda comprar\` · tus objetos están en \`/inventario ver\``).setThumbnail(i.guild.iconURL({ size: 128 }))], flags: EPH });
  }

  if (sub === 'comprar') {
    const it = inv.buscar(g, i.options.getString('item')), cant = i.options.getInteger('cantidad') || 1;
    if (!it || !it.activo || it.precio <= 0) return R.err(i, 'Ese objeto no está a la venta. Elígelo de la lista que aparece al escribir.');
    const quedan = inv.quedan(it);
    if (quedan <= 0) return R.warn(i, `${inv.fmt(it)} está **agotado** por ahora.`);
    if (cant > quedan) return R.warn(i, `Solo quedan **${quedan}** de ${inv.fmt(it)}.`);
    const total = it.precio * cant, w = eco.get(g, u);
    const motivo = inv.puedeRecibir(g, u, it.id, cant);
    if (motivo) return R.warn(i, `No puedes comprarlo: ${motivo}.`);
    if (w.cash < total) return R.err(i, `No te alcanza: cuesta **${money(total)}** y tienes **${money(w.cash)}** en efectivo.\n-# Puedes retirar del banco con \`/economia retirar\`.`);
    // todo lo siguiente es síncrono (sin esperas): nadie puede comprar la última unidad al mismo tiempo
    eco.add(g, u, 'cash', -total); inv.dar(g, u, it.id, cant); inv.registrarVenta(g, u, it, cant, total);
    const ahora = inv.porId(g, it.id);
    return i.reply({ embeds: [tarjeta(C.ok, '🛒', 'Compra realizada', `${kv([['Comprador', pj.etiqueta(g, u)], ['Objeto', `${cant}× ${inv.fmt(it)}`], ['Total', `**${money(total)}**`], ['Efectivo restante', money(eco.get(g, u).cash)], ['Stock restante', inv.quedan(ahora) === Infinity ? '' : (inv.quedan(ahora) > 0 ? `${ahora.stock}` : '❌ agotado')]])}\n\n-# Míralo en \`/inventario ver\``)], flags: EPH });
  }

  // ---- administración ----
  if (!esAdmin(i.member)) return R.deny(i, 'Solo los administradores pueden gestionar la tienda.');
  const o = i.options;

  if (sub === 'crear') {
    const nombre = o.getString('nombre').trim(), stock = o.getInteger('stock');
    try {
      const r = db.prepare('INSERT INTO items(guild,nombre,emoji,descripcion,precio,usable,uso,stock,vendidos,fecha) VALUES(?,?,?,?,?,?,?,?,0,?)')
        .run(g, nombre, o.getString('emoji') || '', o.getString('descripcion') || '', o.getInteger('precio'), o.getBoolean('usable') ? 1 : 0, o.getString('uso') || '', stock ?? null, Date.now());
      const it = inv.porId(g, insertId(r));
      return i.reply({ embeds: [tarjeta(C.ok, '✅', 'Objeto creado', `${inv.fmt(it)} · ${it.precio ? `\`${money(it.precio)}\`` : '🔒 solo staff'}${it.usable ? ' · usable' : ''}\n${kv([['Stock', stock === null ? '♾️ ilimitado' : `**${stock}** unidades`]])}\n-# ${it.precio ? 'Ya se puede comprar con `/tienda comprar`.' : 'No está a la venta: entrégalo con `/inventario entregar`.'}`)], flags: EPH });
    } catch (e) {
      if (/UNIQUE/i.test(String(e.message))) return R.err(i, `Ya existe un objeto llamado **${nombre}**.`);
      throw e;
    }
  }

  const it = inv.buscar(g, o.getString('item'));
  if (!it || !it.activo) return R.err(i, 'No encontré ese objeto. Elígelo de la lista que aparece al escribir.');

  if (sub === 'reponer') {
    if (inv.quedan(it) === Infinity) return R.info(i, `${inv.fmt(it)} es **ilimitado**. Si quieres limitarlo usa \`/tienda editar stock:\`.`);
    const cant = o.getInteger('cantidad');
    if (it.stock + cant > MAX_STOCK) return R.err(i, `El stock no puede pasar de **${MAX_STOCK.toLocaleString('es-CO')}**.`);
    db.prepare('UPDATE items SET stock=stock+? WHERE id=?').run(cant, it.id);
    return R.ok(i, `Repusiste **${cant}** de ${inv.fmt(it)}. Ahora quedan **${it.stock + cant}**.`);
  }

  if (sub === 'editar') {
    if (o.getBoolean('ilimitado') && o.getInteger('stock') !== null) return R.err(i, 'Elige una sola: `stock` (límite) o `ilimitado`.');
    const nuevo = { nombre: o.getString('nombre')?.trim(), precio: o.getInteger('precio'), emoji: o.getString('emoji'), descripcion: o.getString('descripcion'), usable: o.getBoolean('usable') === null ? null : (o.getBoolean('usable') ? 1 : 0), uso: o.getString('uso'), stock: o.getInteger('stock') };
    const sets = Object.entries(nuevo).filter(([, v]) => v !== null && v !== undefined && v !== '');
    const sql = sets.map(([k]) => `${k}=?`); const valores = sets.map(([, v]) => v);
    if (o.getBoolean('ilimitado')) { sql.push('stock=NULL'); sets.push(['stock', '∞']); }
    if (!sets.length) return R.info(i, 'No cambiaste nada.');
    try { db.prepare(`UPDATE items SET ${sql.join(', ')} WHERE id=?`).run(...valores, it.id); }
    catch (e) { if (/UNIQUE/i.test(String(e.message))) return R.err(i, 'Ya existe otro objeto con ese nombre.'); throw e; }
    return R.ok(i, `Objeto actualizado: ${inv.fmt(inv.porId(g, it.id))} (${sets.map(([k]) => k).join(', ')}).`);
  }

  if (sub === 'eliminar') {
    db.prepare('UPDATE items SET activo=0 WHERE id=?').run(it.id);
    return R.ok(i, `${inv.fmt(it)} ya no está en la tienda.\n-# Quienes ya lo tienen lo conservan en su inventario.`);
  }
}

module.exports = { data, execute, autocomplete };
