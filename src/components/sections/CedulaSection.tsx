"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { toPng } from "html-to-image";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import { formatCardDate, formatExpedition, formatExpiry, formatNuip, formatPlace } from "@/lib/format";
import { formatDate } from "@/lib/panelApi";
import type { Citizen, CitizenForm, SanctionEntry } from "@/lib/types";
import { Badge, PanelCard } from "../panels/shared";
import CitizenCard from "../CitizenCard";
import { CheckIcon, DiscordIcon, DownloadIcon, IdIcon, RefreshIcon } from "../icons";
import { EmptyState, FormField, SectionHeading, SelectField } from "../ui";
import AntecedentsSection from "./AntecedentsSection";
import LicenseApplicationSection from "./LicenseApplicationSection";
import CitizenJudicialForms from "@/components/judicial/CitizenJudicialForms";
import SanctionsHistory from "./SanctionsHistory";
import CitizenInventorySection from "./CitizenInventorySection";
import CitizenVehiclesSection from "./CitizenVehiclesSection";
import VehiclePermitSection from "./VehiclePermitSection";

const BLOOD_TYPES = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"].map((value) => ({
  value,
  label: value,
}));
const SEX_OPTIONS = [
  { value: "M", label: "Masculino" },
  { value: "F", label: "Femenino" },
];

type CiudadaniaProps = {
  session: Session | null;
  citizen: Citizen | null;
  activeCharacter: 1 | 2;
  hasSecondCharacter: boolean;
  switchCharacter: (slot: 1 | 2) => Promise<boolean>;
  form: CitizenForm;
  loading: boolean;
  updateForm: (field: keyof CitizenForm, value: string) => void;
  generateNuip: () => void;
  registerCitizen: (event: FormEvent<HTMLFormElement>) => void;
  registerSecondCharacter: (event: FormEvent<HTMLFormElement>, code: string) => void;
  purchaseVehicle: (catalogId: string, color: string) => Promise<boolean>;
  purchaseVehiclePermit: (vehicleId: string, type: "SOAT" | "TECNOMECANICA") => Promise<boolean>;
  payFine: (recordId: string) => Promise<boolean>;
  sanciones: SanctionEntry[];
  notify: (type: "success" | "error", text: string) => void;
};

type Subsection = "cedula" | "antecedentes" | "inventario" | "vehiculos" | "tramites";
type Tramite = "licencia" | "denuncia" | "soat" | "tecnomecanica";

export default function CedulaSection(props: CiudadaniaProps) {
  const [subsection, setSubsection] = useState<Subsection>("cedula");
  const [tramite, setTramite] = useState<Tramite | null>(null);
  const suspended = props.sanciones.some((sanction) => sanction.status === "ACTIVA");
  const sections: { id: Subsection; label: string }[] = [
    { id: "cedula", label: "Cédula" },
    { id: "antecedentes", label: "Antecedentes" },
    { id: "inventario", label: "Mi inventario" },
    { id: "vehiculos", label: "Mis vehículos" },
    { id: "tramites", label: "Trámites" },
  ];

  if (!props.session) return <CedulaContent {...props} />;

  const selectSection = (next: Subsection) => {
    setSubsection(next);
    if (next !== "tramites") setTramite(null);
  };

  return (
    <div className="stagger space-y-6">
      <SectionHeading eyebrow="Servicios ciudadanos" title="Ciudadanía" description="Consulta tu información y realiza trámites ciudadanos." />
      <div role="tablist" aria-label="Subsecciones de Ciudadanía" className="flex flex-wrap gap-1 rounded-xl bg-black/25 p-1 sm:inline-flex">
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            role="tab"
            aria-selected={subsection === section.id}
            onClick={() => selectSection(section.id)}
            className={`rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
              subsection === section.id ? "bg-butter-300 text-ink-950" : "text-slate-300 hover:bg-white/10"
            }`}
          >
            {section.label}
          </button>
        ))}
      </div>
      {subsection === "cedula" && <CedulaContent {...props} />}
      {subsection === "antecedentes" && (
        <AntecedentsSection
          citizen={props.citizen}
          sanctions={props.sanciones}
          suspended={suspended}
          loading={props.loading}
          payFine={props.payFine}
        />
      )}
      {subsection === "inventario" && <CitizenInventorySection citizen={props.citizen} />}
      {subsection === "vehiculos" && (
        <CitizenVehiclesSection
          citizen={props.citizen}
          loading={props.loading}
          purchaseVehicle={props.purchaseVehicle}
        />
      )}
      {subsection === "tramites" && (
        <TramitesSection
          {...props}
          suspended={suspended}
          tramite={tramite}
          setTramite={setTramite}
        />
      )}
    </div>
  );
}

function TramitesSection({
  citizen,
  loading,
  suspended,
  notify,
  purchaseVehiclePermit,
  tramite,
  setTramite,
}: CiudadaniaProps & {
  suspended: boolean;
  tramite: Tramite | null;
  setTramite: (tramite: Tramite | null) => void;
}) {
  if (!tramite) {
    const options: { id: Tramite; title: string; description: string }[] = [
      { id: "licencia", title: "Registrar licencia", description: "Presenta el examen y envía la solicitud de licencia de conducción." },
      { id: "denuncia", title: "Presentar denuncia", description: "Abre el formulario de denuncia para la Fiscalía." },
      { id: "soat", title: "Comprar SOAT", description: "Compra o renueva el SOAT de uno de tus vehículos." },
      { id: "tecnomecanica", title: "Comprar tecnomecánica", description: "Compra o renueva la revisión tecnomecánica de un vehículo." },
    ];
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            onClick={() => setTramite(option.id)}
            className="glass p-5 text-left transition hover:border-butter-300/30 hover:bg-white/[0.06]"
          >
            <span className="block font-display text-lg font-semibold text-white">{option.title}</span>
            <span className="mt-2 block text-sm leading-6 text-slate-400">{option.description}</span>
            <span className="mt-4 inline-block text-xs font-bold uppercase tracking-wider text-butter-300">
              Abrir trámite →
            </span>
          </button>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <button type="button" className="btn-ghost" onClick={() => setTramite(null)}>
        ← Volver a trámites
      </button>
      {tramite === "licencia" && (
        <LicenseApplicationSection
          citizenExists={Boolean(citizen)}
          suspended={suspended}
          notify={notify}
        />
      )}
      {tramite === "denuncia" && <CitizenJudicialForms />}
      {tramite === "soat" && (
        <VehiclePermitSection
          citizen={citizen}
          loading={loading}
          type="SOAT"
          purchasePermit={purchaseVehiclePermit}
        />
      )}
      {tramite === "tecnomecanica" && (
        <VehiclePermitSection
          citizen={citizen}
          loading={loading}
          type="TECNOMECANICA"
          purchasePermit={purchaseVehiclePermit}
        />
      )}
    </div>
  );
}

function CedulaContent({
  session,
  citizen,
  activeCharacter,
  hasSecondCharacter,
  switchCharacter,
  form,
  loading,
  updateForm,
  generateNuip,
  registerCitizen,
  registerSecondCharacter,
  sanciones,
  notify,
}: Omit<CiudadaniaProps, "payFine">) {
  const cardRef = useRef<HTMLElement>(null);
  const [downloading, setDownloading] = useState(false);
  const [pj2Code, setPj2Code] = useState("");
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
    const licencias = citizen.licencias ?? [];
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
      ["Expedición", formatExpedition(citizen.createdAt)],
      ["Vence", formatExpiry(citizen.createdAt, citizen.fechaExpiracion)],
    ];

    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Registro civil" title="Cédula de ciudadanía" />
        <p className="rounded-xl border border-butter-300/20 bg-butter-300/5 px-4 py-3 text-sm text-butter-100">
          Personaje activo: <strong>Personaje {activeCharacter}</strong>
        </p>
        {hasSecondCharacter && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cambiar personaje activo">
            <span className="mr-2 text-sm text-slate-400">Cambiar personaje:</span>
            {([1, 2] as const).map((slot) => (
              <button
                key={slot}
                type="button"
                aria-pressed={activeCharacter === slot}
                disabled={loading || activeCharacter === slot}
                onClick={() => void switchCharacter(slot)}
                className={`rounded-lg px-4 py-2 text-sm font-bold transition ${
                  activeCharacter === slot
                    ? "bg-butter-300 text-ink-950"
                    : "bg-white/10 text-slate-200 hover:bg-white/15 disabled:opacity-50"
                }`}
              >
                Personaje {slot}
              </button>
            ))}
          </div>
        )}

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_21rem_18rem]">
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

          <div className="lg:col-span-2 xl:col-span-1">
            <PanelCard title="Licencias y permisos">
              <p className="mb-3 text-xs text-slate-400">
                Permisos de conducción asociados a esta cédula.
              </p>
              {licencias.length === 0 ? (
                <p className="text-sm text-slate-400">No hay licencias o permisos registrados.</p>
              ) : (
                <ul className="divide-y divide-white/5">
                  {licencias.map((license) => (
                    <li key={license.id} className="flex items-center justify-between gap-3 py-3">
                      <span>
                        <span className="block font-mono text-base font-bold text-butter-300">
                          {license.categoria}
                        </span>
                        <span className="mt-1 block text-xs text-slate-500">
                          Emitida {formatDate(license.createdAt)}
                        </span>
                      </span>
                      <Badge>{license.estado}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </PanelCard>
          </div>
        </div>

        {!hasSecondCharacter && (
          <PanelCard title="Crear Personaje 2">
              <p className="mb-4 text-sm text-slate-400">
                Ingresa el código de un solo uso emitido por el bot con <code>/pj2 codigo</code>.
                Este personaje tendrá su propia cédula, saldo y expediente.
              </p>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  registerSecondCharacter(event, pj2Code);
                }}
                className="grid gap-4 sm:grid-cols-2"
              >
                <label className="block sm:col-span-2">
                  <span className="label">Código PJ2</span>
                  <input
                    required
                    value={pj2Code}
                    onChange={(event) => setPj2Code(event.target.value)}
                    className="input font-mono uppercase"
                    placeholder="PJ2-XXXX-XXXX"
                  />
                </label>
                <label className="block">
                  <span className="label">NUIP</span>
                  <input readOnly value={form.nuip} className="input cursor-default font-mono text-butter-200" />
                </label>
                <FormField label="Usuario de Roblox" value={form.robloxUsername} onChange={(value) => updateForm("robloxUsername", value)} required />
                <FormField label="Apellidos" value={form.apellidos} onChange={(value) => updateForm("apellidos", value)} required />
                <FormField label="Nombres" value={form.nombres} onChange={(value) => updateForm("nombres", value)} required />
                <FormField label="Fecha de nacimiento" type="date" value={form.fechaNacimiento} onChange={(value) => updateForm("fechaNacimiento", value)} required />
                <FormField label="Lugar de nacimiento" value={form.lugarNacimiento} onChange={(value) => updateForm("lugarNacimiento", value)} required />
                <FormField label="Estatura (m)" value={form.estatura} onChange={(value) => updateForm("estatura", value)} placeholder="1.75" inputMode="decimal" required />
                <SelectField label="Grupo sanguíneo" value={form.rh} onChange={(value) => updateForm("rh", value)} options={BLOOD_TYPES} />
                <SelectField label="Sexo" value={form.sexo} onChange={(value) => updateForm("sexo", value)} options={SEX_OPTIONS} />
                <button
                  disabled={loading || !pj2Code.trim()}
                  type="submit"
                  className="btn-primary sm:col-span-2"
                >
                  {loading ? "Creando…" : "Crear Personaje 2"}
                </button>
              </form>
          </PanelCard>
        )}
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
              {form.expedicion ? formatExpedition(form.expedicion) : "Calculando fecha…"}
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