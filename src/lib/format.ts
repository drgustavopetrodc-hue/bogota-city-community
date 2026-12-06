import type { ApiResponse, CitizenForm } from "./types";

export const money = new Intl.NumberFormat("es-CO");

export const initialForm: CitizenForm = {
  nuip: "",
  robloxUsername: "",
  apellidos: "",
  nombres: "",
  fechaNacimiento: "",
  lugarNacimiento: "",
  estatura: "",
  rh: "O+",
  sexo: "M",
  expedicion: "",
};

export function getExpeditionDate() {
  const date = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
    .format(new Date())
    .replace(/\./g, "")
    .replace(/ /g, "-")
    .toLocaleUpperCase("es-CO");

  return `${date} BOGOTA D.C.`;
}

export function createNuip() {
  const dateParts = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) =>
    dateParts.find((datePart) => datePart.type === type)?.value;
  const year = part("year");
  const month = part("month");
  const day = part("day");
  if (!year || !month || !day) {
    throw new Error("No se pudo generar el NUIP.");
  }

  const randomValue = new Uint32Array(1);
  globalThis.crypto.getRandomValues(randomValue);
  const suffix = String(randomValue[0] % 10_000).padStart(4, "0");
  return `${year}${month}${day}${suffix}`;
}

export async function readResponse(response: Response): Promise<ApiResponse> {
  try {
    return (await response.json()) as ApiResponse;
  } catch {
    return { error: "El servidor devolvio una respuesta invalida." };
  }
}

/* ---------- Formato de la credencial ---------- */

const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

export function formatNuip(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") || "Por asignar";
}

// "1986-02-11" -> "11 FEB 1986"
export function formatCardDate(value: string) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value || "Por completar";
  return `${match[3]} ${MONTHS[Number(match[2]) - 1] ?? match[2]} ${match[1]}`;
}

// Acepta "05-DIC-2026 BOGOTA D.C.", "5/12/2026" o "05 DIC 2026, BOGOTA D.C."
export function formatExpedition(value: string) {
  if (!value) return "—";
  const numeric = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (numeric) {
    const month = MONTHS[Number(numeric[2]) - 1] ?? numeric[2];
    return `${numeric[1].padStart(2, "0")} ${month} ${numeric[3]}, BOGOTA D.C.`;
  }
  const text = value.match(/^(\d{1,2})[-\s/]+([A-Za-zÁ-ú]+)\.?[-\s/]+(\d{4})/);
  if (text) {
    return `${text[1].padStart(2, "0")} ${text[2].toUpperCase().slice(0, 3)} ${text[3]}, BOGOTA D.C.`;
  }
  return value.toUpperCase();
}

// Expiración = expedición + 15 años (para volver a lo anterior, reemplaza por "NO APLICA")
export function formatExpiry(value: string) {
  const match = formatExpedition(value).match(/^(\d{2}) ([A-Z]{3}) (\d{4})/);
  if (!match) return "—";
  return `${match[1]} ${match[2]} ${Number(match[3]) + 15}`;
}

export function formatPlace(value: string) {
  const v = (value ?? "").trim();
  if (!v) return "—";
  if (/^bogot[aá]\s*(d\.?\s?c\.?)?$/i.test(v)) return "BOGOTA D.C. (CUNDINAMARCA)";
  return v.toUpperCase();
}
