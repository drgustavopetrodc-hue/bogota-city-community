import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";

type RoleCacheEntry = { allowed: boolean; expiresAt: number };
const roleCache = new Map<string, RoleCacheEntry>();
const CACHE_DURATION_MS = 15_000;

function roleIds() {
  return (process.env.DISCORD_ROLE_ADMIN ?? "")
    .split(",")
    .map((roleId) => roleId.trim())
    .filter(Boolean);
}

function deny(request: NextRequest, reason: string, status: number) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: reason },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }
  const destination = new URL("/acceso-denegado", request.url);
  return NextResponse.rewrite(destination, { status });
}

async function hasBoardRole(discordId: string): Promise<boolean | null> {
  const cached = roleCache.get(discordId);
  if (cached && cached.expiresAt > Date.now()) return cached.allowed;

  const token = process.env.DISCORD_BOT_TOKEN || process.env.TOKEN;
  const guildId = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  const allowedRoleIds = roleIds();
  if (!token || !guildId || !allowedRoleIds.length) return null;

  const response = await fetch(
    `https://discord.com/api/v10/guilds/${guildId}/members/${discordId}`,
    {
      headers: { Authorization: `Bot ${token}` },
      cache: "no-store",
    },
  );
  if (!response.ok) {
    if (response.status === 404) {
      roleCache.set(discordId, { allowed: false, expiresAt: Date.now() + CACHE_DURATION_MS });
      return false;
    }
    return null;
  }

  const member = (await response.json()) as { roles?: string[] };
  const roles = member.roles ?? [];
  const allowed = allowedRoleIds.some((roleId) => roles.includes(roleId));
  roleCache.set(discordId, { allowed, expiresAt: Date.now() + CACHE_DURATION_MS });
  return allowed;
}

export async function middleware(request: NextRequest) {
  const jwtSecret = process.env.NEXTAUTH_SECRET;
  if (!jwtSecret) {
    return deny(request, "El portal no está configurado para validar el acceso.", 503);
  }

  let token: Awaited<ReturnType<typeof getToken>>;
  try {
    token = await getToken({ req: request, secret: jwtSecret });
  } catch (error) {
    console.error("No se pudo validar la sesión para el portal:", error);
    return deny(request, "No se pudo validar la sesión.", 503);
  }

  const discordId = typeof token?.discordId === "string" ? token.discordId : "";
  if (!discordId) {
    return deny(request, "Inicia sesión con Discord para continuar.", 401);
  }

  try {
    const allowed = await hasBoardRole(discordId);
    if (allowed === null) {
      return deny(request, "No se pudo verificar el rol Junta Directiva. Intenta de nuevo más tarde.", 503);
    }
    if (!allowed) {
      return deny(request, "El portal está reservado para integrantes de Junta Directiva.", 403);
    }
    return NextResponse.next();
  } catch (error) {
    console.error("Falló la verificación del rol Junta Directiva:", error);
    return deny(request, "No se pudo verificar el acceso con Discord.", 503);
  }
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|acceso-denegado).*)"],
};
