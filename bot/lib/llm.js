// Capa de IA: SOLO Groq (API compatible con OpenAI). Salta de modelo en modelo (gpt-oss, Qwen y los que descubre solo)
// hasta que uno responda; el modelo que cae o va lento se aparta un rato (cada vez más) para no perder tiempo en él.
// Si ninguno responde: pausa breve, se reinician los enfriamientos cortos y un último intento. Si aun así falla devuelve null
// y quien llama responde con la base de conocimiento local (lib/saber.js).
const groq = require('./groq');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function generar(o) {
  const t0 = Date.now(), total = o.plazoMs ?? 14000;
  let r = await groq.generar({ ...o, plazoMs: Math.round(total * 0.7) });
  if (r || !groq.hayClaves()) return r || null;
  const resto = total - (Date.now() - t0);
  if (resto > 3500) {
    await sleep(500);
    groq.reiniciarFrio();
    r = await groq.generar({ ...o, plazoMs: resto - 500 });
  }
  return r || null;
}

const estado = () => ({ ...groq.estado(), hayIA: groq.hayClaves() });
module.exports = { generar, extraerJSON: groq.extraerJSON, schemaHint: groq.schemaHint, probarTodo: groq.probarTodo, verificar: groq.verificar,
  estado, calentar: groq.calentar, reiniciarFrio: groq.reiniciarFrio, hayClaves: groq.hayClaves };
