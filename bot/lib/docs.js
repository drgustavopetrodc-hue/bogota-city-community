// Lector de documentos para la IA (sin dependencias externas).
//   Texto plano: txt, md, csv, tsv, json, log, xml, yml, html, rtf, código  ·  Office: docx, pptx, xlsx, odt (se abren como ZIP)
//   PDF: primero se intenta leer el texto del propio PDF; si es un escaneo/imagen se pide como imagen (Groq solo lee imágenes, no PDF)
//   Imágenes (png, jpg, webp): la IA de visión transcribe el texto y describe lo importante
// extraerAdjunto(att) -> { texto, tipo, via }  |  lanza Error con un mensaje claro para el usuario
const zlib = require('zlib');
const llm = require('./llm');
const log = require('./log');

const MAX_BYTES = 15 * 1024 * 1024;     // tamaño máximo del archivo
const MAX_CHARS = 400000;               // texto máximo que se guarda por documento
const TEXTO = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'log', 'xml', 'yml', 'yaml', 'ini', 'cfg', 'conf', 'html', 'htm', 'rtf', 'js', 'ts', 'py', 'lua', 'luau', 'java', 'c', 'cpp', 'cs', 'php', 'sql', 'css']);
const IMAGEN = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' };
const ext = (n) => (/\.([a-z0-9]+)$/i.exec(String(n || '')) || [])[1]?.toLowerCase() || '';

/* ───────────────────────── ZIP mínimo (docx / pptx / xlsx / odt) ───────────────────────── */
function leerZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('El archivo no es un ZIP/Office válido');
  const total = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  const out = new Map();
  for (let n = 0; n < total && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const metodo = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), elen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const nombre = buf.toString('utf8', p + 46, p + 46 + nlen);
    out.set(nombre, () => {
      const lnlen = buf.readUInt16LE(off + 26), lelen = buf.readUInt16LE(off + 28), ini = off + 30 + lnlen + lelen, datos = buf.subarray(ini, ini + csize);
      return metodo === 0 ? datos : zlib.inflateRawSync(datos, { maxOutputLength: 80 * 1024 * 1024 });
    });
    p += 46 + nlen + elen + clen;
  }
  return out;
}
const entidades = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const leer = (zip, nombre) => zip.get(nombre)?.().toString('utf8') || '';

function docx(buf) {
  const zip = leerZip(buf), xml = leer(zip, 'word/document.xml');
  if (!xml) throw new Error('No encontré el contenido del Word');
  const texto = xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<[^>]+>/g, '');
  return entidades(texto);
}
function pptx(buf) {
  const zip = leerZip(buf), slides = [...zip.keys()].filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  return slides.map((k, i) => `## Diapositiva ${i + 1}\n${entidades(leer(zip, k).replace(/<\/a:p>/g, '\n').replace(/<[^>]+>/g, ''))}`).join('\n\n');
}
function odt(buf) { const zip = leerZip(buf); return entidades(leer(zip, 'content.xml').replace(/<text:tab\/>/g, '\t').replace(/<\/text:(p|h)>/g, '\n').replace(/<[^>]+>/g, '')); }
function xlsx(buf) {
  const zip = leerZip(buf);
  const comp = [...leer(zip, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => entidades(m[1].replace(/<[^>]+>/g, '')));
  const hojas = [...zip.keys()].filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k)).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
  const nombres = [...leer(zip, 'xl/workbook.xml').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => entidades(m[1]));
  return hojas.map((k, i) => {
    const filas = [...leer(zip, k).matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map((r) => [...r[1].matchAll(/<c([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map((c) => {
      const t = /t="(\w+)"/.exec(c[1])?.[1], v = /<v>([\s\S]*?)<\/v>/.exec(c[2] || '')?.[1], inl = /<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] || '')?.[1];
      return t === 's' && v != null ? (comp[Number(v)] || '') : t === 'inlineStr' ? entidades(inl || '') : entidades(v || '');
    }).join(' | ')).filter((f) => f.replace(/[\s|]/g, ''));
    return `## Hoja: ${nombres[i] || i + 1}\n${filas.join('\n')}`;
  }).join('\n\n');
}

/* ───────────────────────── PDF (texto embebido) ───────────────────────── */
function decodificarPDFTexto(s) {
  return s.replace(/\\([nrtbf()\\])/g, (_, c) => ({ n: '\n', r: '\r', t: '\t', b: '', f: '' }[c] ?? c)).replace(/\\(\d{1,3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
}
function pdfLocal(buf) {
  const bin = buf.toString('latin1'), partes = [];
  for (const m of bin.matchAll(/stream\r?\n/g)) {
    const ini = m.index + m[0].length, fin = bin.indexOf('endstream', ini); if (fin < 0) continue;
    let datos = buf.subarray(ini, fin);
    try { datos = zlib.inflateSync(datos, { maxOutputLength: 30 * 1024 * 1024 }); } catch { try { datos = zlib.inflateSync(buf.subarray(ini, fin - 1)); } catch { continue; } }
    const t = datos.toString('latin1'); if (!/BT[\s\S]*?ET/.test(t)) continue;
    let linea = '';
    for (const bt of t.matchAll(/BT([\s\S]*?)ET/g)) {
      for (const op of bt[1].matchAll(/\[((?:[^\]\\]|\\.)*)\]\s*TJ|\(((?:[^()\\]|\\.)*)\)\s*(?:Tj|'|")|(T\*|(?:Td|TD|Tm)\b)/g)) {
        if (op[1] != null) linea += [...op[1].matchAll(/\(((?:[^()\\]|\\.)*)\)|(-?\d+(?:\.\d+)?)/g)].map((x) => (x[1] != null ? decodificarPDFTexto(x[1]) : Number(x[2]) < -250 ? ' ' : '')).join('');
        else if (op[2] != null) linea += decodificarPDFTexto(op[2]);
        else linea += '\n';
      }
      linea += '\n';
    }
    partes.push(linea);
  }
  const texto = partes.join('\n').replace(/[^\S\n]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  // si más de la mitad son caracteres raros, el PDF usa fuentes codificadas: no sirve
  const raros = (texto.match(/[^\p{L}\p{N}\s.,;:¿?¡!()\-–—"'%$€/@#&+=*_\[\]{}<>°ºª]/gu) || []).length;
  return texto.length > 40 && raros / texto.length < 0.15 ? texto : '';
}

/* ───────────────────────── IA de visión (imágenes) ───────────────────────── */
async function conVision(buf, mime, tipo) {
  if (!llm.hayClaves()) throw new Error(`No pude leer ese ${tipo} sin la IA (falta GROQ_API_KEY o está caída)`);
  const r = await llm.generar({
    system: 'Eres un lector de documentos. Transcribe TODO el texto del archivo en español u otro idioma original, en orden, conservando títulos, listas y tablas (con " | " entre columnas). Si hay imágenes o gráficos importantes, descríbelos en una línea entre corchetes. No resumas, no comentes, no agregues nada que no esté en el archivo.',
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data: buf.toString('base64') } }, { text: 'Transcribe el contenido completo de este archivo.' }] }],
    maxTokens: 16000, temperature: 0, largo: true, timeoutMs: 90000, plazoMs: 150000, hedgeMs: 60000, maxIntentos: 6,
  });
  if (!r?.texto) throw new Error(`No pude leer el ${tipo} ahora mismo (la IA no respondió). Intenta de nuevo en un momento.`);
  return r.texto;
}

/* ───────────────────────── entrada principal ───────────────────────── */
async function descargar(url) {
  let ultimo;
  for (let n = 0; n < 3; n++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const len = Number(r.headers.get('content-length') || 0);
      if (len > MAX_BYTES) throw new Error('El archivo pesa más de 15 MB');
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > MAX_BYTES) throw new Error('El archivo pesa más de 15 MB');
      return buf;
    } catch (e) { ultimo = e; if (/15 MB/.test(e.message)) throw e; await new Promise((s) => setTimeout(s, 700 * (n + 1))); }
  }
  throw new Error(`No pude descargar el archivo (${ultimo?.message || 'error de red'})`);
}

const limpiarTexto = (t) => String(t || '').replace(/\r/g, '').replace(/\u0000/g, '').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim().slice(0, MAX_CHARS);
const sinHtml = (h) => entidades(h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ''));
const sinRtf = (r) => r.replace(/\\par[d]?/g, '\n').replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\[a-z]+-?\d* ?/gi, '').replace(/[{}]/g, '');

async function extraerBuffer(buf, nombre, mime = '') {
  const e = ext(nombre);
  let texto = '', tipo = e || 'archivo', via = 'local';
  if (TEXTO.has(e) || /^text\//.test(mime)) {
    texto = buf.toString('utf8');
    if (texto.includes('\ufffd') && !/utf-?8/i.test(mime)) texto = buf.toString('latin1');
    if (e === 'html' || e === 'htm') texto = sinHtml(texto); else if (e === 'rtf') texto = sinRtf(texto);
    else if (e === 'json') { try { texto = JSON.stringify(JSON.parse(texto), null, 1); } catch { /* se deja tal cual */ } }
  } else if (e === 'docx') texto = docx(buf);
  else if (e === 'pptx') texto = pptx(buf);
  else if (e === 'xlsx' || e === 'xlsm') texto = xlsx(buf);
  else if (e === 'odt' || e === 'ods' || e === 'odp') texto = odt(buf);
  else if (e === 'pdf' || mime === 'application/pdf') {
    tipo = 'pdf'; texto = pdfLocal(buf);
    if (texto.length < 80) throw new Error('Ese PDF parece un escaneo (no trae texto) y la IA de Groq no lee PDF directamente. Envíalo como capturas/imágenes (png, jpg, webp) o pega el texto.');
  } else if (IMAGEN[e] || /^image\//.test(mime)) {
    tipo = 'imagen'; texto = await conVision(buf, IMAGEN[e] || mime, 'imagen'); via = 'ia';
  } else if (e === 'doc' || e === 'xls' || e === 'ppt') throw new Error(`Los archivos .${e} antiguos no se pueden leer; guárdalo como .${e}x o PDF`);
  else {
    // desconocido: si parece texto, se lee como texto
    const muestra = buf.subarray(0, 4000).toString('utf8');
    if (muestra.includes('\u0000') || (muestra.match(/\ufffd/g) || []).length > 5) throw new Error(`No sé leer archivos .${e || 'sin extensión'}. Acepto: txt, md, csv, json, docx, pptx, xlsx, pdf e imágenes`);
    texto = buf.toString('utf8');
  }
  texto = limpiarTexto(texto);
  if (texto.length < 3) throw new Error('El archivo no tiene texto que pueda leer (¿está vacío o es un escaneo ilegible?)');
  return { texto, tipo, via };
}

async function extraerAdjunto(att) {
  if (att.size > MAX_BYTES) throw new Error(`**${att.name}** pesa más de 15 MB`);
  const buf = await descargar(att.url);
  try { return await extraerBuffer(buf, att.name, att.contentType || ''); }
  catch (e) { log.warn(`docs: no pude leer ${att.name}: ${e.message}`); throw e; }
}

module.exports = { extraerAdjunto, extraerBuffer, MAX_CHARS };
