// Base de conocimiento del servidor (RAG ligero, sin dependencias):
//  - archivos knowledge/*.md|txt  (edítalos con las reglas, precios, procesos...; se recargan solos al guardarlos)
//  - /config ia info:...          (texto del admin)
//  - /ia ensenar                  (hechos aprendidos; tienen prioridad)
// Para cada pregunta elige solo los fragmentos relevantes, así cabe MUCHA información sin saturar a la IA.
// También responde SIN IA (respuestaLocal) cuando el proveedor externo no está disponible.
const fs = require('fs');
const path = require('path');
const { db, cfg } = require('../db');
const log = require('./log');

const DIR = path.join(__dirname, '..', 'knowledge');
const STOP = new Set('que como cual cuales cuando donde quien quienes cuanto cuanta cuantos para por con sin los las del unas unos una uno esta este estos estas esto esa ese eso hay puedo puede pueden quiero quieres necesito algo muy mas pero porque pues desde hasta sobre entre tambien segun ante bajo cada todo toda todos todas ser son fue era soy eres estoy estan estas tengo tiene tienen hacer hace hago donde aqui alli ahi hola gracias favor buenas buenos dias tardes noches parce'.split(' '));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const stems = (s) => [...new Set((norm(s).match(/[a-z0-9]{3,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)))];

// ---- troceado en fragmentos ----
function trocear(texto, origen, extra = {}) {
  const limpio = String(texto).replace(/<!--[\s\S]*?-->/g, '').replace(/\r/g, '');
  const out = []; let titulo = '', core = false;
  for (const bloque of limpio.split(/\n(?=#{1,3}\s)/)) {
    const m = /^#{1,3}\s+(.+)/.exec(bloque);
    if (m) { titulo = m[1].replace(/\[siempre\]/i, '').trim(); core = /\[siempre\]/i.test(m[1]); }
    const cuerpo = (m ? bloque.slice(m[0].length) : bloque).trim();
    if (!cuerpo) continue;
    let acc = '';
    const vaciar = () => { const t = acc.trim(); if (t.length > 15) out.push({ titulo, texto: t, core, origen, ...extra }); acc = ''; };
    for (const par of cuerpo.split(/\n{2,}/)) {
      // listas con viñetas (3 o más): la introducción y cada punto son fragmentos propios (respuestas más precisas), salvo en secciones [siempre]
      const lineas = par.split('\n'), esViñeta = (l) => /^\s*[-*]\s/.test(l);
      if (!core && lineas.filter(esViñeta).length >= 3) {
        vaciar(); let intro = [];
        for (const l of lineas) {
          if (esViñeta(l)) { if (intro.length) { acc = intro.join('\n'); vaciar(); intro = []; } const t = l.replace(/^\s*[-*]\s+/, '').trim(); if (t.length > 15) out.push({ titulo, texto: t, core, origen, ...extra }); }
          else if (l.trim()) intro.push(l.trim());
        }
        if (intro.length) { acc = intro.join('\n'); vaciar(); }
        continue;
      }
      if (acc && (acc.length + par.length) > 900) vaciar();
      acc += (acc ? '\n\n' : '') + par;
      if (acc.length > 1400) vaciar();
    }
    vaciar();
  }
  return out;
}

// ---- archivos (con caché por fecha de modificación) ----
let cacheArch = { firma: '', chunks: [] };
function archivos() {
  try {
    if (!fs.existsSync(DIR)) return [];
    const fs_ = fs.readdirSync(DIR).filter((f) => /\.(md|txt)$/i.test(f) && !/^_/.test(f)).sort();
    const firma = fs_.map((f) => `${f}:${fs.statSync(path.join(DIR, f)).mtimeMs}`).join('|');
    if (firma === cacheArch.firma) return cacheArch.chunks;
    const chunks = fs_.flatMap((f) => trocear(fs.readFileSync(path.join(DIR, f), 'utf8'), f));
    cacheArch = { firma, chunks };
    log.info(`Conocimiento: ${chunks.length} fragmentos cargados de ${fs_.length} archivo(s)`);
    return chunks;
  } catch (e) { log.error('saber.archivos', e); return cacheArch.chunks; }
}

// Documentos que le enviaron a la IA (tabla ia_docs): se trocean una sola vez y se guardan en caché por documento
const cacheDocs = new Map();
function chunksDocs(guildId) {
  const filas = db.prepare('SELECT id, nombre, chars, texto FROM ia_docs WHERE guild=? ORDER BY id').all(guildId), vivos = new Set(), out = [];
  for (const d of filas) {
    const k = `${d.id}:${d.chars}`; vivos.add(k);
    if (!cacheDocs.has(k)) cacheDocs.set(k, trocear(d.texto, `doc:${d.nombre}`, { doc: true, docNombre: d.nombre, docId: d.id }));
    out.push(...cacheDocs.get(k));
  }
  if (cacheDocs.size > vivos.size + 20) for (const k of cacheDocs.keys()) if (!vivos.has(k) && /^\d+:/.test(k)) cacheDocs.delete(k);
  return out;
}
const olvidarCacheDocs = () => cacheDocs.clear();

function todos(guildId) {
  const out = [...archivos(), ...chunksDocs(guildId)];
  const info = cfg.get(guildId, 'ia_prompt');
  if (info) out.push(...trocear(info, 'config'));
  for (const f of db.prepare('SELECT id, texto FROM ia_conocimiento WHERE guild=? ORDER BY id DESC LIMIT 200').all(guildId)) out.push({ titulo: 'Aprendido', texto: f.texto, origen: 'aprendido', aprendido: true, id: f.id });
  return out;
}

function puntuar(chunks, consulta) {
  const q = stems(consulta), N = chunks.length || 1;
  const sets = chunks.map((c) => (c._s ||= new Set(stems(`${c.titulo} ${c.texto}`))));   // los fragmentos fijos guardan sus palabras (rápido con documentos grandes)
  const df = new Map(); for (const s of sets) for (const w of s) df.set(w, (df.get(w) || 0) + 1);
  return chunks.map((c, i) => {
    let score = 0, hits = 0;
    const tit = new Set(stems(c.titulo));
    for (const w of q) if (sets[i].has(w)) { hits++; score += Math.log(1 + N / df.get(w)) * (tit.has(w) ? 2 : 1); }
    if (c.aprendido) score *= 1.4;
    return { c, score, hits };
  });
}

// Texto de contexto para el prompt de la IA: núcleo siempre + lo más relevante a la consulta + lo último que se le enseñó
function contexto(guild, consulta, max = 6500) {
  const chunks = todos(guild.id);
  if (!chunks.length) return { texto: '', hits: 0 };
  const fmt = (c) => `${c.aprendido ? '[APRENDIDO] ' : c.doc ? `[DOCUMENTO «${c.docNombre}»] ` : ''}${c.titulo && !c.aprendido ? `**${c.titulo}:** ` : ''}${c.texto}`;
  const usados = new Set(), partes = []; let total = 0;
  const poner = (c) => { if (usados.has(c)) return false; const t = fmt(c); if (total + t.length > max) return false; usados.add(c); partes.push(t); total += t.length; return true; };
  chunks.filter((c) => c.core).forEach(poner);
  const pts = puntuar(chunks, consulta).filter((x) => x.hits > 0).sort((a, b) => b.score - a.score);
  let hits = 0; for (const x of pts.slice(0, 8)) if (poner(x.c)) hits++;
  chunks.filter((c) => c.aprendido).slice(0, 12).forEach(poner);
  return { texto: partes.join('\n\n'), hits };
}

// Respuesta SIN IA: el fragmento que mejor coincide con la pregunta (o null si no hay nada confiable)
function respuestaLocal(guild, consulta) {
  const chunks = todos(guild.id);
  if (!chunks.length) return null;
  const q = stems(consulta); if (!q.length) return null;
  const mejor = puntuar(chunks, consulta).sort((a, b) => b.score - a.score)[0];
  if (!mejor || mejor.hits < Math.min(2, q.length) || mejor.score < 1.2) return null;
  const c = mejor.c;
  return `${c.titulo && !c.aprendido ? `**${c.titulo}**\n` : ''}${c.texto}`.slice(0, 1200);
}

const esPregunta = (t) => /\?|¿/.test(t) || /^\s*(como|que|cual|cuales|cuando|donde|quien|cuanto|cuanta|por que|puedo|se puede|hay|existe|necesito saber|quiero saber|me pueden|pueden)\b/.test(norm(t));
const resumen = () => { const a = archivos(); return { fragmentos: a.length }; };
const resumenDocs = (g) => { const f = db.prepare('SELECT COUNT(*) n, COALESCE(SUM(chars),0) c FROM ia_docs WHERE guild=?').get(g); return { documentos: f.n, caracteres: f.c }; };

module.exports = { contexto, respuestaLocal, esPregunta, resumen, resumenDocs, olvidarCacheDocs, norm, trocear };
