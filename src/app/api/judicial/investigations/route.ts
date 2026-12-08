import { NextResponse } from "next/server";
import { audit, fail, isObject, requirePanel, str } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
const STATUSES = ["ABIERTA", "EN_CURSO", "CERRADA"];

export async function GET() {
  const guard = await requirePanel(["fiscalia"]);
  if (!guard.ok) return guard.response;
  const investigations = await prisma.judicialInvestigation.findMany({
    include: { complaint: { select: { id: true, title: true, subjectName: true, status: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return NextResponse.json({ investigations });
}

export async function POST(request: Request) {
  const guard = await requirePanel(["fiscalia"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa los datos de la investigación.");
  const title = str(body.title, 120);
  const description = str(body.description, 2000);
  const complaintId = str(body.complaintId, 40);
  const investigator = str(body.investigator, 100);
  if (title.length < 3 || description.length < 10) return fail("El título y la descripción son obligatorios.");
  if (complaintId) {
    const complaint = await prisma.judicialComplaint.findUnique({
      where: { id: complaintId },
      include: { investigation: { select: { id: true } } },
    });
    if (!complaint) return fail("No se encontró la denuncia relacionada.", 404);
    if (complaint.investigation) return fail("Esta denuncia ya tiene una investigación vinculada.", 409);
  }
  const investigation = await prisma.judicialInvestigation.create({
    data: {
      title,
      description,
      complaintId: complaintId || null,
      investigator: investigator || null,
      createdBy: guard.tag,
    },
  });
  await audit(guard, "INVESTIGACION_CREADA", `${investigation.id}: ${title}`);
  return NextResponse.json({ investigation });
}

export async function PATCH(request: Request) {
  const guard = await requirePanel(["fiscalia"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const id = str(body.id, 40);
  const status = str(body.status, 20);
  const investigator = str(body.investigator, 100);
  if (!STATUSES.includes(status)) return fail("Estado de investigación inválido.");
  const result = await prisma.judicialInvestigation.updateMany({
    where: { id },
    data: { status, investigator: investigator || null },
  });
  if (!result.count) return fail("Investigación no encontrada.", 404);
  await audit(guard, "INVESTIGACION_ACTUALIZADA", `${id}: ${status}`);
  return NextResponse.json({ ok: true });
}
