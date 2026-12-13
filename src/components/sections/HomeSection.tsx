"use client";

import { signIn } from "next-auth/react";
import type { Session } from "next-auth";
import { useEffect, useState } from "react";
import type { Tab } from "@/lib/types";
import { CheckIcon, CopyIcon, DiscordIcon, GamepadIcon, IdIcon, ShieldIcon, WalletIcon } from "../icons";

const SERVER_CODE = "B";

const TEAM = [
  { role: "Presidente y diseñador Web", name: "Director Kim", discordId: "1335396733152264264" },
  { role: "Presidente", name: "Sebas", discordId: "1405986938414174338" },
  { role: "Vicepresidente y diseñador del bot", name: "Monti", discordId: "908543532573282336" },
  { role: "Vicepresidente", name: "Juan", discordId: "1424151377717891232" },
  { role: "Vicepresidente y Liveries Designer Principal", name: "Namd", discordId: "1252390180812488755" },
  { role: "Secretario General", name: "Andresitoww", discordId: "1445611358686023740" },
  { role: "Secretario General", name: "Kevin", discordId: "1539408305930240061" },
];

const STEPS = [
  {
    title: "Conecta tu Discord",
    text: "Vincula tu cuenta para guardar tus datos ciudadanos.",
    Icon: ShieldIcon,
    tab: null,
  },
  {
    title: "Abre Ciudadanía",
    text: "Consulta tu cédula, vehículos, inventario y trámites.",
    Icon: IdIcon,
    tab: "cedula" as const,
  },
  {
    title: "Abre Economía",
    text: "Administra tus saldos, movimientos y facturas.",
    Icon: WalletIcon,
    tab: "economia" as const,
  },
];

export default function HomeSection({
  session,
  status,
  onTab,
  onError,
}: {
  session: Session | null;
  status: "loading" | "authenticated" | "unauthenticated";
  onTab: (tab: Tab) => void;
  onError: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [avatars, setAvatars] = useState<Record<string, string>>({});

  useEffect(() => {
    let active = true;
    fetch("/api/team")
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { avatars?: Record<string, string> } | null) => {
        if (active && data?.avatars) setAvatars(data.avatars);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const copyServerCode = async () => {
    try {
      await navigator.clipboard.writeText(SERVER_CODE);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      onError("No se pudo copiar el código en este navegador.");
    }
  };

  return (
    <div className="stagger space-y-5">
      <section className="glass relative overflow-hidden p-6 sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-32 h-72 w-72 rounded-full bg-blue-400/15 blur-3xl"
        />
        <div className="relative flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[.15em] text-blue-200">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            Sistema ciudadano · Conectado
          </div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[10px] text-slate-300">
            Bogotá D.C. · ER:LC
          </span>
        </div>

        <div className="relative mt-8 max-w-3xl">
          <p className="eyebrow">Escritorio de Bogota City</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-white sm:text-5xl">
            {session ? `Hola, ${session.user?.name?.split(" ")[0] ?? "ciudadano"}.` : "Bienvenido al escritorio."}
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300 sm:text-base">
            Tu espacio para gestionar ciudadanía, vehículos, trámites y economía de la comunidad.
            Abre una aplicación desde los accesos del escritorio o el menú Inicio.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={`roblox://placeId=2534724415&launchData=${SERVER_CODE}`} className="btn-primary">
              <GamepadIcon className="text-base" />
              Conectar a Roblox ER:LC
            </a>
            {!session && status !== "loading" && (
              <button type="button" onClick={() => signIn("discord")} className="btn-discord">
                <DiscordIcon className="text-base" />
                Conectar Discord
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(250px,.65fr)]">
        <div className="glass p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="eyebrow">Acceso rápido</p>
              <h2 className="mt-1 font-display text-xl font-semibold text-white">Aplicaciones</h2>
            </div>
            <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[10px] text-slate-400">
              Bogota City OS
            </span>
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {STEPS.map(({ title, text, Icon, tab }) => {
              const action = tab ? () => onTab(tab) : session ? undefined : () => signIn("discord");
              const done = title === "Conecta tu Discord" && !!session;
              return (
                <button
                  type="button"
                  key={title}
                  disabled={!action}
                  onClick={action}
                  className="glass-soft group min-h-36 p-4 text-left transition hover:border-blue-300/30 hover:bg-blue-400/[.08] disabled:cursor-default"
                >
                  <div className="flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-xl border border-blue-300/15 bg-blue-400/10 text-lg text-blue-200">
                      <Icon />
                    </span>
                    {done && <CheckIcon className="text-emerald-300" />}
                  </div>
                  <h3 className="mt-4 text-sm font-semibold text-white">{title}</h3>
                  <p className="mt-1 text-xs leading-5 text-slate-400">{text}</p>
                </button>
              );
            })}
          </div>
        </div>

        <div className="glass flex flex-col justify-between gap-5 p-5 sm:p-6">
          <div>
            <p className="eyebrow">Conexión</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-white">Servidor ER:LC</h2>
            <p className="mt-1 text-xs text-slate-400">Código para unirte a la sesión de roleplay.</p>
          </div>
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-black/15 p-4">
            <span className="font-mono text-3xl font-bold tracking-[.25em] text-blue-200">{SERVER_CODE}</span>
            <button type="button" onClick={copyServerCode} className="btn-ghost !px-3 !py-2" aria-live="polite">
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>
      </section>

      <section className="glass p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Comunidad</p>
            <h2 className="mt-1 font-display text-xl font-semibold text-white">Junta Directiva</h2>
          </div>
          <p className="text-xs text-slate-400">Equipo de Bogota City Community</p>
        </div>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {TEAM.map((member) => (
            <li
              key={member.discordId}
              className="flex min-w-0 items-center gap-3 rounded-xl border border-white/[.07] bg-white/[.025] p-3"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-blue-400/10 text-sm font-semibold text-blue-100">
                {avatars[member.discordId] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatars[member.discordId]}
                    alt={`Avatar de ${member.name}`}
                    className="h-full w-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  member.name.charAt(0)
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{member.name}</p>
                <p className="truncate text-[10px] text-slate-400">{member.role}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
