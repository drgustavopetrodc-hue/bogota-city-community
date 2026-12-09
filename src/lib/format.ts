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

function expeditionDateParts(value: string) {
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})(?:T|$)/);
  if (iso) {
    if (!value.includes("T")) {
      return { year: Number(iso[1]), month: Number(iso[2]), day: Number(iso[3]) };
    }
    const parts = new Intl.DateTimeFormat("en", {
      timeZone: "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((item) => item.type === type)?.value;
    const year = part("year");
    const month = part("month");
    const day = part("day");
    if (year && month && day) {
      return { year: Number(year), month: Number(month), day: Number(day) };
    }
  }

  const numeric = value.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (numeric) {
    return { day: Number(numeric[1]), month: Number(numeric[2]), year: Number(numeric[3]) };
  }

  const text = value.match(/^(\d{1,2})[-\s/]+([A-Za-zÁ-ú]+)\.?[-\s,\/]*(\d{4})/);
  if (text) {
    const monthIndex = MONTHS.indexOf(text[2].toUpperCase().slice(0, 3));
    if (monthIndex >= 0) {
      return { day: Number(text[1]), month: monthIndex + 1, year: Number(text[3]) };
    }
  }
  return null;
}

export function formatExpedition(value: string) {
  if (!value) return "—";
  const parts = expeditionDateParts(value);
  if (!parts) return value.toUpperCase();
  const month = MONTHS[parts.month - 1];
  if (!month) return "—";
  return `${parts.day} ${month}, BOGOTA D.C.`;
}

export function formatExpiry(value: string, expirationDate?: string) {
  const parts = expirationDate
    ? expeditionDateParts(expirationDate)
    : expeditionDateParts(value);
  if (!parts || !MONTHS[parts.month - 1]) return "—";
  const expiry = expirationDate
    ? new Date(Date.UTC(parts.year, parts.month - 1, parts.day))
    : new Date(Date.UTC(parts.year + 10, parts.month - 1, parts.day));
  const month = MONTHS[expiry.getUTCMonth()];
  return `${expiry.getUTCDate()} ${month} ${expiry.getUTCFullYear()}`;
}

export function formatPlace(value: string) {
  const v = (value ?? "").trim();
  if (!v) return "—";
  if (/^bogot[aá]\s*(d\.?\s?c\.?)?$/i.test(v)) return "BOGOTA D.C. (CUNDINAMARCA)";
  return v.toUpperCase();
}
