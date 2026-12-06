"use client";

import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";
import { toPng } from "html-to-image";
import type { FormEvent, Ref } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
const CEDULA_BACKGROUND = "/cedula-fondo.webp";

type Tab = "inicio" | "cedula" | "economia";
type Message = { type: "success" | "error"; text: string };
type Transaction = {
  id: string;
  tipo: string;
  monto: number;
  detalle: string;
  createdAt: string;
};
type Citizen = {
  nuip: string;
  nombres: string;
  apellidos: string;
  robloxUsername: string;
  robloxAvatarUrl: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
  efectivo: number;
  banco: number;
  multas: number;
  transacciones: Transaction[];
};
type CitizenForm = {
  nuip: string;
  robloxUsername: string;
  apellidos: string;
  nombres: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
};
type ApiResponse = { citizen?: Citizen; error?: string };

const initialForm: CitizenForm = {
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

const money = new Intl.NumberFormat("es-CO");

function getExpeditionDate() {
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

function createNuip() {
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

async function readResponse(response: Response): Promise<ApiResponse> {
  try {
    return (await response.json()) as ApiResponse;
  } catch {
    return { error: "El servidor devolvio una respuesta invalida." };
  }
}

function PortalContent() {
  const { data: session, status } = useSession();
  const [tab, setTab] = useState<Tab>("inicio");
  const [citizen, setCitizen] = useState<Citizen | null>(null);
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [destinationNuip, setDestinationNuip] = useState("");
  const [amount, setAmount] = useState("");
  const [concept, setConcept] = useState("");
  const cardRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setForm((current) => ({
      ...current,
      nuip: current.nuip || createNuip(),
      expedicion: getExpeditionDate(),
    }));
  }, []);

  const notify = useCallback((type: Message["type"], text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4500);
  }, []);

  useEffect(() => {
    if (status !== "authenticated") {
      setCitizen(null);
      return;
    }

    let active = true;
    fetch("/api/citizen")
      .then(async (response) => {
        const data = await readResponse(response);
        if (!response.ok) throw new Error(data.error ?? "No se pudo cargar tu registro.");
        if (active) setCitizen(data.citizen ?? null);
      })
      .catch((error: unknown) => {
        if (active) {
          notify(
            "error",
            error instanceof Error ? error.message : "No se pudo cargar tu registro.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [status, notify]);

  const generateNuip = () => {
    setForm((current) => ({
      ...current,
      nuip: createNuip(),
    }));
  };

  const registerCitizen = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    const registration = {
      ...form,
      nuip: form.nuip || createNuip(),
      expedicion: getExpeditionDate(),
    };
    setForm((current) => ({
      ...current,
      nuip: registration.nuip,
      expedicion: registration.expedicion,
    }));
    try {
      const response = await fetch("/api/citizen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(registration),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo registrar la cedula.");
      }
      setCitizen(data.citizen);
      notify("success", "Cedula emitida y vinculada a tu cuenta de Discord.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error al registrar la cedula.");
    } finally {
      setLoading(false);
    }
  };

  const operateBank = async (action: "transferir" | "retirar" | "consignar") => {
    setLoading(true);
    try {
      const response = await fetch("/api/economy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accion: action,
          destinoNuip: destinationNuip,
          monto: Number(amount),
          concepto: concept,
        }),
      });
      const data = await readResponse(response);
      if (!response.ok || !data.citizen) {
        throw new Error(data.error ?? "No se pudo completar la operacion.");
      }
      setCitizen(data.citizen);
      setDestinationNuip("");
      setAmount("");
      setConcept("");
      notify("success", "Operacion bancaria registrada correctamente.");
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Error en la operacion bancaria.");
    } finally {
      setLoading(false);
    }
  };

  const copyServerCode = async () => {
    try {
      await navigator.clipboard.writeText("BGRP");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      notify("error", "No se pudo copiar el codigo en este navegador.");
    }
  };

  const updateForm = (field: keyof CitizenForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const downloadCard = async () => {
    const card = cardRef.current;
    if (!card) {
      notify("error", "No se encontro la credencial para descargar.");
      return;
    }

    setDownloading(true);
    try {
      const image = await toPng(card, { cacheBust: true, pixelRatio: 2 });
      const link = document.createElement("a");
      const nuip = (citizen?.nuip ?? form.nuip).replace(/\D/g, "");
      link.download = `credencial-${nuip || "ciudadano"}.png`;
      link.href = image;
      document.body.appendChild(link);
      link.click();
      link.remove();
      notify("success", "Credencial descargada como PNG.");
    } catch (error) {
      console.error("No se pudo generar el PNG de la credencial:", error);
      notify("error", "No se pudo generar la imagen. Intenta de nuevo.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-8 flex flex-col gap-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-xl sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-amber-400">
            Bogota City Community
          </p>
          <p className="mt-1 text-sm text-slate-400">Portal ciudadano y economia</p>
        </div>
        <nav aria-label="Secciones" className="flex flex-wrap gap-2">
          {(["inicio", "cedula", "economia"] as const).map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              aria-current={tab === item ? "page" : undefined}
              className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                tab === item
                  ? "bg-amber-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {item === "inicio" ? "Inicio" : item === "cedula" ? "Cedula" : "Economia"}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          {status === "loading" ? (
            <span className="text-sm text-slate-400">Comprobando sesion...</span>
          ) : session ? (
            <>
              {session.user?.image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={session.user.image}
                  alt=""
                  className="h-9 w-9 rounded-full border border-amber-400"
                />
              )}
              <div className="min-w-0">
                <p className="max-w-40 truncate text-sm font-bold">
                  {session.user?.name ?? session.user?.discordTag}
                </p>
                <p className="text-xs text-slate-400">
                  {citizen ? `C.C. ${citizen.nuip}` : "Sin cedula"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => signOut()}
                className="rounded-lg px-3 py-2 text-xs font-bold text-red-300 hover:bg-slate-800"
              >
                Salir
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => signIn("discord")}
              className="rounded-lg bg-[#5865F2] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#4752C4]"
            >
              Iniciar sesion con Discord
            </button>
          )}
        </div>
      </header>

      {message && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border bg-slate-900 px-4 py-3 text-sm shadow-2xl ${
            message.type === "success"
              ? "border-emerald-500 text-emerald-300"
              : "border-red-500 text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      {tab === "inicio" && (
        <section className="grid gap-6 lg:grid-cols-[1fr_19rem]">
          <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 to-slate-950 p-7 sm:p-10">
            <p className="mb-3 text-sm font-bold uppercase tracking-widest text-amber-400">
              Emergency Response: Liberty County
            </p>
            <h1 className="text-3xl font-black text-white sm:text-5xl">
              Bogota City Community
            </h1>
            <p className="mt-5 max-w-2xl leading-7 text-slate-300">
              Servidor colombiano de roleplay en ER:LC. Inicia sesion con Discord
              para registrar tu credencial y acceder al sistema bancario ciudadano.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <a
                href="roblox://placeId=2534724415&launchData=BOGOTA26"
                className="rounded-xl border border-amber-500/40 bg-red-900 px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-red-800"
              >
                Conectar a Roblox ER:LC
              </a>
              {!session && status !== "loading" && (
                <button
                  type="button"
                  onClick={() => signIn("discord")}
                  className="rounded-xl bg-[#5865F2] px-5 py-3 text-xs font-extrabold uppercase tracking-wider text-white hover:bg-[#4752C4]"
                >
                  Vincular Discord
                </button>
              )}
            </div>
          </div>
          <aside className="space-y-4">
            <div className="rounded-2xl border border-amber-500/30 bg-slate-900 p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">
                Codigo del servidor
              </p>
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="font-mono text-2xl font-black text-amber-400">BOGOTA26</span>
                <button
                  type="button"
                  onClick={copyServerCode}
                  className="rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
                >
                  {copied ? "Copiado" : "Copiar"}
                </button>
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="font-bold text-white">Equipo comunitario</h2>
              <ul className="mt-4 space-y-4 text-sm">
                <li>
                  <p className="font-semibold text-amber-300">Presidente y diseñador Web</p>
                  <p className="text-slate-300">Director Kim</p>
                </li>
                <li>
                  <p className="font-semibold text-amber-300">Presidente</p>
                  <p className="text-slate-300">Sebas</p>
                </li>
                <li>
                  <p className="font-semibold text-amber-300">Vicepresidente</p>
                  <p className="text-slate-300">Juan y Kevin</p>
                </li>
              </ul>
            </div>
          </aside>
        </section>
      )}

      {tab === "cedula" && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8">
          <h1 className="text-2xl font-black text-white">Cedula de ciudadania</h1>
          {!session ? (
            <div className="mt-5 rounded-xl border border-slate-700 bg-slate-950 p-5">
              <p className="text-slate-300">
                Inicia sesion con Discord antes de tramitar tu cedula unica.
              </p>
              <button
                type="button"
                onClick={() => signIn("discord")}
                className="mt-4 rounded-lg bg-[#5865F2] px-4 py-2 text-sm font-bold text-white"
              >
                Iniciar sesion con Discord
              </button>
            </div>
          ) : citizen ? (
            <div className="mt-5 space-y-5">
              <p className="rounded-lg border border-emerald-800 bg-emerald-950/30 px-4 py-3 text-sm font-semibold text-emerald-300">
                Ciudadano registrado y vinculado a Discord
              </p>
              <div className="mx-auto w-full max-w-3xl space-y-3">
                <CitizenCard data={citizen} cardRef={cardRef} />
                <CardDownloadButton
                  downloading={downloading}
                  onClick={downloadCard}
                />
              </div>
            </div>
          ) : (
            <div className="mt-5 space-y-7">
              <form onSubmit={registerCitizen} className="space-y-4">
                <div className="flex items-end gap-3">
                  <label className="flex-1 text-sm font-semibold text-slate-300">
                    NUIP
                    <input
                      required
                      readOnly
                      value={form.nuip}
                      aria-describedby="nuip-help"
                      className="mt-1 w-full cursor-default rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                    />
                    <span id="nuip-help" className="mt-1 block text-xs font-normal text-slate-500">
                      Se genera automáticamente con la fecha actual.
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={generateNuip}
                    className="rounded-lg border border-amber-500/50 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-slate-800"
                  >
                    Generar otro
                  </button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Usuario de Roblox" value={form.robloxUsername} onChange={(value) => updateForm("robloxUsername", value)} required />
                  <FormField label="Apellidos" value={form.apellidos} onChange={(value) => updateForm("apellidos", value)} required />
                  <FormField label="Nombres" value={form.nombres} onChange={(value) => updateForm("nombres", value)} required />
                  <FormField label="Fecha de nacimiento" type="date" value={form.fechaNacimiento} onChange={(value) => updateForm("fechaNacimiento", value)} required />
                  <FormField label="Lugar de nacimiento" value={form.lugarNacimiento} onChange={(value) => updateForm("lugarNacimiento", value)} required />
                  <FormField label="Estatura (m)" value={form.estatura} onChange={(value) => updateForm("estatura", value)} placeholder="1.75" required />
                  <label className="text-sm font-semibold text-slate-300">
                    Grupo sanguineo
                    <select
                      value={form.rh}
                      onChange={(event) => updateForm("rh", event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      {["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((type) => (
                        <option key={type}>{type}</option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm font-semibold text-slate-300">
                    Sexo
                    <select
                      value={form.sexo}
                      onChange={(event) => updateForm("sexo", event.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    >
                      <option value="M">Masculino</option>
                      <option value="F">Femenino</option>
                    </select>
                  </label>
                  <div className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2">
                    <p className="text-sm font-semibold text-slate-300">
                      Fecha de expedicion automatica
                    </p>
                    <p className="mt-1 text-sm font-bold text-amber-300">
                      {form.expedicion || "Calculando fecha..."}
                    </p>
                  </div>
                </div>
                <button
                  disabled={loading}
                  type="submit"
                  className="w-full rounded-lg bg-red-900 py-3 text-sm font-extrabold uppercase tracking-wider text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? "Registrando..." : "Emitir cedula unica"}
                </button>
              </form>

              <div className="mx-auto w-full max-w-3xl space-y-3">
                <div className="mb-3">
                  <h2 className="font-bold text-white">Vista previa de la credencial</h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Los datos se actualizan mientras completas el formulario.
                  </p>
                </div>
                <CitizenCard
                  preview
                  data={{ ...form, robloxAvatarUrl: "" }}
                  cardRef={cardRef}
                />
                <CardDownloadButton
                  downloading={downloading}
                  onClick={downloadCard}
                />
              </div>
            </div>
          )}
        </section>
      )}

      {tab === "economia" && (
        <section className="space-y-5">
          <h1 className="text-2xl font-black text-white">Economia ciudadana</h1>
          {!session ? (
            <p className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-slate-300">
              Inicia sesion con Discord para consultar tu cuenta.
            </p>
          ) : !citizen ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
              <p className="text-slate-300">
                Primero registra tu cedula para abrir una cuenta bancaria.
              </p>
              <button
                type="button"
                onClick={() => setTab("cedula")}
                className="mt-4 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950"
              >
                Tramitar cedula
              </button>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Balance label="Efectivo" value={citizen.efectivo} />
                <Balance label={`Banco (C.C. ${citizen.nuip})`} value={citizen.banco} />
                <Balance label="Multas judiciales" value={citizen.multas} />
              </div>
              <div className="grid gap-5 lg:grid-cols-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <h2 className="mb-4 font-bold text-white">Operaciones bancarias</h2>
                  <div className="space-y-3">
                    <label className="block text-sm text-slate-300">
                      NUIP destinatario (solo transferencias)
                      <input
                        value={destinationNuip}
                        onChange={(event) => setDestinationNuip(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                      />
                    </label>
                    <label className="block text-sm text-slate-300">
                      Monto en COP
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={amount}
                        onChange={(event) => setAmount(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-white"
                      />
                    </label>
                    <label className="block text-sm text-slate-300">
                      Concepto (opcional)
                      <input
                        value={concept}
                        onChange={(event) => setConcept(event.target.value)}
                        maxLength={120}
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                      />
                    </label>
                    <div className="grid grid-cols-3 gap-2 pt-1">
                      <button disabled={loading} onClick={() => operateBank("transferir")} className="rounded-lg bg-amber-500 px-2 py-2 text-xs font-extrabold text-slate-950 disabled:opacity-60">Transferir</button>
                      <button disabled={loading} onClick={() => operateBank("retirar")} className="rounded-lg bg-slate-700 px-2 py-2 text-xs font-bold text-white disabled:opacity-60">Retirar</button>
                      <button disabled={loading} onClick={() => operateBank("consignar")} className="rounded-lg bg-red-900 px-2 py-2 text-xs font-bold text-white disabled:opacity-60">Consignar</button>
                    </div>
                  </div>
                </div>
                <div className="rounded-xl border border-slate-800 bg-slate-900 p-5">
                  <h2 className="mb-4 font-bold text-white">Extracto reciente</h2>
                  {citizen.transacciones.length === 0 ? (
                    <p className="text-sm text-slate-400">Aun no hay transacciones.</p>
                  ) : (
                    <ul className="max-h-96 divide-y divide-slate-800 overflow-y-auto">
                      {citizen.transacciones.map((transaction) => (
                        <li key={transaction.id} className="flex items-start justify-between gap-3 py-3">
                          <div>
                            <p className="text-sm font-semibold text-slate-200">{transaction.detalle}</p>
                            <p className="mt-1 text-xs text-slate-500">{transaction.tipo}</p>
                          </div>
                          <span className={`shrink-0 font-mono text-sm font-bold ${transaction.monto >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {transaction.monto >= 0 ? "+" : "-"} $ {money.format(Math.abs(transaction.monto))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      )}
    </main>
  );
}

function FormField({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
  required = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="text-sm font-semibold text-slate-300">
      {label}
      <input
        type={type}
        required={required}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
      />
    </label>
  );
}

type CitizenCardData = Pick<
  Citizen,
  | "nuip"
  | "nombres"
  | "apellidos"
  | "robloxUsername"
  | "robloxAvatarUrl"
  | "fechaNacimiento"
  | "lugarNacimiento"
  | "estatura"
  | "rh"
  | "sexo"
  | "expedicion"
>;

const MONTHS = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

function formatNuip(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") || "Por asignar";
}

// "1986-02-11" -> "11 FEB 1986"
function formatCardDate(value: string) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value || "Por completar";
  return `${match[3]} ${MONTHS[Number(match[2]) - 1] ?? match[2]} ${match[1]}`;
}

// Acepta "05-DIC-2026 BOGOTA D.C.", "5/12/2026" o "05 DIC 2026, BOGOTA D.C."
function formatExpedition(value: string) {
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
function formatExpiry(value: string) {
  const match = formatExpedition(value).match(/^(\d{2}) ([A-Z]{3}) (\d{4})/);
  if (!match) return "—";
  return `${match[1]} ${match[2]} ${Number(match[3]) + 15}`;
}

function formatPlace(value: string) {
  const v = (value ?? "").trim();
  if (!v) return "—";
  if (/^bogot[aá]\s*(d\.?\s?c\.?)?$/i.test(v)) return "BOGOTA D.C. (CUNDINAMARCA)";
  return v.toUpperCase();
}

const VALUE_FONT = "Roboto, Arial, Helvetica, sans-serif";
const valueStyle = (left: string, top: string, width: string, size = "2.3cqw") => ({
  left,
  top,
  width,
  fontSize: size,
  fontFamily: VALUE_FONT,
  fontWeight: 500,
});

function CitizenCard({
  data,
  preview = false,
  cardRef,
}: {
  data: CitizenCardData;
  preview?: boolean;
  cardRef: Ref<HTMLElement>;
}) {
  const avatar =
    data.robloxAvatarUrl ||
    "https://placehold.co/240x320/f3f4f6/1e3a8a?text=AVATAR+ROBLOX";

  return (
    <article
      ref={cardRef}
      aria-label="Credencial ficticia de roleplay"
      className="relative mx-auto w-full overflow-hidden rounded-[2%] shadow-2xl"
      style={{
        aspectRatio: "1536 / 935",
        containerType: "inline-size",
        backgroundImage: `url("${CEDULA_BACKGROUND}")`,
        backgroundSize: "100% 100%",
        backgroundPosition: "center",
        backgroundRepeat: "no-repeat",
      }}
    >
      {/* NUIP: una sola línea, justo bajo el título */}
      <p
        className="absolute whitespace-nowrap text-black"
        style={{ left: "68.8%", top: "12.1%", fontFamily: VALUE_FONT }}
      >
        <span style={{ fontSize: "2cqw", fontWeight: 400 }}>NUIP </span>
        <span style={{ fontSize: "2.4cqw", fontWeight: 700 }}>{formatNuip(data.nuip)}</span>
      </p>

      {/* Foto principal con fondo gris de estudio */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: "4.15%",
          top: "15.8%",
          width: "33.7%",
          height: "63.0%",
          borderRadius: "4.5%",
          background: "radial-gradient(circle at 50% 35%, #ececec 0%, #cdcdcd 100%)",
        }}
      >
        <img
          src={avatar}
          alt={data.robloxUsername ? `Avatar Roblox de ${data.robloxUsername}` : "Avatar Roblox"}
          crossOrigin="anonymous"
          className="h-full w-full object-cover"
        />
      </div>

      {/* Apellidos */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "17.7%", "46%")}>
        {data.apellidos || "—"}
      </p>

      {/* Nombres */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "30.7%", "46%")}>
        {data.nombres || "—"}
      </p>

      {/* Nacionalidad / Estatura / Sexo */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "43.8%", "17%")}>
        COL
      </p>
      <p className="absolute truncate text-black" style={valueStyle("57.9%", "43.8%", "9%")}>
        {data.estatura ? data.estatura.replace(",", ".") : "—"}
      </p>
      <p className="absolute truncate uppercase text-black" style={valueStyle("68.9%", "43.8%", "6%")}>
        {data.sexo || "—"}
      </p>

      {/* Fecha de nacimiento */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "51.9%", "17%")}>
        {formatCardDate(data.fechaNacimiento)}
      </p>

      {/* G.S. (la etiqueta no viene en el fondo, se dibuja aquí) */}
      <p
        className="absolute whitespace-nowrap"
        style={{
          left: "57.9%",
          top: "48.8%",
          fontSize: "1.75cqw",
          color: "#2a4a9f",
          fontFamily: '"Roboto Condensed", "Arial Narrow", Arial, sans-serif',
          fontStretch: "condensed",
        }}
      >
        G.S.
      </p>
      <p className="absolute truncate uppercase text-black" style={valueStyle("57.9%", "51.9%", "9%")}>
        {data.rh || "—"}
      </p>

      {/* Lugar de nacimiento */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "62.4%", "50%")}>
        {formatPlace(data.lugarNacimiento)}
      </p>

      {/* Fecha y lugar de expedición */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "73.9%", "46%")}>
        {formatExpedition(data.expedicion)}
      </p>

      {/* Fecha de expiración */}
      <p className="absolute truncate uppercase text-black" style={valueStyle("39.0%", "86.1%", "34%")}>
        {formatExpiry(data.expedicion)}
      </p>

      {/* Foto pequeña: marca de seguridad desvanecida en gris */}
      <div
        className="absolute overflow-hidden"
        style={{
          left: "87.3%",
          top: "38.7%",
          width: "6.7%",
          height: "14.5%",
          borderRadius: "45% 45% 12% 12% / 32% 32% 12% 12%",
          opacity: 0.4,
          filter: "grayscale(1) contrast(0.85) brightness(1.15)",
        }}
      >
        <img
          src={avatar}
          alt="Miniatura del avatar Roblox"
          crossOrigin="anonymous"
          className="h-full w-full object-cover"
        />
      </div>

      {/* Firma */}
      <p
        className="absolute truncate italic text-black"
        style={{
          left: "4.0%",
          top: "87.8%",
          width: "30%",
          fontFamily: '"Segoe Script", "Brush Script MT", cursive',
          fontSize: "2.15cqw",
          fontWeight: 400,
        }}
      >
        {[data.nombres, data.apellidos].filter(Boolean).join(" ") || "Firma del ciudadano"}
      </p>

      {/* Aviso discreto, pero visible en la propia credencial para distinguirla de un documento oficial */}
      <span
        className="absolute bottom-[1.5%] right-[2.5%] rounded-sm bg-white/90 px-[0.55%] py-[0.25%] font-bold uppercase tracking-wide text-red-800"
        style={{ fontSize: "0.75cqw" }}
      >
        {preview ? "Vista previa RP · No oficial" : "Credencial RP · No oficial"}
      </span>
    </article>
  );
}

function CardDownloadButton({
  downloading,
  onClick,
}: {
  downloading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={downloading}
      onClick={onClick}
      className="w-full rounded-lg border border-sky-300/30 bg-slate-800 px-4 py-2.5 text-sm font-bold text-sky-100 transition hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
    >
      {downloading ? "Preparando PNG..." : "Descargar credencial PNG"}
    </button>
  );
}

function Balance({ label, value }: { label: string; value: number }) {
  return (
    <article className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{label}</p>
      <p className="mt-2 text-2xl font-black text-amber-300">$ {money.format(value)} COP</p>
    </article>
  );
}

export default function HomePage() {
  return (
    <SessionProvider>
      <PortalContent />
    </SessionProvider>
  );
}