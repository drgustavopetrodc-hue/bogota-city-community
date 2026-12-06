"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { toPng } from "html-to-image";
import type { FormEvent } from "react";
import { useRef, useState } from "react";
import type { Citizen, CitizenForm } from "@/lib/types";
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
  notify,
}: {
  session: Session | null;
  citizen: Citizen | null;
  form: CitizenForm;
  loading: boolean;
  updateForm: (field: keyof CitizenForm, value: string) => void;
  generateNuip: () => void;
  registerCitizen: (event: FormEvent<HTMLFormElement>) => void;
  notify: (type: "success" | "error", text: string) => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const [downloading, setDownloading] = useState(false);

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
    return (
      <div className="stagger space-y-6">
        <SectionHeading eyebrow="Registro civil" title="Cédula de ciudadanía" />
        <div className="glass mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
          <p className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/10 px-4 py-3 text-sm font-semibold text-emerald-300">
            <CheckIcon className="shrink-0 text-lg" />
            Ciudadano registrado y vinculado a Discord
          </p>
          <CitizenCard data={citizen} cardRef={cardRef} />
          {downloadButton}
        </div>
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
