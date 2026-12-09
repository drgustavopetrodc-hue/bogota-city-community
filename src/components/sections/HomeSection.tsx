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
  { role: "Secretatrio General", name: "Andresitoww", discordId: "1445611358686023740" },
  { role: "Secretario General", name: "Kevin", discordId: "1539408305930240061" },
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
      onError("No se pudo copiar el codigo en este navegador.");
    }
  };

  const steps = [
    {
      n: "01",
      title: "Vincula tu Discord",
      text: "Inicia sesión para que tu identidad ciudadana quede ligada a tu cuenta.",
      Icon: ShieldIcon,
      action: session ? null : () => signIn("discord"),
      done: !!session,
    },
    {
      n: "02",
      title: "Tramita tu cédula",
      text: "Completa tus datos y obtén una credencial única, lista para descargar.",
      Icon: IdIcon,
      action: () => onTab("cedula"),
      done: false,
    },
    {
      n: "03",
      title: "Abre tu cuenta bancaria",
      text: "Transfiere, retira y consigna con tu NUIP. Todo queda en tu extracto.",
      Icon: WalletIcon,
      action: () => onTab("economia"),
      done: false,
    },
  ];

  return (
    <div className="stagger space-y-6">
      <section className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        {/* Hero */}
        <div className="glass relative overflow-hidden p-7 sm:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-butter-300/15 blur-3xl"
          />
          <p className="eyebrow">Emergency Response: Liberty County</p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-white sm:text-6xl">
            Bogota{" "}
            <span className="bg-gradient-to-r from-butter-100 via-butter-300 to-butter-500 bg-clip-text text-transparent">
              City
            </span>
            <br />
            Community
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-300">
            Servidor colombiano de roleplay en ER:LC. Inicia sesión con Discord para registrar tu
            credencial y acceder al sistema bancario ciudadano.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <a href={`roblox://placeId=2534724415&launchData=${SERVER_CODE}`} className="btn-primary">
              <GamepadIcon className="text-base" />
              Conectar a Roblox ER:LC
            </a>
            {!session && status !== "loading" && (
              <button type="button" onClick={() => signIn("discord")} className="btn-discord">
                <DiscordIcon className="text-base" />
                Vincular Discord
              </button>
            )}
          </div>
        </div>

        {/* Lateral */}
        <aside className="space-y-6">
          <div className="glass border-butter-300/25 p-5 shadow-glow">
            <p className="eyebrow !text-slate-400">Código del servidor</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="font-mono text-2xl font-bold tracking-wider text-butter-300">
                {SERVER_CODE}
              </span>
              <button
                type="button"
                onClick={copyServerCode}
                className="btn-primary !px-3.5 !py-2.5"
                aria-live="polite"
              >
                {copied ? <CheckIcon className="text-base" /> : <CopyIcon className="text-base" />}
                {copied ? "Copiado" : "Copiar"}
              </button>
            </div>
          </div>

          <div className="glass p-5">
            <h2 className="font-display text-lg font-semibold text-white">Junta Directiva</h2>
            <ul className="mt-4 space-y-4">
              {TEAM.map((member) => (
                <li key={member.discordId} className="flex items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-full border border-butter-300/40 bg-butter-300/10 font-display text-base font-semibold text-butter-200">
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
                    <p className="truncate text-sm font-bold text-white">{member.name}</p>
                    <p className="text-xs text-slate-400">{member.role}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </section>

      {/* Cómo empezar */}
      <section aria-labelledby="como-empezar">
        <h2 id="como-empezar" className="eyebrow mb-4">
          Cómo empezar
        </h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map(({ n, title, text, Icon, action, done }) => (
            <li key={n}>
              <button
                type="button"
                disabled={!action}
                onClick={action ?? undefined}
                className="glass group h-full w-full p-6 text-left transition hover:-translate-y-0.5 hover:border-butter-300/40 disabled:cursor-default disabled:hover:translate-y-0 disabled:hover:border-white/10"
              >
                <div className="flex items-center justify-between">
                  <span className="grid h-11 w-11 place-items-center rounded-xl bg-butter-300/10 text-xl text-butter-300 transition group-hover:bg-butter-300 group-hover:text-ink-950 group-disabled:group-hover:bg-butter-300/10 group-disabled:group-hover:text-butter-300">
                    <Icon />
                  </span>
                  {done ? (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[0.65rem] font-bold uppercase tracking-wider text-emerald-300">
                      <CheckIcon /> Listo
                    </span>
                  ) : (
                    <span className="font-mono text-sm text-slate-600">{n}</span>
                  )}
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold text-white">{title}</h3>
                <p className="mt-1.5 text-sm leading-6 text-slate-400">{text}</p>
              </button>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
