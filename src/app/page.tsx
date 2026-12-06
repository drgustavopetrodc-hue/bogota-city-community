"use client";

import { SessionProvider, signIn, signOut, useSession } from "next-auth/react";
import { toPng } from "html-to-image";
import type { FormEvent, Ref } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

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
      nuip: String(Math.floor(1_000_000_000 + Math.random() * 9_000_000_000)),
    }));
  };

  const registerCitizen = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    try {
      const response = await fetch("/api/citizen", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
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
      await navigator.clipboard.writeText("BOGOTA26");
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
              Servidor de simulacion colombiana. Inicia sesion con Discord para
              registrar tu cedula unica y acceder al sistema bancario ciudadano.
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
                      value={form.nuip}
                      onChange={(event) => updateForm("nuip", event.target.value)}
                      placeholder="Numero de identificacion"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={generateNuip}
                    className="rounded-lg border border-amber-500/50 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-slate-800"
                  >
                    Generar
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
                  <FormField label="Expedicion" value={form.expedicion} onChange={(value) => updateForm("expedicion", value)} required />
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

function formatNuip(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") || "Por asignar";
}

function formatCardDate(value: string) {
  if (!value) return "Por completar";
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("es-CO", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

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
    "https://placehold.co/240x320/10233f/e2e8f0?text=AVATAR";

  return (
    <article
      ref={cardRef}
      aria-label="Credencial ciudadana"
      className="relative isolate overflow-hidden rounded-2xl border border-sky-200/20 bg-gradient-to-br from-slate-800 via-slate-900 to-blue-950 p-4 shadow-2xl shadow-black/30 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 opacity-20 [background-image:radial-gradient(circle_at_80%_20%,#38bdf8_0,transparent_35%),radial-gradient(circle_at_10%_90%,#f59e0b_0,transparent_30%)]"
      />
      <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.24em] text-sky-300 sm:text-xs">
            Bogota City Community
          </p>
          <h3 className="mt-1 text-lg font-black uppercase tracking-wide text-white sm:text-xl">
            Credencial ciudadana
          </h3>
          <p className="mt-1 text-[10px] uppercase tracking-widest text-slate-400">
            Identidad de Bogota City Community
          </p>
        </div>
        <span className="max-w-32 rounded-md border border-amber-300/60 bg-amber-300/10 px-2 py-1 text-center text-[9px] font-black uppercase leading-tight tracking-wider text-amber-200 sm:max-w-none sm:text-[10px]">
          {preview ? "Vista previa" : "Credencial activa"}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-[88px_minmax(0,1fr)] gap-4 sm:grid-cols-[124px_minmax(0,1fr)] sm:gap-6">
        <div className="space-y-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={avatar}
            alt={
              data.robloxUsername
                ? `Avatar de Roblox de ${data.robloxUsername}`
                : "Espacio para el avatar del ciudadano"
            }
            className="aspect-[3/4] w-full rounded-lg border border-white/20 bg-slate-800 object-cover"
          />
          <p className="truncate text-center text-[9px] font-bold uppercase tracking-wide text-slate-400">
            {data.robloxUsername || "Avatar Roblox"}
          </p>
        </div>

        <div className="min-w-0 space-y-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-slate-400">
              Numero de identificacion
            </p>
            <p className="mt-0.5 break-all font-mono text-xl font-black tracking-wider text-amber-300 sm:text-2xl">
              {formatNuip(data.nuip)}
            </p>
          </div>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            <CardField label="Apellidos" value={data.apellidos} />
            <CardField label="Nombres" value={data.nombres} />
            <CardField label="Nacimiento" value={formatCardDate(data.fechaNacimiento)} />
            <CardField label="Lugar" value={data.lugarNacimiento} />
            <CardField label="Estatura · RH" value={`${data.estatura || "—"} m · ${data.rh || "—"}`} />
            <CardField label="Sexo" value={data.sexo || "—"} />
            <CardField label="Expedicion" value={data.expedicion} />
          </div>
          <div className="border-t border-white/10 pt-2">
            <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
              Firma
            </p>
            <p
              className="mt-0.5 min-h-8 truncate text-2xl italic text-amber-100 sm:text-3xl"
              style={{ fontFamily: '"Segoe Script", "Brush Script MT", cursive' }}
            >
              {[data.nombres, data.apellidos].filter(Boolean).join(" ") ||
                "Nombre del usuario"}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-3">
        <p className="text-[9px] font-extrabold uppercase tracking-[0.16em] text-slate-400 sm:text-[10px]">
          Documento de la comunidad · No reemplaza una identificacion oficial
        </p>
        <div aria-hidden="true" className="flex h-1.5 w-14 overflow-hidden rounded-full">
          <span className="w-1/3 bg-yellow-400" />
          <span className="w-1/3 bg-blue-400" />
          <span className="w-1/3 bg-red-400" />
        </div>
      </div>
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

function CardField({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[9px] font-bold uppercase tracking-[0.14em] text-slate-400">
        {label}
      </p>
      <p className="break-words text-xs font-semibold text-slate-100 sm:text-sm">
        {value || "Por completar"}
      </p>
    </div>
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
