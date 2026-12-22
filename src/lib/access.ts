import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "./auth";
import { prisma } from "./prisma";
import { botCharacterIdentity } from "./shared-citizen";

export type PanelId =
  | "ponal"
  | "movilidad"
  | "corte"
  | "admin"
  | "fiscalia"
  | "fiscaliaMando"
  | "judicatura"
  | "judicaturaMando";
export type PanelAccess = Record<PanelId, boolean>;

/**
 * Los paneles se habilitan por rol del servidor de Discord.
 * Variables de entorno (cada una admite varios IDs separados por coma):
 *   DISCORD_GUILD_ID, DISCORD_ROLE_PONAL, DISCORD_ROLE_MOVILIDAD,
 *   DISCORD_ROLE_CORTE, DISCORD_ROLE_FISCALIA, DISCORD_ROLE_FISCALIA_MANDO,
 *   DISCORD_ROLE_JUDICATURA, DISCORD_ROLE_JUDICATURA_MANDO, DISCORD_ROLE_ADMIN
 * El rol de administrador da acceso a todos los paneles.
 */
const ROLE_ENV: Record<PanelId, string> = {
  ponal: "DISCORD_ROLE_PONAL",
  movilidad: "DISCORD_ROLE_MOVILIDAD",
  corte: "DISCORD_ROLE_CORTE",
  admin: "DISCORD_ROLE_ADMIN",
  fiscalia: "DISCORD_ROLE_FISCALIA",
  fiscaliaMando: "DISCORD_ROLE_FISCALIA_MANDO",
  judicatura: "DISCORD_ROLE_JUDICATURA",
  judicaturaMando: "DISCORD_ROLE_JUDICATURA_MANDO",
};

const NO_ACCESS: PanelAccess = {
  ponal: false,
  movilidad: false,
  corte: false,
  admin: false,
  fiscalia: false,
  fiscaliaMando: false,
  judicatura: false,
  judicaturaMando: false,
};
const cache = new Map<string, { at: number; roles: string[] }>();
const TTL_MS = 60_000;

export function invalidateAccessCache(discordId: string) {
  cache.delete(discordId);
}

export async function hasActiveSanction(discordId: string): Promise<boolean> {
  const guild = process.env.GUILD_ID || process.env.DISCORD_GUILD_ID;
  if (!guild) return false;
  const user = botCharacterIdentity(discordId).user;
  const rows = await prisma.$queryRaw<Array<{ active: number }>>`
    SELECT 1 AS active FROM sanciones
    WHERE guild = ${guild} AND user = ${user}
      AND COALESCE(revocada, 0) = 0 AND date + duracion > ${Date.now()}
    LIMIT 1
  `;
  return rows.length > 0;
}

async function fetchRoles(discordId: string): Promise<string[]> {
  const cached = cache.get(discordId);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.roles;

  const token = process.env.TOKEN || process.env.DISCORD_BOT_TOKEN;
  const guild = process.env.GUILD_ID || process.env.DISCORD_GUILD_ID;
  if (!token || !guild) {
    console.error(
      "Panel access is unavailable: configure DISCORD_BOT_TOKEN/TOKEN and DISCORD_GUILD_ID/GUILD_ID.",
    );
    return [];
  }

  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${guild}/members/${discordId}`,
      { headers: { Authorization: `Bot ${token}` }, cache: "no-store" },
    );
    if (!response.ok) {
      console.error(`Discord member lookup failed with HTTP ${response.status}.`);
      cache.set(discordId, { at: Date.now(), roles: [] });
      return [];
    }
    const roles = ((await response.json()) as { roles?: string[] }).roles ?? [];
    cache.set(discordId, { at: Date.now(), roles });
    return roles;
  } catch (error) {
    console.error("Discord member lookup failed:", error);
    return [];
  }
}

export async function getDiscordRoleIds(discordId: string): Promise<string[]> {
  return fetchRoles(discordId);
}

function envIds(name: string) {
  return (process.env[name] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

export async function getAccess(discordId: string | undefined): Promise<PanelAccess> {
  if (!discordId) return NO_ACCESS;
  if (await hasActiveSanction(discordId)) return NO_ACCESS;
  const roles = await fetchRoles(discordId);
  const has = (panel: PanelId) => envIds(ROLE_ENV[panel]).some((id) => roles.includes(id));
  const admin = has("admin");
  const fiscaliaMando = admin || has("fiscaliaMando");
  const judicaturaMando = admin || has("judicaturaMando");
  const fiscalia = admin || has("fiscalia") || fiscaliaMando;
  const judicatura = admin || has("judicatura") || judicaturaMando || has("corte");
  return {
    admin,
    ponal: admin || has("ponal"),
    movilidad: admin || has("movilidad"),
    corte: judicatura,
    fiscalia,
    fiscaliaMando,
    judicatura,
    judicaturaMando,
  };
}

export function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

// Un solo tipo (no una unión): funciona igual con "strict": false.
type Guard = {
  ok: boolean;
  response: NextResponse | null;
  discordId: string;
  tag: string;
  access: PanelAccess;
};

/** Exige sesión y que el usuario tenga acceso a AL MENOS uno de los paneles indicados. */
export async function requirePanel(panels: PanelId[]): Promise<Guard> {
  const denied = (response: NextResponse): Guard => ({
    ok: false,
    response,
    discordId: "",
    tag: "",
    access: NO_ACCESS,
  });

  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return denied(fail("Inicia sesion con Discord.", 401));

  const access = await getAccess(discordId);
  if (!panels.some((panel) => access[panel])) {
    return denied(fail("No tienes permiso para esta accion.", 403));
  }
  const tag = session?.user?.discordTag ?? session?.user?.name ?? discordId;
  return { ok: true, response: null, discordId, tag, access };
}

export async function audit(actor: { tag: string; discordId: string }, accion: string, detalle: string) {
  try {
    await prisma.auditLog.create({
      data: { actor: actor.tag, actorId: actor.discordId, accion, detalle: detalle.slice(0, 300) },
    });
  } catch (error) {
    console.error("No se pudo guardar el registro de auditoria:", error);
  }
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function str(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}