import { NextResponse } from "next/server";
import { fail, requirePanel } from "@/lib/access";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId } from "@/lib/shared-citizen";
import { listSanctions } from "@/lib/sanctions";

export const dynamic = "force-dynamic";

const publicSelect = {
  nuip: true,
  nombres: true,
  apellidos: true,
  robloxUsername: true,
  robloxAvatarUrl: true,
  multas: true,
} as const;

export async function GET(request: Request) {
  const guard = await requirePanel(["ponal", "movilidad", "corte", "admin"]);
  if (!guard.ok) return guard.response;

  const params = new URL(request.url).searchParams;
  const nuip = params.get("nuip")?.trim();

  if (nuip) {
    const guild = getSharedGuildId();
    if (guard.access.admin && !guild) {
      return fail("Configura GUILD_ID para consultar sanciones del bot.", 503);
    }
    const citizen = await prisma.citizen.findUnique({
      where: { nuip },
      select: {
        ...publicSelect,
        discordId: true,
        fechaNacimiento: true,
        efectivo: guard.access.admin,
        banco: guard.access.admin,
        registros: { orderBy: { createdAt: "desc" }, take: 50 },
        licencias: { orderBy: { createdAt: "desc" } },
        vehiculos: { orderBy: { createdAt: "desc" } },
        casos: { orderBy: { createdAt: "desc" }, take: 20 },
      },
    });
    if (!citizen) return fail("No existe un ciudadano con ese NUIP.", 404);
    const { discordId, ...profile } = citizen;
    const sanciones = guard.access.admin ? await listSanctions(guild!, discordId) : undefined;
    return NextResponse.json({
      citizen: { ...profile, ...(sanciones ? { sanciones } : {}) },
    });
  }

  const q = (params.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ results: [] });
  const digits = q.replace(/\D/g, "");

  const results = await prisma.citizen.findMany({
    where: {
      OR: [
        ...(digits.length >= 3 ? [{ nuip: { contains: digits } }] : []),
        { nombres: { contains: q } },
        { apellidos: { contains: q } },
        { robloxUsername: { contains: q } },
      ],
    },
    select: publicSelect,
    take: 8,
  });
  return NextResponse.json({ results });
}
