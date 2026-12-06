// Cédula de ciudadanía (RP) de la República de Colombia (Bogotá D.C.) + foto del avatar de Roblox.
const fs = require('fs');
const path = require('path');
const log = require('./log');

const dirAv = path.join(__dirname, '..', 'data', 'avatars');
fs.mkdirSync(dirAv, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Roblox ---------------- */
async function fetchJSON(url, opts = {}, intentos = 3) {
  for (let n = 0; n < intentos; n++) {
    try {
      const r = await fetch(url, { ...opts, signal: AbortSignal.timeout(8000) });
      if (r.ok) return await r.json();
      if (r.status === 429 || r.status >= 500) { await sleep(600 * (n + 1)); continue; }
      return { __status: r.status };
    } catch { await sleep(500 * (n + 1)); }
  }
  return null;
}
async function descargar(url) {
  for (let n = 0; n < 2; n++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (r.ok) { const b = Buffer.from(await r.arrayBuffer()); if (b.length > 500) return b; }
    } catch { await sleep(400); }
  }
  return null;
}
// → { id, nombre } | { error: 'no_existe' | 'api' }
async function buscarRoblox(usuario) {
  if (!/^[A-Za-z0-9_]{3,20}$/.test(usuario)) return { error: 'no_existe' };
  const r = await fetchJSON('https://users.roblox.com/v1/usernames/users', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ usernames: [usuario], excludeBannedUsers: false }),
  });
  if (!r || r.__status) return { error: 'api' };
  const u = r.data?.[0];
  return u ? { id: String(u.id), nombre: u.name } : { error: 'no_existe' };
}
// Foto del avatar (busto). Usa caché de 24 h y, si Roblox falla, la última copia guardada.
async function avatarBuffer(id, refrescar = false) {
  if (!id) return null;
  const file = path.join(dirAv, `${id}.png`);
  if (!refrescar && fs.existsSync(file) && Date.now() - fs.statSync(file).mtimeMs < 24 * 3600e3) return fs.readFileSync(file);
  for (const tipo of ['avatar-bust', 'avatar-headshot']) {
    for (let n = 0; n < 4; n++) {
      const j = await fetchJSON(`https://thumbnails.roblox.com/v1/users/${tipo}?userIds=${id}&size=420x420&format=Png&isCircular=false`);
      const d = j?.data?.[0];
      if (d?.state === 'Completed' && d.imageUrl) { const b = await descargar(d.imageUrl); if (b) { fs.writeFileSync(file, b); return b; } break; }
      if (d?.state === 'Pending') { await sleep(800); continue; }
      break;
    }
  }
  return fs.existsSync(file) ? fs.readFileSync(file) : null;
}

/* ---------------- Dibujo ---------------- */
let cv = null;
function canvasLib() {
  if (cv !== null) return cv;
  try {
    cv = require('@napi-rs/canvas');
    const f = path.join(__dirname, '..', 'assets', 'fonts');
    cv.GlobalFonts.registerFromPath(path.join(f, 'roboto-latin-400-normal.woff2'), 'HCR400');
    cv.GlobalFonts.registerFromPath(path.join(f, 'roboto-latin-700-normal.woff2'), 'HCR700');
    cv.GlobalFonts.registerFromPath(path.join(f, 'roboto-latin-900-normal.woff2'), 'HCR900');
    cv.GlobalFonts.registerFromPath(path.join(f, 'dancing-script-latin-700-normal.woff2'), 'HCFirma');
  } catch (e) { log.error('Canvas no disponible: la cédula saldrá solo como embed. Ejecuta npm install en el panel.', e); cv = false; }
  return cv;
}
const disponible = () => !!canvasLib();

const S = 1.3, CW = 987, CH = 617;      // la cédula se dibuja en coordenadas locales (0..CW, 0..CH)
const NAVY = '#244a9a', INK = '#1b2236';
const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
const fechaTxt = (d) => `${d.getUTCDate()} ${MESES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;   // ej: 7 MAR 1999

// NUIP colombiano: número de cédula de 10 dígitos con puntos, ej: 1.012.345.678 (rango típico de nacidos 1990-2010)
const fmtNuip = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const nuip = (min = 1000000000, max = 1150000000) => fmtNuip(Math.floor(min + Math.random() * (max - min)));
const esNuip = (t) => /^\d{1,2}\.\d{3}\.\d{3}(\.\d{3})?$/.test(String(t || ''));
const limpiarNuip = (t) => String(t || '').replace(/[^0-9]/g, '');

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function ajustar(ctx, texto, fam, size, maxW) {
  let s = size;
  do { ctx.font = `${s}px ${fam}, sans-serif`; if (ctx.measureText(texto).width <= maxW) break; s -= 1; } while (s > 10);
  return s;
}
function estrella(ctx, cx, cy, R, r, fill) {
  ctx.beginPath();
  for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rad = k % 2 ? r : R; ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function flor(ctx, cx, cy, R, fill) {   // emblema de 8 puntas (estrellitas del fondo)
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = fill;
  for (let k = 0; k < 8; k++) { ctx.rotate(Math.PI / 4); ctx.beginPath(); ctx.ellipse(0, -R * 0.62, R * 0.2, R * 0.5, 0, 0, Math.PI * 2); ctx.fill(); }
  ctx.beginPath(); ctx.arc(0, 0, R * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
// Montañas andinas (siluetas) y sol: decoración del fondo
function montanas(ctx, x, y, s, fill) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.fillStyle = fill;
  ctx.beginPath(); ctx.moveTo(-120, 0); ctx.lineTo(-70, -70); ctx.lineTo(-40, -40); ctx.lineTo(0, -110); ctx.lineTo(45, -45); ctx.lineTo(75, -75); ctx.lineTo(130, 0); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function sol(ctx, cx, cy, R, fill) {
  ctx.save(); ctx.translate(cx, cy); ctx.fillStyle = fill; ctx.strokeStyle = fill; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.5, 0, Math.PI * 2); ctx.fill();
  for (let k = 0; k < 16; k++) { const an = k * Math.PI / 8; ctx.beginPath(); ctx.moveTo(Math.cos(an) * R * 0.65, Math.sin(an) * R * 0.65); ctx.lineTo(Math.cos(an) * R, Math.sin(an) * R); ctx.stroke(); }
  ctx.restore();
}

function fondo(ctx) {
  const g = ctx.createLinearGradient(0, 0, CW, CH);
  g.addColorStop(0, '#fff7d6'); g.addColorStop(0.35, '#fbeaa6'); g.addColorStop(0.7, '#f4ecc4'); g.addColorStop(1, '#dce9f7');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
  const mancha = (x, y, r, c) => { const rg = ctx.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c); rg.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); ctx.fillStyle = rg; ctx.fillRect(0, 0, CW, CH); };
  mancha(120, 60, 330, 'rgba(255,255,255,.85)'); mancha(560, 330, 260, 'rgba(120,170,225,.30)');
  mancha(880, 520, 330, 'rgba(240,190,70,.55)'); mancha(940, 60, 240, 'rgba(150,170,225,.30)');
  // cubos isométricos (hexágonos con aristas) en todo el fondo
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(90,150,190,.17)';
  const a = 26, h = a * Math.sqrt(3) / 2;
  for (let row = -1; row < CH / (h * 2) + 2; row++) for (let col = -1; col < CW / (a * 3) + 2; col++) {
    const cx = col * a * 3 + (row % 2 ? a * 1.5 : 0), cy = row * h * 2;
    ctx.beginPath(); for (let k = 0; k < 6; k++) { const an = Math.PI / 3 * k; ctx.lineTo(cx + Math.cos(an) * a, cy + Math.sin(an) * a); } ctx.closePath(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a, cy); ctx.moveTo(cx, cy); ctx.lineTo(cx - a / 2, cy + h); ctx.moveTo(cx, cy); ctx.lineTo(cx - a / 2, cy - h); ctx.stroke();
  }
  // guilloche naranja abajo a la derecha + ondas turquesa al centro
  ctx.lineWidth = 0.9;
  for (let k = 0; k < 26; k++) {
    ctx.beginPath();
    for (let x = 600; x <= CW; x += 6) { const y = 340 + k * 11 + Math.sin(x / 34 + k * 0.45) * 9 + Math.sin(x / 90 + k * 0.2) * 7; x === 600 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.strokeStyle = 'rgba(232,140,80,.2)'; ctx.stroke();
  }
  for (let k = 0; k < 14; k++) {
    ctx.beginPath();
    for (let x = 330; x <= CW; x += 6) { const y = 255 + k * 6 + Math.sin(x / 55 + k * 0.4) * 12; x === 330 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
    ctx.strokeStyle = 'rgba(60,160,180,.16)'; ctx.stroke();
  }
  // montañas andinas decorativas (azul/ámbar translúcido)
  montanas(ctx, 880, 596, 1.5, 'rgba(40,80,160,.28)'); montanas(ctx, 790, 600, 1.0, 'rgba(230,160,40,.42)');
  // estrellas-flor
  [[663, 248, 15], [767, 248, 15], [882, 242, 15]].forEach(([x, y, r]) => flor(ctx, x, y, r, 'rgba(240,170,60,.7)'));
  // sol tenue arriba a la derecha (imagen latente)
  sol(ctx, 800, 120, 54, 'rgba(60,90,170,.16)');
  // microtexto
  ctx.font = '11px HCR700, sans-serif'; ctx.fillStyle = 'rgba(70,120,160,.17)';
  for (let y = 40; y < 600; y += 22) for (let x = 300 + ((y / 22) % 2) * 50; x < 960; x += 100) { ctx.save(); ctx.translate(x, y); ctx.rotate(-0.25); ctx.fillText('COLOMBIA', 0, 0); ctx.restore(); }
}

function silueta(ctx, x, y, w, h) {
  ctx.fillStyle = '#b8c9d6'; ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.38, w * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(x + w / 2, y + h * 0.95, w * 0.42, h * 0.32, 0, Math.PI, 0); ctx.fill();
}
function dibujarAvatar(ctx, img, x, y, w, h) {
  const sz = Math.max(h * 0.9, w * 1.15); ctx.drawImage(img, x + (w - sz) / 2, y + h - sz + 6, sz, sz);
}
function foto(ctx, img, x, y, w, h, r) {
  ctx.save(); ctx.shadowColor = 'rgba(255,255,255,.95)'; ctx.shadowBlur = 26; ctx.fillStyle = '#fff'; rr(ctx, x, y, w, h, r); ctx.fill(); ctx.restore();
  ctx.save(); rr(ctx, x, y, w, h, r); ctx.clip();
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#e9f2f8');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (img) dibujarAvatar(ctx, img, x, y, w, h); else silueta(ctx, x, y, w, h);
  ctx.restore();
}
function bandera(ctx, x, y, w, h) {   // bandera de Colombia (amarillo 1/2, azul 1/4, rojo 1/4)
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h); ctx.restore();
  ctx.fillStyle = '#fcd116'; ctx.fillRect(x, y, w, h / 2);
  ctx.fillStyle = '#003893'; ctx.fillRect(x, y + h / 2, w, h / 4);
  ctx.fillStyle = '#ce1126'; ctx.fillRect(x, y + (h * 3) / 4, w, h / 4);
}
const titulo = (s) => s.toLowerCase().replace(/(^|\s)\S/g, (m) => m.toUpperCase());
// "Walteros Pérez" → ['WALTEROS', 'PÉREZ'] (como en la cédula colombiana: una línea por apellido / nombre)
const lineas = (t) => { const p = String(t).trim().toUpperCase().split(/\s+/); return p.length < 2 ? [p[0] || ''] : [p[0], p.slice(1).join(' ')]; };

// c = fila de la tabla cedulas; avatar = Buffer | null  →  Buffer PNG
async function render(c, avatar) {
  const lib = canvasLib(); if (!lib) throw new Error('canvas no disponible');
  const { createCanvas, loadImage } = lib;
  const canvas = createCanvas(Math.round(CW * S), Math.round(CH * S)), ctx = canvas.getContext('2d');
  ctx.scale(S, S);
  let img = null; if (avatar) { try { img = await loadImage(avatar); } catch { img = null; } }

  ctx.save(); rr(ctx, 0, 0, CW, CH, 34); ctx.clip();
  fondo(ctx);
  ctx.textBaseline = 'alphabetic';

  // Encabezado
  ctx.fillStyle = NAVY; ctx.font = '25px HCR400, sans-serif'; ctx.fillText('CÉDULA DE', 24, 50); ctx.fillText('CIUDADANÍA', 24, 78);
  bandera(ctx, 208, 28, 72, 48);
  ajustar(ctx, 'REPÚBLICA DE COLOMBIA', 'HCR900', 50, 410);
  ctx.save(); ctx.shadowColor = 'rgba(20,40,110,.25)'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 1.5; ctx.fillStyle = '#1d3f94'; ctx.fillText('REPÚBLICA DE COLOMBIA', 302, 60); ctx.restore();
  ajustar(ctx, 'REGISTRADURÍA NACIONAL DEL ESTADO CIVIL', 'HCR700', 16, 410); ctx.fillStyle = NAVY; ctx.fillText('REGISTRADURÍA NACIONAL DEL ESTADO CIVIL', 302, 84);

  // Foto grande + foto pequeña fantasma
  foto(ctx, img, 62, 118, 226, 340, 30);
  ctx.save(); rr(ctx, 542, 330, 64, 86, 8); ctx.clip();
  ctx.fillStyle = '#f2f6f9'; ctx.fillRect(542, 330, 64, 86);
  if (img) { try { ctx.filter = 'grayscale(1)'; } catch { /* sin filtro */ } ctx.globalAlpha = 0.85; dibujarAvatar(ctx, img, 542, 330, 64, 86); } else silueta(ctx, 542, 330, 64, 86);
  ctx.restore(); ctx.save(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 3; rr(ctx, 542, 330, 64, 86, 8); ctx.stroke(); ctx.restore();

  // Campos
  const etiq = (t, x, y) => { ctx.font = '14.5px HCR700, sans-serif'; ctx.fillStyle = NAVY; ctx.fillText(t, x, y); };
  const val = (t, x, y, max, size = 30, fam = 'HCR400') => { ajustar(ctx, t, fam, size, max); ctx.fillStyle = INK; ctx.fillText(t, x, y); };
  const nacimiento = new Date(`${c.nacimiento}T00:00:00Z`), L = 302, R = 650, nuip_ = c.nuip;
  const ap = lineas(c.apellidos), no = lineas(c.nombres);
  etiq('APELLIDOS', L, 108); val(ap[0], L, 138, 620, 32, 'HCR700'); if (ap[1]) val(ap[1], L, 168, 620, 32, 'HCR700');
  etiq('NOMBRES', L, 199); val(no[0], L, 229, 620, 32, 'HCR700'); if (no[1]) val(no[1], L, 259, 620, 32, 'HCR700');
  etiq('NACIONALIDAD', L, 289); val('COLOMBIANA', L, 320, 225, 32, 'HCR700');
  etiq('SEXO', R, 289); val(c.sexo, R, 320, 90, 32, 'HCR700');
  etiq('G.S. RH', R + 110, 289); val(c.rh, R + 110, 320, 120, 32, 'HCR700');
  etiq('FECHA DE NACIMIENTO', L, 350); val(fechaTxt(nacimiento), L, 380, 225, 32, 'HCR700');
  etiq('LUGAR DE NACIMIENTO', R, 350); val(String(c.lugar_nac || '').toUpperCase(), R, 380, 310, 30, 'HCR700');
  etiq('FECHA DE EXPEDICIÓN', L, 413); val(fechaTxt(new Date(c.expedida)), L, 443, 225, 32, 'HCR700');
  etiq('FECHA DE VENCIMIENTO', R, 413); val(fechaTxt(new Date(c.expira)), R, 443, 300, 32, 'HCR700');

  // Firma del titular
  etiq('FIRMA DEL TITULAR', L, 482);
  const firma = `${titulo(c.nombres.split(' ')[0])} ${titulo(c.apellidos.split(' ')[0])}`;
  ctx.save(); ctx.translate(312, 548); ctx.rotate(-0.05); ajustar(ctx, firma, 'HCFirma', 68, 300); ctx.fillStyle = '#16161a'; ctx.fillText(firma, 0, 0); ctx.restore();
  ctx.strokeStyle = '#16161a'; ctx.lineWidth = 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(312, 560); ctx.quadraticCurveTo(440, 546, 590, 556); ctx.stroke();

  // Estatura y lugar de expedición
  etiq('ESTATURA', R, 482); val(`${c.estatura} m`, R, 512, 100, 26, 'HCR700');
  etiq('EXPEDIDA EN', R, 540); val(String(c.ciudad_exp || 'Bogotá D.C.').toUpperCase(), R, 570, 300, 26, 'HCR700');

  // NUIP
  ctx.font = '15px HCR700, sans-serif'; ctx.fillStyle = NAVY; ctx.fillText('NUIP', 62, 506);
  val(nuip_, 62, 548, 210, 32, 'HCR700');

  // Elemento de tinta variable (OVI) morado
  const og = ctx.createLinearGradient(870, 0, 960, 0); og.addColorStop(0, '#6d2a8f'); og.addColorStop(1, '#8e3fb0');
  ctx.fillStyle = og; ctx.fillRect(872, 456, 90, 44); ctx.fillStyle = '#fff'; ctx.fillRect(872, 456, 90, 4); ctx.fillRect(872, 496, 90, 4);
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(917, 478, 12, 0, Math.PI * 2); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(917, 478, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillRect(878, 476, 18, 4); ctx.fillRect(938, 476, 18, 4);
  ctx.restore();

  ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.10)'; ctx.lineWidth = 1.2; rr(ctx, 0, 0, CW, CH, 34); ctx.stroke(); ctx.restore();
  return canvas.toBuffer('image/png');
}

module.exports = { buscarRoblox, avatarBuffer, render, disponible, fechaTxt, nuip, esNuip, limpiarNuip, run: nuip, esRun: esNuip, limpiarRun: limpiarNuip };
