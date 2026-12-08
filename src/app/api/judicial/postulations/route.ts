import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { audit, fail, getAccess, hasActiveSanction, isObject, requirePanel, str, type PanelId } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
type Branch = "FISCALIA" | "JUDICATURA";
const BRANCH_ACCESS: Record<Branch, PanelId> = {
  FISCALIA: "fiscaliaMando",
  JUDICATURA: "judicaturaMando",
};

function readBranch(value: string | null | undefined): Branch | null {
  return value === "FISCALIA" || value === "JUDICATURA" ? value : null;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const branch = readBranch(params.get("branch"));
  const mineOnly = params.get("mine") === "1";
  if (!branch) return fail("Selecciona una institución válida.");
  const settings = await prisma.postulationSettings.findUnique({ where: { branch } });
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ open: settings?.open ?? false, applications: [] });

  const access = await getAccess(discordId);
  const applications = await prisma.postulation.findMany({
    where: access[BRANCH_ACCESS[branch]] && !mineOnly ? { branch } : { branch, applicantId: discordId },
    orderBy: { createdAt: "desc" },
    take: access[BRANCH_ACCESS[branch]] ? 100 : 10,
  });
  return NextResponse.json({ open: settings?.open ?? false, applications });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const applicantId = session?.user?.discordId;
  if (!applicantId) return fail("Inicia sesión con Discord para postularte.", 401);
  if (await hasActiveSanction(applicantId)) return fail("Tu acceso al portal está suspendido.", 403);
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Completa el formulario de postulación.");
  const branch = readBranch(typeof body.branch === "string" ? body.branch : null);
  if (!branch) return fail("Selecciona una institución válida.");
  const experience = str(body.experience, 2000);
  const motivation = str(body.motivation, 2000);
  if (experience.length < 10 || motivation.length < 20) {
    return fail("Cuéntanos tu experiencia y tu motivación (mínimo 20 caracteres en motivación).");
  }

  const settings = await prisma.postulationSettings.findUnique({ where: { branch } });
  if (!settings?.open) return fail("Las postulaciones de esta institución están cerradas.", 409);

  const application = await prisma.$transaction(async (tx) => {
    const pending = await tx.postulation.findFirst({
      where: { branch, applicantId, status: "PENDIENTE" },
    });
    if (pending) throw new Error("Ya tienes una postulación pendiente para esta institución.");
    return tx.postulation.create({
      data: {
        branch,
        applicantId,
        applicantName: session.user?.discordTag ?? session.user?.name ?? applicantId,
        experience,
        motivation,
      },
      select: { id: true, branch: true, status: true, createdAt: true },
    });
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes("Ya tienes")) return null;
    throw error;
  });
  if (!application) return fail("Ya tienes una postulación pendiente para esta institución.", 409);
  return NextResponse.json({ application });
}

export async function PATCH(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return fail("Solicitud inválida.");
  const branch = readBranch(typeof body.branch === "string" ? body.branch : null);
  if (!branch) return fail("Selecciona una institución válida.");
  const guard = await requirePanel([BRANCH_ACCESS[branch]]);
  if (!guard.ok) return guard.response;

  if (typeof body.open === "boolean") {
    await prisma.postulationSettings.upsert({
      where: { branch },
      create: { branch, open: body.open, updatedBy: guard.tag },
      update: { open: body.open, updatedBy: guard.tag },
    });
    await audit(guard, "POSTULACIONES_ESTADO", `${branch}: ${body.open ? "ABIERTAS" : "CERRADAS"}`);
    return NextResponse.json({ ok: true, open: body.open });
  }

  const id = str(body.id, 40);
  const status = str(body.status, 20);
  const decisionNote = str(body.decisionNote, 500);
  if (!["ACEPTADA", "RECHAZADA"].includes(status)) return fail("Decisión de postulación inválida.");
  if (status === "RECHAZADA" && decisionNote.length < 3) return fail("Escribe el motivo del rechazo.");
  const result = await prisma.postulation.updateMany({
    where: { id, branch, status: "PENDIENTE" },
    data: {
      status,
      decisionNote: decisionNote || null,
      reviewedBy: guard.tag,
      reviewedAt: new Date(),
    },
  });
  if (!result.count) return fail("Postulación no encontrada o ya revisada.", 404);
  await audit(guard, `POSTULACION_${status}`, `${branch}: ${id}`);
  return NextResponse.json({ ok: true });
}
