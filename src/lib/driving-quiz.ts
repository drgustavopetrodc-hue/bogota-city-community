export const PASSING_SCORE = 8;

const QUESTIONS = [
  {
    id: "traffic-agent",
    question: "Si las indicaciones de un agente de tránsito contradicen el semáforo, ¿qué debes hacer?",
    options: ["Seguir el semáforo", "Obedecer al agente de tránsito", "Continuar si no vienen vehículos"],
    answer: 1,
  },
  {
    id: "red-light",
    question: "¿Qué debes hacer ante una luz roja del semáforo?",
    options: ["Detenerte antes de la línea de detención", "Acelerar para cruzar rápido", "Tocar la bocina y continuar"],
    answer: 0,
  },
  {
    id: "pedestrian-crossing",
    question: "Al acercarte a un paso peatonal con personas cruzando, debes:",
    options: ["Pitar para que esperen", "Pasar antes de que lleguen a tu carril", "Detenerte y cederles el paso"],
    answer: 2,
  },
  {
    id: "seat-belt",
    question: "¿Cuál es la conducta correcta respecto al cinturón de seguridad?",
    options: ["Usarlo solo en carretera", "Usarlo durante el recorrido y pedir a los ocupantes que también lo usen", "Usarlo únicamente si hay un control"],
    answer: 1,
  },
  {
    id: "alcohol",
    question: "¿Qué debes hacer si has consumido alcohol y necesitas desplazarte?",
    options: ["Conducir despacio", "Esperar unos minutos y conducir", "No conducir y buscar un medio de transporte seguro"],
    answer: 2,
  },
  {
    id: "phone",
    question: "¿Cómo debes usar el teléfono mientras conduces?",
    options: ["No manipularlo mientras conduces; detenerte en un lugar seguro si necesitas usarlo", "Leer mensajes en los semáforos", "Usarlo con una sola mano"],
    answer: 0,
  },
  {
    id: "turn-signal",
    question: "Antes de cambiar de carril o girar, debes:",
    options: ["Girar primero y señalizar después", "Señalizar con anticipación y verificar que la maniobra sea segura", "Confiar en que los demás te vean"],
    answer: 1,
  },
  {
    id: "emergency-vehicle",
    question: "Al escuchar una sirena de un vehículo de emergencia, debes:",
    options: ["Facilitar su paso de forma segura", "Seguirlo para avanzar más rápido", "Frenar de inmediato en cualquier lugar"],
    answer: 0,
  },
  {
    id: "safe-distance",
    question: "¿Por qué es importante mantener una distancia prudente con el vehículo de adelante?",
    options: ["Para impedir que otros cambien de carril", "Para poder usar el teléfono", "Para tener tiempo de reaccionar y frenar con seguridad"],
    answer: 2,
  },
  {
    id: "motorcycle-helmet",
    question: "Si conduces una motocicleta, ¿qué elemento de protección debes usar correctamente?",
    options: ["Gorra y gafas oscuras", "Casco de seguridad abrochado", "Solo una chaqueta gruesa"],
    answer: 1,
  },
] as const;

export function getPublicQuestions() {
  return QUESTIONS.map(({ id, question, options }) => ({ id, question, options }));
}

export function gradeAnswers(value: unknown) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const answers = value as Record<string, unknown>;
  if (Object.keys(answers).length !== QUESTIONS.length) return null;

  let score = 0;
  for (const question of QUESTIONS) {
    const answer = answers[question.id];
    if (typeof answer !== "number" || !Number.isInteger(answer) || answer < 0 || answer >= question.options.length) return null;
    if (answer === question.answer) score += 1;
  }
  return score;
}
