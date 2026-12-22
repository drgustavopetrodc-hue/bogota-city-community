import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getAccess, hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function boundedText(value: unknown, min: number, max: number) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

export async function GET() {
  try {
    const elections = await prisma.election.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { candidates: true, voterLogs: true } } },
    });
    return json(elections);
  } catch (error) {
    console.error("No se pudieron cargar las elecciones:", error);
    return json({ error: "No se pudieron cargar las elecciones." }, 500);
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (await hasActiveSanction(discordId) || !(await getAccess(discordId)).admin) {
    return json({ error: "No tienes permiso para administrar elecciones." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (
    !isObject(body) ||
    typeof body.title !== "string" ||
    typeof body.description !== "string" ||
    (body.secretVote !== undefined && typeof body.secretVote !== "boolean") ||
    !Array.isArray(body.candidates) ||
    body.candidates.length < 2 ||
    body.candidates.length > 30
  ) {
    return json({ error: "Revisa el título, descripción y al menos dos candidatos." }, 400);
  }
  const title = body.title.trim();
  const description = body.description.trim();
  if (!boundedText(title, 3, 120) || !boundedText(description, 5, 1000)) {
    return json({ error: "Revisa el título, descripción y al menos dos candidatos." }, 400);
  }

  const candidates = [];
  for (const candidate of body.candidates) {
    if (
      !isObject(candidate) ||
      typeof candidate.name !== "string" ||
      (candidate.partyOrRole !== undefined && typeof candidate.partyOrRole !== "string") ||
      (candidate.proposal !== undefined && typeof candidate.proposal !== "string") ||
      (candidate.avatarUrl !== undefined && typeof candidate.avatarUrl !== "string")
    ) {
      return json({ error: "Uno de los candidatos tiene datos inválidos." }, 400);
    }

    const name = candidate.name.trim();
    const partyOrRole = typeof candidate.partyOrRole === "string" ? candidate.partyOrRole.trim() : "";
    const proposal = typeof candidate.proposal === "string" ? candidate.proposal.trim() : "";
    const avatarUrl = typeof candidate.avatarUrl === "string" ? candidate.avatarUrl.trim() : "";
    if (!boundedText(name, 2, 80)) {
      return json({ error: "El nombre de cada candidato debe tener entre 2 y 80 caracteres." }, 400);
    }
    if (partyOrRole.length > 80 || proposal.length > 500 || avatarUrl.length > 500) {
      return json({ error: "Los datos de un candidato superan el límite permitido." }, 400);
    }
    if (avatarUrl && (!/^https:\/\//i.test(avatarUrl) || !URL.canParse(avatarUrl))) {
      return json({ error: "La foto de un candidato debe usar una URL HTTPS válida." }, 400);
    }
    candidates.push({
      name,
      partyOrRole: partyOrRole || null,
      proposal: proposal || null,
      avatarUrl: avatarUrl || null,
    });
  }

  try {
    const election = await prisma.election.create({
      data: {
        title,
        description,
        secretVote: body.secretVote !== false,
        candidates: { create: candidates },
      },
      include: { candidates: true },
    });
    return json(election, 201);
  } catch (error) {
    console.error("No se pudo crear la elección:", error);
    return json({ error: "No se pudo crear la elección." }, 500);
  }
}
