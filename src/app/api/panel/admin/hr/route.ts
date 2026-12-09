import { NextResponse } from "next/server";
import { audit, fail, invalidateAccessCache, isObject, requirePanel, str } from "@/lib/access";
import { sendDiscordDm } from "@/lib/discord-dm";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId } from "@/lib/shared-citizen";

export const dynamic = "force-dynamic";
const DISCORD_API = "https://discord.com/api/v10";
type DiscordRole = { id: string; name: string; position: number; managed: boolean };
type DiscordMember = {
  roles: string[];
  user?: { id: string; username: string; global_name?: string | null };
};

function credentials() {
  const token = process.env.TOKEN || process.env.DISCORD_BOT_TOKEN;
  const guild = getSharedGuildId();
  return token && guild ? { token, guild } : null;
}

async function discordFetch<T>(url: string, token: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { Authorization: `Bot ${token}`, ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  if (!response.ok) {
    const message = response.status === 403
      ? "El bot no tiene permiso para gestionar los roles de Discord."
      : `Discord rechazó la operación (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return await response.json() as T;
}

async function getRoleContext(token: string, guild: string) {
  const [roles, bot] = await Promise.all([
    discordFetch<DiscordRole[]>(`${DISCORD_API}/guilds/${guild}/roles`, token),
    discordFetch<{ id: string }>(`${DISCORD_API}/users/@me`, token),
  ]);
  const botMember = await discordFetch<DiscordMember>(
    `${DISCORD_API}/guilds/${guild}/members/${bot.id}`,
    token,
  );
  const botTopPosition = Math.max(
    0,
    ...botMember.roles.map((id) => roles.find((role) => role.id === id)?.position ?? 0),
  );
  return {
    roles: roles.filter((role) => !role.managed && role.position > 0 && role.position < botTopPosition),
    roleById: new Map(roles.map((role) => [role.id, role])),
    botTopPosition,
  };
}

export async function GET(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const config = credentials();
  if (!config) return fail("Configura TOKEN y GUILD_ID para gestionar el staff.", 503);
  try {
    const { roles } = await getRoleContext(config.token, config.guild);
    const targetId = new URL(request.url).searchParams.get("target")?.trim() ?? "";
    if (!targetId) {
      const actions = await prisma.humanResourcesAction.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
      });
      return NextResponse.json({ roles, actions });
    }
    if (!/^\d{17,20}$/.test(targetId)) return fail("El ID de Discord no es válido.");
    const [member, warnings, actions] = await Promise.all([
      discordFetch<DiscordMember>(`${DISCORD_API}/guilds/${config.guild}/members/${targetId}`, config.token),
      prisma.botWarning.findMany({
        where: { guild: config.guild, user: targetId },
        orderBy: { date: "desc" },
        take: 25,
      }),
      prisma.humanResourcesAction.findMany({
        where: { targetId },
        orderBy: { createdAt: "desc" },
        take: 25,
      }),
    ]);
    return NextResponse.json({
      roles,
      member: {
        id: targetId,
        name: member.user?.global_name || member.user?.username || targetId,
        roleIds: member.roles,
      },
      warnings,
      actions,
    });
  } catch (error) {
    console.error("No se pudo cargar Recursos Humanos:", error);
    return fail(error instanceof Error ? error.message : "No se pudo consultar Discord.", 502);
  }
}

export async function POST(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const config = credentials();
  if (!config) return fail("Configura TOKEN y GUILD_ID para gestionar el staff.", 503);

  const targetId = str(body.targetId, 20);
  const action = str(body.action, 20);
  const reason = str(body.reason, 300);
  const previousRoleId = str(body.previousRoleId, 20);
  const newRoleId = str(body.newRoleId, 20);
  if (!/^\d{17,20}$/.test(targetId)) return fail("El ID de Discord del usuario no es válido.");
  if (targetId === guard.discordId) return fail("No puedes aplicar acciones de Recursos Humanos sobre tu propia cuenta.");
  if (reason.length < 3) return fail("Escribe el motivo de la acción.");
  if (!["ASCENSO", "DESCENSO", "ADVERTENCIA", "DESTITUCION"].includes(action)) {
    return fail("Selecciona una acción válida.");
  }
  if (["ASCENSO", "DESCENSO"].includes(action) &&
      (!/^\d{17,20}$/.test(previousRoleId) || !/^\d{17,20}$/.test(newRoleId) || previousRoleId === newRoleId)) {
    return fail("Selecciona el rol actual y el nuevo rol.");
  }
  if (action === "DESTITUCION" && !/^\d{17,20}$/.test(previousRoleId)) {
    return fail("Selecciona el rol que se retirará.");
  }

  try {
    const [context, member] = await Promise.all([
      getRoleContext(config.token, config.guild),
      discordFetch<DiscordMember>(
        `${DISCORD_API}/guilds/${config.guild}/members/${targetId}`,
        config.token,
      ),
    ]);
    const roleIds = [previousRoleId, newRoleId].filter(Boolean);
    for (const roleId of roleIds) {
      const role = context.roleById.get(roleId);
      if (!role || role.managed || role.position <= 0 || role.position >= context.botTopPosition) {
        return fail("El bot no puede administrar uno de los roles seleccionados.", 403);
      }
    }

    const previousRole = previousRoleId ? context.roleById.get(previousRoleId) : undefined;
    const newRole = newRoleId ? context.roleById.get(newRoleId) : undefined;
    const memberName = member.user?.global_name || member.user?.username || targetId;

    if (action === "ADVERTENCIA") {
      const warning = await prisma.botWarning.create({
        data: {
          guild: config.guild,
          user: targetId,
          mod: guard.discordId,
          reason,
          date: Date.now(),
        },
      });
      await audit(guard, "RRHH_ADVERTENCIA", `${memberName} (${targetId}): ${reason}`);
      const notification = await sendDiscordDm(
        config.token,
        targetId,
        `Recibiste una advertencia de Recursos Humanos en Bogotá City Community.\nMotivo: ${reason}\nRegistrada por: ${guard.tag}.`,
      );
      return NextResponse.json({ ok: true, warning, notification });
    }

    if (!member.roles.includes(previousRoleId)) {
      return fail("El usuario no tiene asignado el rol actual seleccionado.", 409);
    }
    const addedNewRole = action !== "DESTITUCION" && !member.roles.includes(newRoleId);
    if (addedNewRole) {
      await discordFetch(
        `${DISCORD_API}/guilds/${config.guild}/members/${targetId}/roles/${newRoleId}`,
        config.token,
        { method: "PUT" },
      );
    }
    try {
      await discordFetch(
        `${DISCORD_API}/guilds/${config.guild}/members/${targetId}/roles/${previousRoleId}`,
        config.token,
        { method: "DELETE" },
      );
    } catch (error) {
      if (addedNewRole) {
        try {
          await discordFetch(
            `${DISCORD_API}/guilds/${config.guild}/members/${targetId}/roles/${newRoleId}`,
            config.token,
            { method: "DELETE" },
          );
        } catch (rollbackError) {
          console.error(`No se pudo revertir el rol nuevo de ${targetId}:`, rollbackError);
        }
      }
      throw error;
    }

    try {
      const record = await prisma.humanResourcesAction.create({
        data: {
          targetId,
          targetName: memberName,
          action,
          previousRoleId,
          previousRole: previousRole?.name ?? null,
          newRoleId: action === "DESTITUCION" ? null : newRoleId,
          newRole: action === "DESTITUCION" ? null : newRole?.name ?? null,
          reason,
          actor: guard.tag,
          actorId: guard.discordId,
        },
      });
      invalidateAccessCache(targetId);
      await audit(guard, `RRHH_${action}`, `${memberName} (${targetId}): ${previousRole?.name ?? "sin rol"} -> ${newRole?.name ?? "sin rol"}; ${reason}`);
      return NextResponse.json({ ok: true, action: record });
    } catch (error) {
      try {
        await discordFetch(
          `${DISCORD_API}/guilds/${config.guild}/members/${targetId}/roles/${previousRoleId}`,
          config.token,
          { method: "PUT" },
        );
        if (addedNewRole) {
          await discordFetch(
            `${DISCORD_API}/guilds/${config.guild}/members/${targetId}/roles/${newRoleId}`,
            config.token,
            { method: "DELETE" },
          );
        }
      } catch (rollbackError) {
        console.error(`No se pudieron revertir los roles de ${targetId} tras fallar el registro de RRHH:`, rollbackError);
      }
      throw error;
    }
  } catch (error) {
    console.error("No se pudo completar la acción de Recursos Humanos:", error);
    return fail(error instanceof Error ? error.message : "No se pudo completar la acción.", 502);
  }
}
