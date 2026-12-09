import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendDiscordDm } from "@/lib/discord-dm";
import { botCharacterIdentity, getSharedGuildId } from "@/lib/shared-citizen";

const LEVEL_DURATIONS = [
  10 * 60_000,
  60 * 60_000,
  6 * 60 * 60_000,
  24 * 60 * 60_000,
  7 * 24 * 60 * 60_000,
];

export async function POST(request: Request) {
  const guard = await requirePanel(["admin"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const nuip = str(body.nuip, 20).replace(/[.\s-]/g, "");
  const reason = str(body.reason, 300);
  if (!/^\d{6,12}$/.test(nuip)) return fail("El NUIP no es válido.");
  if (reason.length < 3) return fail("Escribe el motivo de la sanción.");

  const guild = getSharedGuildId();
  const token = process.env.TOKEN || process.env.DISCORD_BOT_TOKEN;
  if (!guild || !token) {
    return fail("Configura GUILD_ID y TOKEN para aplicar sanciones.", 503);
  }

  const citizen = await prisma.citizen.findUnique({
    where: { nuip },
    select: { id: true, discordId: true, nombres: true, apellidos: true },
  });
  if (!citizen) return fail("No existe un ciudadano con ese NUIP.", 404);
  const targetId = botCharacterIdentity(citizen.discordId).user;
  if (targetId === guard.discordId) {
    return fail("No puedes sancionarte a ti mismo.", 400);
  }

  try {
    const previousCounts = await prisma.$queryRaw<Array<{ count: number | bigint }>>`
      SELECT COUNT(*) AS count FROM sanciones
      WHERE guild = ${guild} AND user = ${targetId}
        AND COALESCE(revocada, 0) = 0
    `;
    const level = Math.min(Number(previousCounts[0]?.count ?? 0) + 1, LEVEL_DURATIONS.length);
    const duration = LEVEL_DURATIONS[level - 1];
    const date = Date.now();
    const expiresAt = date + duration;
    const memberUrl = `https://discord.com/api/v10/guilds/${guild}/members/${targetId}`;
    const headers = {
      Authorization: `Bot ${token}`,
      "Content-Type": "application/json",
    };

    const memberResponse = await fetch(memberUrl, { headers, cache: "no-store" });
    if (!memberResponse.ok) {
      console.error(`Discord member lookup for sanction failed with HTTP ${memberResponse.status}.`);
      return fail(
        memberResponse.status === 404
          ? "El ciudadano no pertenece al servidor de Discord configurado."
          : `Discord no permitió consultar al ciudadano (HTTP ${memberResponse.status}).`,
        502,
      );
    }
    const member = (await memberResponse.json()) as {
      communication_disabled_until?: string | null;
    };
    const previousTimeout = member.communication_disabled_until ?? null;
    const previousTimeoutMs = previousTimeout ? Date.parse(previousTimeout) : 0;
    const timeoutUntil = new Date(Math.max(expiresAt, previousTimeoutMs)).toISOString();
    const timeoutResponse = await fetch(memberUrl, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ communication_disabled_until: timeoutUntil }),
    });
    if (!timeoutResponse.ok) {
      console.error(`Discord timeout application failed with HTTP ${timeoutResponse.status}.`);
      return fail(
        `Discord rechazó la sanción (HTTP ${timeoutResponse.status}). Verifica que el bot pueda moderar a este usuario.`,
        502,
      );
    }

    let id: number;
    try {
      id = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`
          INSERT INTO sanciones (guild, user, mod, reason, nivel, duracion, date)
          VALUES (${guild}, ${targetId}, ${guard.discordId}, ${reason}, ${level}, ${duration}, ${date})
        `;
        const rows = await tx.$queryRaw<Array<{ id: number | bigint }>>`
          SELECT last_insert_rowid() AS id
        `;
        return Number(rows[0]?.id);
      });
    } catch (error) {
      const rollbackResponse = await fetch(memberUrl, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ communication_disabled_until: previousTimeout }),
      });
      if (!rollbackResponse.ok) {
        console.error(`Could not restore Discord timeout after failed sanction save (HTTP ${rollbackResponse.status}).`);
      }
      throw error;
    }

    await audit(
      guard,
      "SANCION",
      `NUIP ${nuip}: nivel ${level}, ${duration} ms — ${reason}`,
    );
    const notification = await sendDiscordDm(
      token,
      targetId,
      `Se aplicó una sanción de nivel ${level} a tu cuenta en Bogotá City Community.\nMotivo: ${reason}\nVigencia hasta: <t:${Math.floor(expiresAt / 1000)}:F>.`,
    );
    return NextResponse.json({ ok: true, id, level, duration, expiresAt, notification });
  } catch (error) {
    console.error("No se pudo aplicar la sanción administrativa:", error);
    return NextResponse.json({ error: "No se pudo aplicar la sanción." }, { status: 500 });
  }
}
