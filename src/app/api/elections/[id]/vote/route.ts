import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { authOptions } from "@/lib/auth";
import { hasActiveSanction } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function POST(request: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord para votar." }, 401);
  if (await hasActiveSanction(discordId)) return json({ error: "Tu acceso está suspendido." }, 403);

  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("candidateId" in body) ||
    typeof body.candidateId !== "string" ||
    !body.candidateId
  ) {
    return json({ error: "Selecciona un candidato válido." }, 400);
  }

  try {
    await prisma.$transaction(async (tx) => {
      const election = await tx.election.findUnique({
        where: { id: params.id },
        select: { id: true, status: true, secretVote: true },
      });
      if (!election) throw new Error("ELECTION_NOT_FOUND");
      if (election.status !== "OPEN") throw new Error("ELECTION_CLOSED");

      const candidate = await tx.candidate.findFirst({
        where: { id: body.candidateId, electionId: election.id },
        select: { id: true },
      });
      if (!candidate) throw new Error("INVALID_CANDIDATE");

      await tx.voterLog.create({
        data: {
          electionId: election.id,
          voterDiscordId: discordId,
          voterUsername: session.user?.name ?? null,
        },
      });
      await tx.vote.create({
        data: {
          electionId: election.id,
          candidateId: candidate.id,
          voterDiscordId: election.secretVote ? null : discordId,
        },
      });
    });
    return json({ ok: true, message: "Tu voto fue registrado correctamente." });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ELECTION_NOT_FOUND") return json({ error: "Elección no encontrada." }, 404);
      if (error.message === "ELECTION_CLOSED") return json({ error: "Esta elección ya está cerrada." }, 409);
      if (error.message === "INVALID_CANDIDATE") return json({ error: "El candidato no pertenece a esta elección." }, 400);
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return json({ error: "Ya registraste tu voto en esta elección." }, 409);
    }
    console.error("No se pudo registrar el voto:", error);
    return json({ error: "No se pudo registrar tu voto." }, 500);
  }
}
