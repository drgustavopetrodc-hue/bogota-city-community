import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { audit, fail, getAccess, hasActiveSanction, isObject, requirePanel, str } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

export const dynamic = "force-dynamic";
const STATUSES = ["RECIBIDA", "EN_REVISION", "INVESTIGACION", "ARCHIVADA"];

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return fail("Inicia sesión con Discord.", 401);

  const mineOnly = new URL(request.url).searchParams.get("mine") === "1";
  const access = await getAccess(discordId);
  const complaints = await prisma.judicialComplaint.findMany({
    where: access.fiscalia && !mineOnly ? undefined : { reporterId: discordId },
    include: { investigation: { select: { id: true, status: true } } },
    orderBy: { createdAt: "desc" },
    take: access.fiscalia ? 100 : 30,
  });
  return NextResponse.json({ complaints, staff: access.fiscalia });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const reporterId = session?.user?.discordId;
  if (!reporterId) return fail("Inicia sesión con Discord para presentar una denuncia.", 401);
  if (await hasActiveSanction(reporterId)) return fail("Tu acceso al portal está suspendido.", 403);

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa el formulario de denuncia.");
  const title = str(body.title, 120);
  const category = str(body.category, 40);
  const subjectName = str(body.subjectName, 120);
  const description = str(body.description, 2000);
  if (title.length < 5 || subjectName.length < 2 || description.length < 20) {
    return fail("Completa el título, la persona denunciada y una descripción de al menos 20 caracteres.");
  }
  if (!["CONVIVENCIA", "DELITO", "CORRUPCION", "OTRO"].includes(category)) {
    return fail("Selecciona una categoría válida.");
  }

  const guild = getSharedGuildId();
  const citizen = guild
    ? await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, reporterId))
    : await prisma.citizen.findUnique({
        where: { discordId: reporterId },
        select: { id: true },
      });
  const complaint = await prisma.judicialComplaint.create({
    data: {
      reporterId,
      reporterName: session?.user?.discordTag ?? session?.user?.name ?? reporterId,
      citizenId: citizen?.id,
      subjectName,
      title,
      category,
      description,
    },
    select: { id: true, status: true, createdAt: true },
  });
  return NextResponse.json({ complaint });
}

export async function PATCH(request: Request) {
  const guard = await requirePanel(["fiscalia"]);
  if (!guard.ok) return guard.response;
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const id = str(body.id, 40);
  const status = str(body.status, 20);
  const assignedTo = str(body.assignedTo, 100);
  if (!STATUSES.includes(status)) return fail("Estado de denuncia inválido.");
  const result = await prisma.judicialComplaint.updateMany({
    where: { id },
    data: { status, assignedTo: assignedTo || null },
  });
  if (!result.count) return fail("Denuncia no encontrada.", 404);
  await audit(guard, "DENUNCIA_ACTUALIZADA", `${id}: ${status}`);
  return NextResponse.json({ ok: true });
}
