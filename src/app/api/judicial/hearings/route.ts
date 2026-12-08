import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { parseBogotaDateTime } from "@/lib/judicial-time";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const STATUSES = ["PROGRAMADA", "REALIZADA", "CANCELADA"];

export async function GET() {
  const guard = await requirePanel(["judicatura"]);
  if (!guard.ok) return guard.response;
  const hearings = await prisma.judicialHearing.findMany({
    include: { courtCase: { select: { radicado: true, titulo: true } } },
    orderBy: { scheduledAt: "asc" },
    take: 100,
  });
  return NextResponse.json({ hearings });
}

export async function POST(request: Request) {
  const guard = await requirePanel(["judicatura"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa los datos de la audiencia.");
  const title = str(body.title, 120);
  const location = str(body.location, 160);
  const notes = str(body.notes, 1000);
  const caseId = str(body.caseId, 40);
  const scheduledAt = parseBogotaDateTime(body.scheduledAt);
  if (title.length < 3 || !location || !scheduledAt) {
    return fail("Escribe un título, lugar y fecha válida para la audiencia.");
  }
  if (scheduledAt.getTime() <= Date.now()) return fail("La audiencia debe programarse para una fecha futura.");
  if (caseId && !(await prisma.courtCase.findUnique({ where: { id: caseId } }))) {
    return fail("No se encontró el caso relacionado.", 404);
  }
  const hearing = await prisma.judicialHearing.create({
    data: {
      title,
      location,
      notes,
      caseId: caseId || null,
      scheduledAt,
      createdBy: guard.tag,
    },
  });
  await audit(guard, "AUDIENCIA_PROGRAMADA", `${hearing.id}: ${title}`);
  return NextResponse.json({ hearing });
}

export async function PATCH(request: Request) {
  const guard = await requirePanel(["judicatura"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const id = str(body.id, 40);
  const status = str(body.status, 20);
  if (!STATUSES.includes(status)) return fail("Estado de audiencia inválido.");
  const result = await prisma.judicialHearing.updateMany({ where: { id }, data: { status } });
  if (!result.count) return fail("Audiencia no encontrada.", 404);
  await audit(guard, "AUDIENCIA_ESTADO", `${id}: ${status}`);
  return NextResponse.json({ ok: true });
}
