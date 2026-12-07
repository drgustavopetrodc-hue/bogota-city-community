"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { toPng } from "html-to-image";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { formatCardDate, formatExpedition, formatExpiry, formatNuip, formatPlace, money } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import type { Citizen, CitizenForm, SanctionEntry } from "@/lib/types";
import { Badge, PanelCard, RecordsList } from "../panels/shared";
import CitizenCard from "../CitizenCard";
import { CheckIcon, DiscordIcon, DownloadIcon, IdIcon, RefreshIcon } from "../icons";
import { EmptyState, FormField, SectionHeading, SelectField } from "../ui";

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((value) => ({
  value,
  label: value,
}));
const SEX_OPTIONS = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
];

export default function CedulaSection({
  session,
  citizen,
  form,
  loading,
  updateForm,
  generateNuip,
  registerCitizen,
  payFine,
  sanciones,
  notify,
}: {
  session: Session | null;
  citizen: Citizen | null;
  form: CitizenForm;
  loading: boolean;
  updateForm: (field: keyof CitizenForm, value: string) => void;
  generateNuip: () => void;
  registerCitizen: (event: FormEvent<HTMLFormElement>) => void;
  payFine: (recordId: string) => Promise<boolean>;
  sanciones: SanctionEntry[];
  notify: (type: "success" | "error", text: string) => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const [downloading, setDownloading] = useState(false);
  const suspended = sanciones.some((sanction) => sanction.status === "ACTIVA");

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

  const downloadButton = (
    <button type="button" disabled={downloading} onClick={downloadCard} className="btn-ghost w-full">
      <DownloadIcon className="text-base" />
      {downloading ? "Preparando PNG…" : "Descargar credencial PNG"}
    </button>
  );

  if (!session) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Registro civil" title="Cédula de ciudadanía" />
        <EmptyState
          icon={<IdIcon />}
          title="Inicia sesión para tramitar tu cédula"
          text="Tu cédula es única y queda vinculada a tu cuenta de Discord."
          action={
            <button type="button" onClick={() => signIn("discord")} className="btn-discord">
              <DiscordIcon className="text-base" />
              Iniciar sesión con Discord
            </button>
          }
        />
      </div>
    );
  }

  if (citizen) {
    const registros = citizen.registros ?? [];
    const licencias = citizen.licencias ?? [];
    const vehiculos = citizen.vehiculos ?? [];
    const casos = citizen.casos ?? [];
    const datos: [string, string][] = [
      ["NUIP", formatNuip(citizen.nuip)],
      ["Apellidos", citizen.apellidos],
      ["Nombres", citizen.nombres],
      ["Usuario de Roblox", `@${citizen.robloxUsername}`],
      ["Fecha de nacimiento", formatCardDate(citizen.fechaNacimiento)],
      ["Lugar de nacimiento", formatPlace(citizen.lugarNacimiento)],
      ["Estatura", `${citizen.estatura} m`],
      ["Grupo sanguíneo", citizen.rh],
      ["Sexo", citizen.sexo === "F" ? "Femenino" : "Masculino"],
      ["Expedición", formatExpedition(citizen.expedicion)],
      ["Vence", formatExpiry(citizen.expedicion)],
    ];

    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Registro civil" title="Cédula de ciudadanía" />

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="glass w-full space-y-5 p-4 sm:p-6">
            <p className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-300">
              <CheckIcon className="shrink-0 text-lg" />
              Ciudadano registrado y vinculado a Discord
            </p>
            <CitizenCard data={citizen} cardRef={cardRef} />
            {downloadButton}
          </div>

          <aside className="glass p-5 sm:p-6">
            <h2 className="font-display text-lg font-semibold text-white">Datos de la cédula</h2>
            <dl className="mt-4 divide-y divide-white/5">
              {datos.map(([label, value]) => (
                <div key={label} className="py-2.5">
                  <dt className="text-[0.62rem] font-bold uppercase tracking-widest text-slate-500">{label}</dt>
                  <dd
                    className={`mt-0.5 text-sm font-semibold ${
                      label === "NUIP" ? "font-mono text-base text-butter-300" : "text-white"
                    }`}
                  >
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </aside>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-2">
          <PanelCard title="Antecedentes, multas y comparendos">
            <p className="mb-4 text-sm text-slate-400">
              Multas pendientes:{" "}
              <b className={citizen.multas > 0 ? "text-red-300" : "text-emerald-300"}>
                $ {money.format(citizen.multas)} COP
              </b>
            </p>
            <p className="mb-3 text-xs text-slate-500">
              {suspended
                ? "No puedes pagar multas mientras tu acceso al portal esté suspendido."
                : "Paga las multas activas con tu efectivo primero y luego con el saldo bancario."}
            </p>
            <RecordsList
              records={registros}
              onPay={suspended ? undefined : (record) => void payFine(record.id)}
              busy={loading}
            />
          </PanelCard>

          <div className="space-y-6">
            <SanctionsHistory sanctions={sanciones} />
            <PanelCard title="Licencias de conducción">
              {licencias.length === 0 ? (
                <p className="text-sm text-slate-400">Sin licencias.</p>
              ) : (
                <ul className="divide-y divide-white/5">
                  {licencias.map((license) => (
                    <li key={license.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="font-mono text-base font-bold text-butter-300">{license.categoria}</span>
                      <span className="flex items-center gap-3">
                        <span className="text-xs text-slate-500">{formatDate(license.createdAt)}</span>
                        <Badge>{license.estado}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </PanelCard>

            <PanelCard title="Vehículos">
              {vehiculos.length === 0 ? (
                <p className="text-sm text-slate-400">Sin vehículos registrados.</p>
              ) : (
                <ul className="divide-y divide-white/5">
                  {vehiculos.map((car) => (
                    <li key={car.id} className="flex items-center justify-between gap-3 py-3">
                      <span className="min-w-0">
                        <span className="block font-mono text-sm font-bold text-white">{car.placa}</span>
                        <span className="block truncate text-xs text-slate-400">
                          {car.marca} {car.modelo} · {car.color}
                        </span>
                      </span>
                      <Badge>{car.estado}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </PanelCard>

            <PanelCard title="Procesos judiciales">
              {casos.length === 0 ? (
                <p className="text-sm text-slate-400">Sin procesos.</p>
              ) : (
                <ul className="space-y-3">
                  {casos.map((item) => (
                    <li key={item.id} className="glass-soft p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-butter-300">{item.radicado}</span>
                        <Badge>{item.estado}</Badge>
                      </div>
                      <p className="mt-1.5 text-sm font-semibold text-white">{item.titulo}</p>
                      {item.sentencia && <p className="mt-1 text-xs text-slate-300">Sentencia: {item.sentencia}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </PanelCard>
          </div>
        </div>
      </div>
    );
  }

  if (suspended) {
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Registro civil" title="Tramita tu cédula" />
        <SanctionsHistory sanctions={sanciones} />
      </div>
    );
  }

  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Registro civil"
        title="Tramita tu cédula"
        description="Completa tus datos. La credencial se actualiza en vivo mientras escribes."
      />
      <SanctionsHistory sanctions={sanciones} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_1fr]">
        <form onSubmit={registerCitizen} className="glass space-y-5 p-5 sm:p-6">
          <div className="flex items-end gap-3">
            <label className="block flex-1">
              <span className="label">NUIP</span>
              <input
                required
                readOnly
                value={form.nuip}
                aria-describedby="nuip-help"
                className="input cursor-default font-mono text-butter-200"
              />
            </label>
            <button type="button" onClick={generateNuip} className="btn-ghost !px-3.5 !py-2.5" title="Generar otro NUIP">
              <RefreshIcon className="text-base" />
              <span className="sr-only sm:not-sr-only">Otro</span>
            </button>
          </div>
          <p id="nuip-help" className="-mt-3 text-xs text-slate-500">
            Se genera automáticamente con la fecha actual.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <FormField
                label="Usuario de Roblox"
                value={form.robloxUsername}
                onChange={(value) => updateForm("robloxUsername", value)}
                required
              />
            </div>
            <FormField label="Apellidos" value={form.apellidos} onChange={(value) => updateForm("apellidos", value)} required />
            <FormField label="Nombres" value={form.nombres} onChange={(value) => updateForm("nombres", value)} required />
            <FormField label="Fecha de nacimiento" type="date" value={form.fechaNacimiento} onChange={(value) => updateForm("fechaNacimiento", value)} required />
            <FormField label="Lugar de nacimiento" value={form.lugarNacimiento} onChange={(value) => updateForm("lugarNacimiento", value)} required />
            <FormField label="Estatura (m)" value={form.estatura} onChange={(value) => updateForm("estatura", value)} placeholder="1.75" inputMode="decimal" required />
            <SelectField label="Grupo sanguíneo" value={form.rh} onChange={(value) => updateForm("rh", value)} options={BLOOD_TYPES} />
            <div className="sm:col-span-2">
              <SelectField label="Sexo" value={form.sexo} onChange={(value) => updateForm("sexo", value)} options={SEX_OPTIONS} />
            </div>
          </div>

          <div className="glass-soft flex items-center justify-between gap-3 px-4 py-3">
            <p className="label !normal-case !tracking-normal">Expedición automática</p>
            <p className="font-mono text-xs font-bold text-butter-300">
              {form.expedicion || "Calculando fecha…"}
            </p>
          </div>

          <button disabled={loading} type="submit" className="btn-primary w-full !py-3.5">
            {loading ? "Registrando…" : "Emitir cédula única"}
          </button>
        </form>

        <div className="glass space-y-4 p-4 sm:p-6 lg:sticky lg:top-28">
          <div>
            <h2 className="font-display text-lg font-semibold text-white">Vista previa de la credencial</h2>
            <p className="mt-1 text-sm text-slate-400">Así se verá tu cédula al emitirla.</p>
          </div>
          <CitizenCard preview data={{ ...form, robloxAvatarUrl: "" }} cardRef={cardRef} />
          {downloadButton}
        </div>
      </div>
    </div>
  );
}

function SanctionsHistory({ sanctions }: { sanctions: SanctionEntry[] }) {
  const active = sanctions.some((sanction) => sanction.status === "ACTIVA");

  return (
    <PanelCard title="Mis sanciones">
      {active && (
        <p className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">
          Tienes una sanción vigente. Las operaciones y los paneles están suspendidos hasta su vencimiento o revocación.
        </p>
      )}
      {sanctions.length === 0 ? (
        <p className="text-sm text-slate-400">No tienes sanciones registradas.</p>
      ) : (
        <ul className="divide-y divide-white/5">
          {sanctions.map((sanction) => (
            <li key={sanction.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{sanction.status}</Badge>
                <span className="text-xs text-slate-400">Nivel {sanction.nivel}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-200">{sanction.reason}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {formatDate(sanction.createdAt)} · vence {formatDate(sanction.expiresAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </PanelCard>
  );
}