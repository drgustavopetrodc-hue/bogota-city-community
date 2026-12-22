import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("cardType" in body) ||
    (body.cardType !== "DEBIT" && body.cardType !== "CREDIT")
  ) {
    return json({ error: "Selecciona una tarjeta válida." }, 400);
  }

  const guild = getSharedGuildId();
  if (!guild) return json({ error: "La economía compartida no está configurada." }, 503);
  try {
    const citizen = await prisma.$transaction(async (tx) => {
      const activeCitizen = await syncSharedCitizen(tx, guild, discordId);
      if (!activeCitizen) return null;
      return tx.citizen.update({
        where: { id: activeCitizen.id },
        data: { bankCardType: body.cardType },
        select: { bankCardType: true },
      });
    });
    if (!citizen) return json({ error: "Registra una cédula antes de configurar tu tarjeta." }, 409);
    return json(citizen);
  } catch (error) {
    console.error("No se pudo guardar el tipo de tarjeta:", error);
    return json({ error: "No se pudo guardar tu tarjeta." }, 500);
  }
}
