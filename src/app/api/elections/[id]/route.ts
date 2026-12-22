import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getAccess } from "@/lib/access";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

function json(data: unknown, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0" },
  });
}

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const isAdmin = session?.user?.discordId
    ? (await getAccess(session.user.discordId)).admin
    : false;

  try {
    const election = await prisma.election.findUnique({
      where: { id: params.id },
      include: {
        candidates: { include: { _count: { select: { votes: true } } } },
        _count: { select: { voterLogs: true } },
      },
    });
    if (!election) return json({ error: "Elección no encontrada." }, 404);

    const discordId = session?.user?.discordId;
    const voterLog = discordId
      ? await prisma.voterLog.findUnique({
          where: { electionId_voterDiscordId: { electionId: election.id, voterDiscordId: discordId } },
          select: { id: true },
        })
      : null;
    const canSeeResults = election.status === "CLOSED" || isAdmin;

    return json({
      id: election.id,
      title: election.title,
      description: election.description,
      status: election.status,
      secretVote: election.secretVote,
      totalVotes: election._count.voterLogs,
      hasVoted: Boolean(voterLog),
      canSeeResults,
      candidates: election.candidates.map((candidate) => ({
        id: candidate.id,
        name: candidate.name,
        partyOrRole: candidate.partyOrRole,
        proposal: candidate.proposal,
        avatarUrl: candidate.avatarUrl,
        ...(canSeeResults ? { votesCount: candidate._count.votes } : {}),
      })),
    });
  } catch (error) {
    console.error("No se pudo cargar el tarjetón electoral:", error);
    return json({ error: "No se pudo cargar esta elección." }, 500);
  }
}

export async function PATCH(request: Request, { params }: { params: { id: string } }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return json({ error: "Inicia sesión con Discord." }, 401);
  if (!(await getAccess(discordId)).admin) {
    return json({ error: "No tienes permiso para administrar elecciones." }, 403);
  }

  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("status" in body) ||
    (body.status !== "OPEN" && body.status !== "CLOSED")
  ) {
    return json({ error: "El estado de la elección no es válido." }, 400);
  }

  try {
    const updated = await prisma.election.update({
      where: { id: params.id },
      data: { status: body.status, endDate: body.status === "CLOSED" ? new Date() : null },
    });
    return json(updated);
  } catch (error) {
    console.error("No se pudo actualizar la elección:", error);
    return json({ error: "No se pudo actualizar esta elección." }, 500);
  }
}
