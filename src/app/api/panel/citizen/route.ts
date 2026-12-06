import { NextResponse } from "next/server";
import { fail, requirePanel } from "@/lib/access";
import { prisma } from "@/lib/prisma";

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
    const citizen = await prisma.citizen.findUnique({
      where: { nuip },
      select: {
        ...publicSelect,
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
    return NextResponse.json({ citizen });
  }

  const q = (params.get("q") ?? "").trim().slice(0, 60);
  if (q.length < 2) return NextResponse.json({ results: [] });
  const digits = q.replace(/\D/g, "");

  const results = await prisma.citizen.findMany({
    where: {
      OR: [
        ...(digits.length >= 3 ? [{ nuip: { contains: digits } }] : []),
        { nombres: { contains: q, mode: "insensitive" as const } },
        { apellidos: { contains: q, mode: "insensitive" as const } },
        { robloxUsername: { contains: q, mode: "insensitive" as const } },
      ],
    },
    select: publicSelect,
    take: 8,
  });
  return NextResponse.json({ results });
}
