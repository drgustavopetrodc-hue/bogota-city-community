"use client";

import type { Tab } from "@/lib/types";
import { CarIcon, ClipboardIcon, ShieldIcon } from "../icons";
import { SectionHeading } from "../ui";

const TRAMITES: {
  title: string;
  description: string;
  action: string;
  target: Tab;
  Icon: typeof ShieldIcon;
}[] = [
  {
    title: "Registrar licencia",
    description: "Presenta el examen y envía la solicitud a la Secretaría de Movilidad.",
    action: "Ir a Movilidad",
    target: "movilidad",
    Icon: CarIcon,
  },
  {
    title: "Presentar denuncia",
    description: "Abre Google y selecciona el servicio ciudadano de la Fiscalía.",
    action: "Abrir Fiscalía en Google",
    target: "google",
    Icon: ClipboardIcon,
  },
  {
    title: "Comprar SOAT",
    description: "Compra o renueva el SOAT para uno de tus vehículos.",
    action: "Ir a SOAT",
    target: "soat",
    Icon: ShieldIcon,
  },
  {
    title: "Comprar tecnomecánica",
    description: "Compra o renueva la revisión tecnomecánica en la tienda.",
    action: "Ir a Tienda",
    target: "tienda",
    Icon: ClipboardIcon,
  },
];

export default function TramitesSection({ onTab }: { onTab: (tab: Tab) => void }) {
  return (
    <div className="stagger space-y-6">
      <SectionHeading
        eyebrow="Servicios ciudadanos"
        title="Trámites"
        description="Elige un trámite para abrir la aplicación correspondiente."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {TRAMITES.map(({ title, description, action, target, Icon }) => (
          <button
            key={title}
            type="button"
            onClick={() => onTab(target)}
            className="glass group flex min-h-40 flex-col items-start p-5 text-left transition hover:-translate-y-0.5 hover:border-butter-300/30 hover:bg-white/[0.06]"
          >
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-blue-300/15 bg-blue-400/10 text-xl text-blue-200">
              <Icon />
            </span>
            <span className="mt-4 font-display text-lg font-semibold text-white">{title}</span>
            <span className="mt-1 flex-1 text-sm leading-5 text-slate-400">{description}</span>
            <span className="mt-4 text-xs font-bold uppercase tracking-wider text-butter-300 group-hover:text-white">
              {action} →
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
