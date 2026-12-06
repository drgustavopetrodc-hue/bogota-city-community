// Cliente de Groq a prueba de caídas: varias llaves, varios modelos, reintentos inteligentes,
// enfriamiento con "último recurso" (nunca se rinde sin intentar) y descubrimiento de modelos vigentes.
// Groq usa la API compatible con OpenAI (/chat/completions). Los modelos que acepta cambian con el tiempo
// (los Llama 3.x y Llama 4 ya se retiraron del plan gratis), por eso la lista sale del .env o se descubre sola.
// Si TODO falla devuelve null y lib/llm.js pasa a la respuesta local.
const log = require('./log');
const BASE = (process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, '');
const lista = (v, d = '') => (v || d).split(',').map((s) => s.trim()).filter(Boolean);
const unicos = (a) => [...new Set(a)];
const llaves = () => lista(process.env.GROQ_API_KEYS || process.env.GROQ_API_KEY);

// Modelos de texto (en orden de preferencia) y de visión (fotos). Se cambian con GROQ_MODELS / GROQ_VISION_MODELS.
const TEXTO_FIJOS = ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b', 'openai/gpt-oss-20b'];
const VISION_FIJOS = ['qwen/qwen3.8-27b'];
const base = () => lista(process.env.GROQ_MODELS || process.env.GROQ_MODEL, TEXTO_FIJOS.join(','));
const baseVision = () => lista(process.env.GROQ_VISION_MODELS || process.env.GROQ_VISION_MODEL, VISION_FIJOS.join(','));
let descubiertos = [];
let descubiertosVision = [];
const modelos = () => unicos([...base(), ...descubiertos, ...TEXTO_FIJOS]);
const modelosVision = () => unicos([...baseVision(), ...descubiertosVision]);
const familia = (m) => (/gpt-oss/i.test(m) ? 'oss' : /qwen/i.test(m) ? 'qwen' : 'otro');   // cómo se apaga el "razonar" de cada uno

const mask = (k) => `${k.slice(0, 4)}…${k.slice(-3)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const frio = new Map();        // "llave|modelo" -> hasta cuándo se salta
const sinJson = new Set();     // modelos que rechazaron response_format
const racha = new Map();       // "llave|modelo" -> fallos seguidos (el enfriamiento crece: un modelo caído se salta cada vez más tiempo)
const modoThink = new Map();   // modelo -> 'none' si rechazó los parámetros de razonamiento
let ultimoDescubrir = 0;
const stats = { ok: 0, fallos: 0, ultimoOk: 0, ultimoError: '', ultimoModelo: '' };
const lat = [];
const reg = (ms) => { lat.push(ms); if (lat.length > 20) lat.shift(); };

// máx. 8 llamadas simultáneas (evita ráfagas que disparan el 429)
let activos = 0; const espera = [];
const tomar = () => (activos < 8 ? (activos++, Promise.resolve()) : new Promise((r) => espera.push(r)));
const soltar = () => { const n = espera.shift(); if (n) n(); else activos--; };

const headers = (llave) => ({ 'content-type': 'application/json', authorization: `Bearer ${llave}` });

function extraerJSON(t) {
  if (!t) return null;
  const limpio = String(t).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(limpio); } catch { /* sigue */ }
  const a = limpio.indexOf('{'), b = limpio.lastIndexOf('}');
  if (a >= 0 && b > a) { try { return JSON.parse(limpio.slice(a, b + 1)); } catch { /* nada */ } }
  return null;
}

// Descripción en texto del esquema (se agrega a las instrucciones; el modo JSON de Groq exige que se pida JSON)
function schemaHint(s) {
  const ej = (n) => {
    if (!n) return 'texto';
    const t = String(n.type || '').toUpperCase();
    if (t === 'OBJECT') return `{ ${Object.entries(n.properties || {}).map(([k, v]) => `"${k}": ${ej(v)}`).join(', ')} }`;
    if (t === 'BOOLEAN') return 'true|false';
    if (t === 'NUMBER' || t === 'INTEGER') return 'número';
    if (t === 'ARRAY') return `[${ej(n.items)}]`;
    return '"texto"';
  };
  return `FORMATO DE RESPUESTA OBLIGATORIO: responde ÚNICAMENTE con un objeto JSON válido (sin texto antes ni después, sin \`\`\`) con esta forma: ${ej(s)}. Usa "" o false si no aplica. Escapa bien las comillas y los saltos de línea dentro de los textos.`;
}

// Resumen corto de un error de Groq: mensaje + código
function resumenError(raw) {
  try {
    const e = JSON.parse(raw).error || {};
    return [String(e.message || e.type || '').replace(/\s+/g, ' ').slice(0, 170), e.code ? `(${e.code})` : ''].filter(Boolean).join(' ');
  } catch { return String(raw).replace(/\s+/g, ' ').slice(0, 200); }
}

// "Please try again in 12m3.4s" / "1.5s" / "250ms" -> segundos
function esperaDe(texto) {
  const m = /try again in\s*((?:\d+(?:\.\d+)?\s*(?:ms|h|m|s)\s*)+)/i.exec(texto || '');
  if (!m) return 0;
  let s = 0;
  for (const [, n, u] of m[1].matchAll(/(\d+(?:\.\d+)?)\s*(ms|h|m|s)/gi)) { const v = Number(n); s += u === 'h' ? v * 3600 : u === 'm' ? v * 60 : u === 's' ? v : v / 1000; }
  return Math.ceil(s);
}

/* ───────────────────────── imágenes (visión) ───────────────────────── */
const MIME_OK = /^image\/(png|jpe?g|webp|gif)$/i;
const MAX_B64 = 3_800_000;   // Groq acepta ~4 MB de imagen en base64 por petición
const MAX_IMAGENES = 3;      // límite del modelo de visión

// Devuelve una data-URL que Groq acepte; si la foto es muy pesada o de un formato raro la reduce/convierte a JPEG
async function imagenParaGroq(mime, b64) {
  let m = String(mime || ''), d = String(b64 || '');
  if (!MIME_OK.test(m) || d.length > MAX_B64) {
    try {
      const { createCanvas, loadImage } = require('@napi-rs/canvas');
      const img = await loadImage(Buffer.from(d, 'base64'));
      let esc = Math.min(1, 1600 / Math.max(img.width, img.height));
      for (let n = 0; n < 5; n++) {
        const c = createCanvas(Math.max(1, Math.round(img.width * esc)), Math.max(1, Math.round(img.height * esc)));
        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
        d = c.toBuffer('image/jpeg', 80).toString('base64'); m = 'image/jpeg';
        if (d.length <= MAX_B64) break;
        esc *= 0.7;
      }
    } catch (e) { throw new Error(`No pude preparar la imagen para la IA (${String(e.message || e).slice(0, 80)})`); }
    if (d.length > MAX_B64) throw new Error('La imagen es demasiado pesada para la IA');
  }
  return `data:${m};base64,${d}`;
}

// Convierte el formato interno del bot ({role:'user'|'model', parts:[{text}|{inlineData}]}) al de Groq/OpenAI
async function construirMensajes(o, sistema) {
  const out = [];
  if (sistema) out.push({ role: 'system', content: sistema });
  let imgs = 0;
  for (const c of o.contents || []) {
    const role = c.role === 'model' || c.role === 'assistant' ? 'assistant' : 'user';
    const partes = [];
    for (const p of c.parts || []) {
      if (p.text) partes.push({ type: 'text', text: p.text });
      else if (p.inlineData) {
        const mime = p.inlineData.mimeType || '';
        if (!/^image\//i.test(mime)) throw new Error(`Groq solo lee imágenes, no archivos ${mime || 'de ese tipo'}`);
        if (++imgs > MAX_IMAGENES) continue;
        partes.push({ type: 'image_url', image_url: { url: await imagenParaGroq(mime, p.inlineData.data) } });
      }
    }
    if (!partes.length) continue;
    const content = partes.every((p) => p.type === 'text') ? partes.map((p) => p.text).join('\n') : partes;
    const prev = out[out.length - 1];
    if (prev && prev.role === role && typeof prev.content === 'string' && typeof content === 'string') prev.content += `\n${content}`;
    else out.push({ role, content });
  }
  if (!out.some((m) => m.role !== 'system')) throw new Error('No hay mensaje para enviar a la IA');
  return out;
}

/* ───────────────────────── llamada a un modelo ───────────────────────── */
async function llamar(llave, modelo, o, msgs, conJson, senal, extra = {}) {
  const pide = extra.maxTokens ?? o.maxTokens ?? 900;
  const fam = familia(modelo);
  // Los modelos de Groq "razonan" antes de contestar (más lento y gasta tokens): se baja al mínimo. Si el modelo rechaza el parámetro se manda sin él.
  const razona = fam !== 'otro' && (extra.think ?? modoThink.get(modelo)) !== 'none';
  const holgura = fam === 'oss' ? 1500 : fam === 'qwen' ? 150 : 0;   // gpt-oss cuenta su razonamiento dentro del límite de tokens
  const tope = Math.min(pide + holgura, fam === 'qwen' ? 16384 : 32768);
  const body = { model: modelo, messages: msgs, temperature: o.temperature ?? 0.6, max_completion_tokens: tope, stream: false };
  if (conJson) body.response_format = { type: 'json_object' };
  if (razona && fam === 'oss') { body.reasoning_effort = 'low'; body.include_reasoning = false; }
  else if (razona && fam === 'qwen') body.reasoning_effort = 'none';
  const t0 = Date.now(), lim = o.largo ? (o.timeoutMs ?? 60000) : Math.min(o.timeoutMs ?? 9000, 6000);   // o.largo = documentos/imágenes: pueden tardar más
  let res;
  try {
    res = await fetch(`${BASE}/chat/completions`, {
      method: 'POST', headers: headers(llave), body: JSON.stringify(body),
      signal: senal ? AbortSignal.any([AbortSignal.timeout(lim), senal]) : AbortSignal.timeout(lim),
    });
  } catch (err) { if (err.name !== 'TimeoutError' && err.name !== 'AbortError') err.red = true; throw err; }
  const raw = await res.text();
  if (!res.ok) {
    const e = new Error(`HTTP ${res.status}: ${resumenError(raw)}`);
    e.status = res.status; e.raw = raw; e.retryAfter = Number(res.headers.get('retry-after')) || 0;
    throw e;
  }
  let data; try { data = JSON.parse(raw); } catch { throw new Error('Respuesta no es JSON'); }
  const cand = data.choices?.[0], fin = cand?.finish_reason;
  const texto = String(cand?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  if (!texto) {
    const e = new Error(`Respuesta vacía (${fin || 'sin motivo'})`);
    e.vacio = true; e.truncado = fin === 'length'; throw e;
  }
  if (fin === 'length' && !o.schema && !o.largo && !extra.maxTokens) {   // respuesta cortada a media frase: se reintenta con más espacio
    const e = new Error('Respuesta cortada (length)'); e.vacio = true; e.truncado = true; throw e;
  }
  if (o.schema && !extraerJSON(texto)) {
    const e = new Error(`JSON inválido o cortado (${fin || '?'})`);
    e.vacio = true; e.truncado = fin === 'length'; throw e;
  }
  return { texto, ms: Date.now() - t0 };
}

// Un modelo que seguía sin contestar cuando otro ganó la carrera descansa un rato (si no, se le volvería a dar el primer turno siempre)
function penalizarLento(id) {
  const n = (racha.get(id) || 0) + 1; racha.set(id, n);
  frio.set(id, Date.now() + Math.min(300, 8 * 2 ** Math.min(n - 1, 5)) * 1000);
}

function castigar(id, modelo, ks, i, e) {
  const msg = String(e.message || e);
  stats.ultimoError = `${modelo} (${mask(ks[i])}): ${msg.slice(0, 320)}`;
  const n = (racha.get(id) || 0) + 1; racha.set(id, n);
  const prog = (b) => Math.min(300, b * 2 ** Math.min(n - 1, 5));   // 1.er fallo: base, luego x2 ... tope 5 min
  const raw = e.raw || '';
  let seg = 10;
  if (e.name === 'TimeoutError' || e.name === 'AbortError') seg = prog(8);
  else if (e.status === 429) {
    const w = esperaDe(raw) || e.retryAfter;
    seg = /per day|\bTPD\b|\bRPD\b/i.test(raw) ? Math.min(w || 3600, 12 * 3600) : Math.min(w || 20, 120);   // cuota diaria agotada: no insistir cada minuto
  } else if (e.status === 401 || (e.status === 403 && !/model/i.test(raw))) seg = 900;
  else if (e.status === 403 || e.status === 404 || (e.status === 400 && /decommission|does not exist|model_not_found|not supported/i.test(raw))) {
    for (let k = 0; k < ks.length; k++) frio.set(`${k}|${modelo}`, Date.now() + 6 * 3600e3);   // modelo retirado o sin permiso: se aparta y se buscan otros
    ultimoDescubrir = 0; descubrir().catch(() => {});
    return log.warn('Groq: modelo no disponible', modelo, msg.slice(0, 120));
  } else if (e.status === 413) seg = 30;
  else if (e.status >= 500) seg = prog(10);
  else if (e.status === 400) seg = 20;
  else if (e.vacio || e.red) seg = 0;
  if (seg) frio.set(id, Date.now() + seg * 1000);
  log.warn('Groq falló:', stats.ultimoError);
}

// Busca solos los modelos vigentes que la llave pueda usar (al arrancar y cuando alguno desaparece)
const NO_CHAT = /(whisper|orpheus|tts|guard|safeguard|embed|compound|moderation|distil)/i;
async function descubrir() {
  const ks = llaves(); if (!ks.length || Date.now() - ultimoDescubrir < 3600e3) return;
  ultimoDescubrir = Date.now();
  const r = await fetch(`${BASE}/models`, { headers: headers(ks[0]), signal: AbortSignal.timeout(10000) });
  if (!r.ok) return;
  const j = await r.json();
  const ids = (j.data || []).filter((m) => m.active !== false).map((m) => m.id).filter((id) => id && !NO_CHAT.test(id));
  const pref = (id) => (/gpt-oss|qwen/.test(id) ? 0 : 1);
  const yaVistos = new Set([...base(), ...TEXTO_FIJOS]);
  descubiertos = ids.filter((id) => !yaVistos.has(id)).sort((a, b) => pref(a) - pref(b)).slice(0, 2);
  descubiertosVision = ids.filter((id) => /vision|-vl\b|llama-4|scout|maverick|qwen[\d./-]/i.test(id) && !baseVision().includes(id)).slice(0, 2);
  log.info('Groq: modelos descubiertos', descubiertos, 'visión', descubiertosVision);
}

async function intentar(ks, i, modelo, o, msgs, senal) {
  await tomar();
  try {
    const extra = { think: modoThink.get(modelo) };
    let usar = !!o.schema && !sinJson.has(modelo);
    for (let n = 0; n < 4; n++) {
      try { return await llamar(ks[i], modelo, o, msgs, usar, senal, extra); }
      catch (e) {
        const raw = e.raw || '';
        if (usar && e.status === 400 && /json_validate_failed|failed to generate json/i.test(raw)) { usar = false; continue; }      // esta vez el modelo no armó el JSON: se reintenta sin el modo JSON
        if (usar && e.status === 400 && /response_format|json_object|json mode/i.test(raw)) { sinJson.add(modelo); usar = false; continue; }
        if (e.status === 400 && /reasoning/i.test(raw) && extra.think !== 'none') { extra.think = 'none'; modoThink.set(modelo, 'none'); continue; }
        if (e.truncado && !extra.maxTokens) { extra.maxTokens = (o.maxTokens ?? 900) * 2 + 600; continue; }   // respuesta cortada: reintenta con más espacio
        if (e.red && n === 0) { await sleep(400); continue; }                                                // microcorte de red
        throw e;
      }
    }
    throw new Error('sin respuesta tras reintentos');
  } finally { soltar(); }
}

// Pide a varios modelos "en carrera": si el primero tarda más de hedgeMs, lanza el siguiente en paralelo y gana el que responda primero.
// plazoMs = tope total; si se pasa devuelve null y quien llama pasa al siguiente respaldo.
async function generar(o) {
  const ks = llaves();
  if (!ks.length) { stats.ultimoError = 'No hay GROQ_API_KEY configurada en el .env'; stats.fallos++; return null; }
  const conFoto = (o.contents || []).some((c) => (c.parts || []).some((p) => p.inlineData));
  let msgs;
  try { msgs = await construirMensajes(o, [o.system, o.schema ? schemaHint(o.schema) : ''].filter(Boolean).join('\n\n')); }
  catch (e) { stats.ultimoError = String(e.message || e); stats.fallos++; return null; }
  const todos = [];
  for (const m of conFoto ? modelosVision() : modelos()) for (let i = 0; i < ks.length; i++) todos.push({ i, m, t: frio.get(`${i}|${m}`) || 0 });
  let combos = todos.filter((c) => c.t <= Date.now());
  // ÚLTIMO RECURSO: si todo está en enfriamiento, prueba igual los que vencen antes (nunca se rinde sin intentar)
  if (!combos.length) combos = [...todos].sort((a, b) => a.t - b.t).slice(0, 3);
  const lim = combos.slice(0, o.maxIntentos ?? 10);
  if (!lim.length) { stats.fallos++; return null; }
  const hedge = Math.max(o.hedgeMs ?? 2000, 1500), plazo = o.plazoMs ?? 14000;   // si un modelo falla, el siguiente entra de inmediato; si solo va lento (>2 s) se lanza otro en paralelo y gana el primero

  return new Promise((resolve) => {
    let idx = 0, vivos = 0, fin = false, timerH = null, timerP = null;
    const ctrls = [], enVuelo = new Set(), inicio = new Map();
    const terminar = (v, ganador) => {
      if (fin) return; fin = true; clearTimeout(timerH); clearTimeout(timerP); ctrls.forEach((a) => a.abort());
      if (v) { for (const id of enVuelo) if (id !== ganador && Date.now() - (inicio.get(id) || Date.now()) > 1500) penalizarLento(id); } else stats.fallos++;
      resolve(v);
    };
    timerP = setTimeout(() => {
      stats.ultimoError = stats.ultimoError || 'plazo agotado';
      for (const id of enVuelo) frio.set(id, Date.now() + 10000);   // los lentos descansan 10 s
      terminar(null);
    }, plazo);
    const lanzar = () => {
      if (fin || idx >= lim.length) return;
      const { i, m } = lim[idx++], id = `${i}|${m}`;
      vivos++; enVuelo.add(id); inicio.set(id, Date.now());
      const ac = new AbortController(); ctrls.push(ac);
      clearTimeout(timerH); if (idx < lim.length) timerH = setTimeout(lanzar, idx === 1 ? hedge : Math.max(1000, Math.round(hedge * 0.6)));   // 1.er duplicado a los 2 s, los siguientes cada ~1.2 s
      intentar(ks, i, m, o, msgs, ac.signal)
        .then((r) => { stats.ok++; stats.ultimoOk = Date.now(); stats.ultimoModelo = m; reg(r.ms); frio.delete(id); racha.delete(id); terminar({ ...r, modelo: m }, id); })
        .catch((e) => {
          vivos--; enVuelo.delete(id); if (fin) return;
          castigar(id, m, ks, i, e);
          if (idx < lim.length) { clearTimeout(timerH); setTimeout(lanzar, 100); } else if (vivos === 0) terminar(null);
        });
    };
    lanzar();
  });
}

// Mantiene la conexión con Groq caliente y descubre los modelos vigentes
function calentar() {
  const k = llaves()[0]; if (!k) return;
  descubrir().catch(() => {});
  const ping = () => fetch(`${BASE}/models`, { headers: headers(k), signal: AbortSignal.timeout(8000) }).then((r) => r.arrayBuffer()).catch(() => {});
  ping(); const t = setInterval(ping, 4 * 60 * 1000); t.unref?.();
}

// Comprueba la llave sin gastar cuota de generación (listar modelos no cuenta). Se usa al arrancar.
async function verificar() {
  const ks = llaves(); if (!ks.length) { stats.ultimoError = 'No hay GROQ_API_KEY configurada en el .env'; return { ok: false, error: stats.ultimoError }; }
  const t0 = Date.now();
  try {
    const r = await fetch(`${BASE}/models`, { headers: headers(ks[0]), signal: AbortSignal.timeout(10000) });
    if (r.ok) return { ok: true, ms: Date.now() - t0 };
    const raw = await r.text(); stats.ultimoError = `HTTP ${r.status}: ${resumenError(raw)}`; return { ok: false, error: stats.ultimoError };
  } catch (e) { stats.ultimoError = String(e.message || e); return { ok: false, error: stats.ultimoError }; }
}

// Prueba cada combinación llave/modelo (para /sistema ia-test)
async function probarTodo() {
  const ks = llaves(), out = [];
  const msgs = [{ role: 'user', content: 'Responde solo: ok' }];
  for (const modelo of unicos([...modelos(), ...modelosVision()])) for (let i = 0; i < ks.length; i++) {
    try {
      const r = await llamar(ks[i], modelo, { maxTokens: 20, timeoutMs: 12000 }, msgs, false, null, {});
      frio.delete(`${i}|${modelo}`);
      out.push({ modelo, llave: mask(ks[i]), ok: true, ms: r.ms });
    } catch (e) { out.push({ modelo, llave: mask(ks[i]), ok: false, error: String(e.message).slice(0, 180), status: e.status || 0 }); }
  }
  return out;
}

// Quita los enfriamientos cortos (<2 min) para forzar un reintento real; deja los largos (llave inválida, cuota diaria)
function reiniciarFrio() { const lim = Date.now() + 120000; for (const [k, t] of frio) if (t < lim) frio.delete(k); }

const estado = () => ({
  latenciaMs: lat.length ? Math.round(lat.reduce((s, x) => s + x, 0) / lat.length) : 0,
  claves: llaves().length, modelos: modelos(), vision: modelosVision(), descubiertos, stats: { ...stats },
  enFrio: [...frio.entries()].filter(([, t]) => t > Date.now()).length,
});
module.exports = { generar, extraerJSON, schemaHint, probarTodo, verificar, estado, calentar, reiniciarFrio, hayClaves: () => llaves().length > 0 };
