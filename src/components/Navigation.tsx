"use client";

import { signIn, signOut } from "next-auth/react";
import type { Session } from "next-auth";
import { useEffect, useState } from "react";
import type { ComponentType, SVGProps } from "react";
import type { Citizen, Tab } from "@/lib/types";
import {
  ButterflyLogo,
  CarIcon,
  ClipboardIcon,
  DiscordIcon,
  GoogleIcon,
  HomeIcon,
  IdIcon,
  ShieldIcon,
  SettingsIcon,
  StoreIcon,
  WalletIcon,
  WhatsAppIcon,
} from "./icons";

export const TABS: {
  id: Tab;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { id: "inicio", label: "Inicio", Icon: HomeIcon },
  { id: "google", label: "Google", Icon: GoogleIcon },
  { id: "whatsapp", label: "WhatsApp", Icon: WhatsAppIcon },
  { id: "economia", label: "Bancolombia", Icon: WalletIcon },
  { id: "cedula", label: "Registraduría", Icon: IdIcon },
  { id: "ponal", label: "PONAL", Icon: ShieldIcon },
  { id: "movilidad", label: "Movilidad", Icon: CarIcon },
  { id: "soat", label: "SOAT", Icon: ShieldIcon },
  { id: "tienda", label: "Tienda", Icon: StoreIcon },
  { id: "concesionario", label: "Concesionario", Icon: CarIcon },
  { id: "inventario", label: "Mi inventario", Icon: ClipboardIcon },
  { id: "tramites", label: "Trámites", Icon: ClipboardIcon },
  { id: "configuracion", label: "Configuración", Icon: SettingsIcon },
];

type HeaderProps = {
  tabs: typeof TABS;
  tab: Tab | null;
  onTab: (tab: Tab) => void;
  session: Session | null;
  status: "loading" | "authenticated" | "unauthenticated";
  citizen: Citizen | null;
};

export function Header({ session, status, citizen, onTab }: HeaderProps) {
  return (
    <header className="windows-topbar">
      <button type="button" className="windows-brand" onClick={() => onTab("inicio")} aria-label="Bogota City, escritorio">
        <span className="windows-brand-mark"><ButterflyLogo /></span>
        <span>
          <strong>Bogota City</strong>
          <small>COMUNIDAD · ESCRITORIO CIUDADANO</small>
        </span>
      </button>
      <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex">
        <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(74,222,128,.8)]" />
        Windows 11 · Bogotá D.C.
      </div>
      <UserMenu session={session} status={status} citizen={citizen} />
    </header>
  );
}

function UserMenu({
  session,
  status,
  citizen,
}: Pick<HeaderProps, "session" | "status" | "citizen">) {
  if (status === "loading") {
    return <span className="windows-user-loading">Cargando perfil…</span>;
  }

  if (!session) {
    return (
      <button type="button" onClick={() => signIn("discord")} className="windows-login">
        <DiscordIcon />
        <span>Conectar Discord</span>
      </button>
    );
  }

  return (
    <div className="windows-user">
      {session.user?.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={session.user.image} alt="" className="windows-user-avatar" />
      ) : (
        <span className="windows-user-avatar windows-user-fallback">
          {(session.user?.name ?? "U").slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="hidden min-w-0 sm:block">
        <strong>{session.user?.name ?? session.user?.discordTag}</strong>
        <small>{citizen ? `C.C. ${citizen.nuip}` : "Cuenta conectada"}</small>
      </span>
      <button type="button" onClick={() => signOut()} className="windows-signout">
        Salir
      </button>
    </div>
  );
}

/** Barra inferior inspirada en la barra de tareas de Windows 11. */
export function MobileNav({
  tabs,
  pinnedApps,
  tab,
  onTab,
  onHome,
  startMenuOpen,
  onToggleStart,
}: Pick<HeaderProps, "tabs" | "tab" | "onTab"> & {
  pinnedApps: Tab[];
  onHome: () => void;
  startMenuOpen: boolean;
  onToggleStart: () => void;
}) {
  const pinnedTabs = tabs.filter(({ id }) => pinnedApps.includes(id));

  return (
    <nav aria-label="Barra de tareas" className="windows-taskbar">
      <button
        type="button"
        aria-label="Pantalla de inicio"
        onClick={onHome}
        className="mobile-home-button"
      >
        <HomeIcon />
      </button>
      <button
        type="button"
        aria-label="Abrir aplicaciones"
        aria-expanded={startMenuOpen}
        onClick={onToggleStart}
        className={`windows-start-button ${startMenuOpen ? "is-active" : ""}`}
      >
        <span className="windows-desktop-start-mark"><WindowsMark /></span>
        <span className="mobile-apps-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
          </svg>
        </span>
      </button>
      {pinnedTabs.length > 0 && <span className="windows-taskbar-divider" />}
      <div className="windows-taskbar-apps">
        {pinnedTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-current={tab === id ? "page" : undefined}
            onClick={() => onTab(id)}
            className={`windows-taskbar-app ${tab === id ? "is-active" : ""}`}
          >
            <Icon />
          </button>
        ))}
      </div>
      <div className="windows-tray" aria-label="Estado del sistema">
        <span className="hidden sm:inline">ESP</span>
        <span className="windows-tray-network" aria-hidden="true">◉</span>
        <span className="windows-tray-battery" aria-hidden="true">▰</span>
        <Clock />
      </div>
    </nav>
  );
}

function Clock() {
  const [dateTime, setDateTime] = useState({ time: "", date: "" });

  useEffect(() => {
    const updateTime = () => {
      const current = new Date();
      const time = new Intl.DateTimeFormat("es-CO", {
          timeZone: "America/Bogota",
          hour: "2-digit",
          minute: "2-digit",
        }).format(current);
      const date = new Intl.DateTimeFormat("es-CO", {
        timeZone: "America/Bogota",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(current);
      setDateTime({ time, date });
    };
    updateTime();
    const interval = window.setInterval(updateTime, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  return (
    <span className="windows-clock">
      <time>{dateTime.time || "--:--"}</time>
      <small>{dateTime.date || "--/--/----"}</small>
    </span>
  );
}

function WindowsMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M2 4.8 10.7 3.6v8H2V4.8Zm9.7-1.4L22 2v9.6h-10.3V3.4ZM2 12.9h8.7v8L2 19.7v-6.8Zm9.7 0H22V22l-10.3-1.4v-7.7Z" />
    </svg>
  );
}
