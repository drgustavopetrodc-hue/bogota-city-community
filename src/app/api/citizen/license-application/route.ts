import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { hasActiveSanction } from "@/lib/access";
import { authOptions } from "@/lib/auth";
import { gradeAnswers, getPublicQuestions, PASSING_SCORE } from "@/lib/driving-quiz";
import { prisma } from "@/lib/prisma";
import { botCharacterIdentity, getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";

export const dynamic = "force-dynamic";

class ApplicationError extends Error {}

async function getCitizenId() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return { error: "Inicia sesión con Discord.", status: 401 as const };
  const guild = await getSharedGuildId();
  if (!guild) return { error: "La economía compartida no está configurada.", status: 503 as const };
  const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guild, discordId));
  if (!citizen) return { error: "Debes tener una cédula para solicitar la licencia.", status: 404 as const };
  return {
    citizenId: citizen.id,
    discordId: botCharacterIdentity(citizen.discordId).user,
  };
}

export async function GET() {
  const result = await getCitizenId();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });

  const application = await prisma.licenseApplication.findFirst({
    where: { citizenId: result.citizenId, categoria: "B1" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      categoria: true,
      score: true,
      status: true,
      rejectionReason: true,
      reviewedBy: true,
      reviewedAt: true,
      createdAt: true,
    },
  });
  const license = await prisma.license.findFirst({
    where: { citizenId: result.citizenId, categoria: "B1", estado: { not: "CANCELADA" } },
    select: { id: true, categoria: true, estado: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ questions: getPublicQuestions(), application, license, passingScore: PASSING_SCORE });
}

export async function POST(request: Request) {
  const result = await getCitizenId();
  if ("error" in result) return NextResponse.json({ error: result.error }, { status: result.status });
  if (await hasActiveSanction(result.discordId)) {
    return NextResponse.json(
      { error: "Tu acceso al portal está suspendido por una sanción vigente." },
      { status: 403 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "La solicitud no es válida." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json({ error: "Responde todas las preguntas del examen." }, { status: 400 });
  }
  const score = gradeAnswers((body as Record<string, unknown>).answers);
  if (score === null) {
    return NextResponse.json({ error: "Responde todas las preguntas del examen." }, { status: 400 });
  }
  if (score < PASSING_SCORE) {
    return NextResponse.json({ score, passingScore: PASSING_SCORE, passed: false });
  }

  try {
    const application = await prisma.$transaction(async (tx) => {
      const current = await tx.licenseApplication.findFirst({
        where: { citizenId: result.citizenId, categoria: "B1" },
        orderBy: { createdAt: "desc" },
      });
      if (current?.status === "PENDIENTE") {
        throw new ApplicationError("Ya tienes una solicitud de licencia pendiente de revisión.");
      }
      const license = await tx.license.findFirst({
        where: { citizenId: result.citizenId, categoria: "B1", estado: { not: "CANCELADA" } },
      });
      if (license) throw new ApplicationError("Ya tienes una licencia B1 vigente o suspendida.");

      return tx.licenseApplication.create({
        data: { citizenId: result.citizenId, categoria: "B1", score, status: "PENDIENTE" },
        select: {
          id: true,
          categoria: true,
          score: true,
          status: true,
          rejectionReason: true,
          reviewedBy: true,
          reviewedAt: true,
          createdAt: true,
        },
      });
    });
    return NextResponse.json({ score, passingScore: PASSING_SCORE, passed: true, application });
  } catch (error) {
    if (error instanceof ApplicationError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    console.error("No se pudo guardar la solicitud de licencia:", error);
    return NextResponse.json({ error: "No se pudo enviar la solicitud." }, { status: 500 });
  }
}
