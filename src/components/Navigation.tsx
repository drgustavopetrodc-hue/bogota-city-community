"use client";

import { signIn, signOut } from "next-auth/react";
import type { Session } from "next-auth";
import type { ComponentType, SVGProps } from "react";
import type { Citizen, Tab } from "@/lib/types";
import { ButterflyLogo, DiscordIcon, HomeIcon, IdIcon, ShieldIcon, WalletIcon } from "./icons";

export const TABS: {
  id: Tab;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}[] = [
  { id: "inicio", label: "Inicio", Icon: HomeIcon },
  { id: "cedula", label: "Ciudadanía", Icon: IdIcon },
  { id: "economia", label: "Economía", Icon: WalletIcon },
  { id: "paneles", label: "Paneles", Icon: ShieldIcon },
];

type HeaderProps = {
  tabs: typeof TABS;
  tab: Tab;
  onTab: (tab: Tab) => void;
  session: Session | null;
  status: "loading" | "authenticated" | "unauthenticated";
  citizen: Citizen | null;
};

export function Header({ tabs, tab, onTab, session, status, citizen }: HeaderProps) {
  return (
    <header className="sticky top-3 z-40 mb-8 sm:top-4 sm:mb-10">
      <div className="glass flex items-center justify-between gap-3 !rounded-2xl px-3 py-2.5 sm:px-4">
        <button
          type="button"
          onClick={() => onTab("inicio")}
          className="flex items-center gap-3 rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-butter-300"
        >
          <span className="grid h-10 w-10 place-items-center rounded-xl border border-butter-300/30 bg-butter-300/10 text-2xl">
            <ButterflyLogo />
          </span>
          <span className="leading-tight">
            <span className="block font-display text-base font-semibold text-white">
              Bogota City
            </span>
            <span className="block text-[0.65rem] font-semibold uppercase tracking-[0.22em] text-slate-400">
              Community
            </span>
          </span>
        </button>

        {/* Pestañas de escritorio */}
        <nav aria-label="Secciones" className="hidden items-center gap-1 rounded-xl bg-black/20 p-1 md:flex">
          {tabs.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTab(id)}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                  active
                    ? "bg-butter-300 text-ink-950 shadow-glow"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="text-base" />
                {label}
              </button>
            );
          })}
        </nav>

        <UserMenu session={session} status={status} citizen={citizen} />
      </div>
    </header>
  );
}

function UserMenu({
  session,
  status,
  citizen,
}: Pick<HeaderProps, "session" | "status" | "citizen">) {
  if (status === "loading") {
    return <span className="px-2 text-xs text-slate-400">Comprobando sesión…</span>;
  }

  if (!session) {
    return (
      <button type="button" onClick={() => signIn("discord")} className="btn-discord !px-4 !py-2.5">
        <DiscordIcon className="text-base" />
        <span className="hidden sm:inline">Iniciar sesión</span>
        <span className="sm:hidden">Entrar</span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      {session.user?.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={session.user.image}
          alt=""
          className="h-9 w-9 rounded-full border-2 border-butter-300/70"
        />
      )}
      <div className="hidden min-w-0 sm:block">
        <p className="max-w-36 truncate text-sm font-bold text-white">
          {session.user?.name ?? session.user?.discordTag}
        </p>
        <p className="font-mono text-[0.7rem] text-slate-400">
          {citizen ? `C.C. ${citizen.nuip}` : "Sin cédula"}
        </p>
      </div>
      <button
        type="button"
        onClick={() => signOut()}
        className="rounded-lg px-2.5 py-2 text-xs font-bold text-red-300 transition hover:bg-red-400/10"
      >
        Salir
      </button>
    </div>
  );
}

/** Barra inferior para móvil (zona del pulgar) */
export function MobileNav({ tabs, tab, onTab }: Pick<HeaderProps, "tabs" | "tab" | "onTab">) {
  return (
    <nav
      aria-label="Secciones"
      className="fixed inset-x-3 bottom-3 z-40 md:hidden"
    >
      <div
        className="glass grid gap-1 !rounded-2xl p-1.5"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onTab(id)}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-1 rounded-xl py-2 text-[0.65rem] font-bold uppercase tracking-wider transition ${
                active ? "bg-butter-300 text-ink-950" : "text-slate-300"
              }`}
            >
              <Icon className="text-xl" />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
