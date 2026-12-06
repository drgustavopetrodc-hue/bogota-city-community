import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const STATES = ["ABIERTO", "SENTENCIADO", "ARCHIVADO"];

export async function GET() {
  const guard = await requirePanel(["corte"]);
  if (!guard.ok) return guard.response;

  const cases = await prisma.courtCase.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: { citizen: { select: { nuip: true, nombres: true, apellidos: true } } },
  });
  return NextResponse.json({ cases });
}

export async function POST(request: Request) {
  const guard = await requirePanel(["corte"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const titulo = str(body.titulo, 120);
  const descripcion = str(body.descripcion, 1000);
  const nuip = str(body.nuip, 20);
  if (titulo.length < 3 || descripcion.length < 3) return fail("Completa el titulo y la descripcion.");

  let citizenId: string | null = null;
  if (nuip) {
    const citizen = await prisma.citizen.findUnique({ where: { nuip } });
    if (!citizen) return fail("No existe un ciudadano con ese NUIP.", 404);
    citizenId = citizen.id;
  }

  const year = new Date().getFullYear();
  const radicado = `CSJ-${year}-${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
  await prisma.courtCase.create({
    data: { radicado, citizenId, titulo, descripcion, emisor: guard.tag },
  });
  await audit(guard, "CASO_NUEVO", `${radicado}: ${titulo}`);
  return NextResponse.json({ ok: true, radicado });
}

export async function PATCH(request: Request) {
  const guard = await requirePanel(["corte"]);
  if (!guard.ok) return guard.response;

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud invalida.");

  const estado = str(body.estado, 20);
  const sentencia = str(body.sentencia, 1000);
  if (!STATES.includes(estado)) return fail("Estado invalido.");
  if (estado === "SENTENCIADO" && sentencia.length < 3) return fail("Escribe la sentencia.");

  const result = await prisma.courtCase.updateMany({
    where: { id: str(body.id, 40) },
    data: { estado, sentencia: estado === "SENTENCIADO" ? sentencia : null },
  });
  if (!result.count) return fail("Caso no encontrado.", 404);
  await audit(guard, "CASO_ESTADO", `${str(body.id, 40)} -> ${estado}`);
  return NextResponse.json({ ok: true });
}
