import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";
import { sendPushNotifications } from "@/lib/web-push";
import { sendDiscordDms } from "@/lib/discord-dm";

export const dynamic = "force-dynamic";

const MAX_PARTICIPANTS = 6;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const calls = await prisma.groupVoiceCall.findMany({
      where: {
        status: "ACTIVE",
        updatedAt: { gte: new Date(Date.now() - 60_000) },
        participants: {
          some: {
            citizenId: citizen.id,
            status: { in: ["RINGING", "JOINED"] },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      include: {
        group: { select: { id: true, name: true } },
        creator: { select: { id: true, nombres: true, apellidos: true } },
        participants: {
          include: {
            citizen: { select: { id: true, nombres: true, apellidos: true } },
          },
        },
      },
    });

    return NextResponse.json({
      calls: calls.map((call) => ({
        id: call.id,
        groupId: call.groupId,
        groupName: call.group.name,
        creatorId: call.creatorId,
        creatorName: `${call.creator.nombres} ${call.creator.apellidos}`,
        participantStatus: call.participants.find((participant) => participant.citizenId === citizen.id)?.status,
        participants: call.participants.map((participant) => ({
          citizenId: participant.citizenId,
          name: `${participant.citizen.nombres} ${participant.citizen.apellidos}`,
          status: participant.status,
        })),
      })),
    });
  } catch (error) {
    console.error("No se pudieron consultar las llamadas grupales:", error);
    return NextResponse.json({ error: "No se pudieron consultar las llamadas grupales." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.groupId !== "string") {
    return NextResponse.json({ error: "Selecciona un grupo para llamar." }, { status: 400 });
  }
  if (
    body.participantIds !== undefined &&
    (!Array.isArray(body.participantIds) ||
      !body.participantIds.every((id): id is string => typeof id === "string"))
  ) {
    return NextResponse.json({ error: "La lista de participantes no es válida." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });

    const group = await prisma.chatGroup.findFirst({
      where: {
        id: body.groupId,
        members: { some: { citizenId: citizen.id } },
      },
      include: { members: { select: { citizenId: true, muted: true } } },
    });
    if (!group) return NextResponse.json({ error: "No tienes acceso a este grupo." }, { status: 403 });

    const memberIds = group.members.map((member) => member.citizenId);
    const requestedIds = body.participantIds as string[] | undefined;
    if (!requestedIds && memberIds.length > MAX_PARTICIPANTS) {
      return NextResponse.json(
        { error: "Selecciona hasta cinco participantes además de ti para iniciar la llamada." },
        { status: 400 },
      );
    }
    const participantIds = Array.from(new Set(requestedIds ?? memberIds));
    if (
      participantIds.length < 2 ||
      participantIds.length > MAX_PARTICIPANTS ||
      !participantIds.includes(citizen.id) ||
      participantIds.some((id) => !memberIds.includes(id))
    ) {
      return NextResponse.json(
        { error: `La llamada debe incluirte y tener entre 2 y ${MAX_PARTICIPANTS} integrantes del grupo.` },
        { status: 400 },
      );
    }

    const now = new Date();
    const staleBefore = new Date(now.getTime() - 60_000);
    await Promise.all([
      prisma.groupVoiceCall.updateMany({
        where: { status: "ACTIVE", updatedAt: { lt: staleBefore } },
        data: { status: "ENDED", endedAt: now },
      }),
      prisma.voiceCall.updateMany({
        where: {
          status: "RINGING",
          createdAt: { lt: staleBefore },
          OR: [
            { callerId: { in: participantIds } },
            { calleeId: { in: participantIds } },
          ],
        },
        data: { status: "MISSED", endedAt: now },
      }),
      prisma.voiceCall.updateMany({
        where: {
          status: "ACTIVE",
          updatedAt: { lt: staleBefore },
          OR: [
            { callerId: { in: participantIds } },
            { calleeId: { in: participantIds } },
          ],
        },
        data: { status: "ENDED", endedAt: now },
      }),
    ]);

    const call = await prisma.$transaction(async (tx) => {
      const [busyDirectCall, busyGroupCall] = await Promise.all([
        tx.voiceCall.findFirst({
          where: {
            status: { in: ["RINGING", "ACTIVE"] },
            OR: [
              { callerId: { in: participantIds } },
              { calleeId: { in: participantIds } },
            ],
          },
          select: { id: true },
        }),
        tx.groupVoiceCall.findFirst({
          where: {
            status: "ACTIVE",
            participants: {
              some: {
                citizenId: { in: participantIds },
                status: { in: ["RINGING", "JOINED"] },
              },
            },
          },
          select: { id: true },
        }),
      ]);
      if (busyDirectCall || busyGroupCall) return null;

      return tx.groupVoiceCall.create({
        data: {
          groupId: group.id,
          creatorId: citizen.id,
          participants: {
            create: participantIds.map((participantId) => ({
              citizenId: participantId,
              status: participantId === citizen.id ? "JOINED" : "RINGING",
              ...(participantId === citizen.id ? { joinedAt: now } : {}),
            })),
          },
        },
        include: {
          group: { select: { id: true, name: true } },
          creator: { select: { id: true, nombres: true, apellidos: true } },
          participants: {
            include: { citizen: { select: { id: true, nombres: true, apellidos: true } } },
          },
        },
      });
    });
    if (!call) {
      return NextResponse.json({ error: "Uno o más participantes ya están en una llamada." }, { status: 409 });
    }

    const invitedIds = participantIds.filter((participantId) =>
      participantId !== citizen.id &&
      !group.members.find((member) => member.citizenId === participantId)?.muted,
    );
    const invitedAccounts = await prisma.citizen.findMany({
      where: { id: { in: invitedIds } },
      select: { discordId: true },
    });
    await Promise.all([
      sendPushNotifications(invitedIds, {
        title: `Llamada grupal · ${group.name}`,
        body: `${citizen.nombres} está llamando al grupo.`,
        url: "/",
      }),
      sendDiscordDms(
        invitedAccounts.map((account) => account.discordId),
        `📞 ${citizen.nombres} ${citizen.apellidos} inició una llamada en el grupo "${group.name}".\nAbre WhatsApp en ${process.env.NEXTAUTH_URL ?? "/"}`,
      ),
    ]);

    return NextResponse.json({
      call: {
        id: call.id,
        groupId: call.groupId,
        groupName: call.group.name,
        creatorId: call.creatorId,
        creatorName: `${call.creator.nombres} ${call.creator.apellidos}`,
        participantStatus: "JOINED",
        participants: call.participants.map((participant) => ({
          citizenId: participant.citizenId,
          name: `${participant.citizen.nombres} ${participant.citizen.apellidos}`,
          status: participant.status,
        })),
      },
    }, { status: 201 });
  } catch (error) {
    console.error("No se pudo iniciar la llamada grupal:", error);
    return NextResponse.json({ error: "No se pudo iniciar la llamada grupal." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (
    !isObject(body) ||
    typeof body.callId !== "string" ||
    !["answer", "reject", "leave", "end", "heartbeat"].includes(String(body.action))
  ) {
    return NextResponse.json({ error: "La acción de llamada grupal no es válida." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const call = await prisma.groupVoiceCall.findFirst({
      where: {
        id: body.callId,
        status: "ACTIVE",
        participants: { some: { citizenId: citizen.id } },
      },
      select: {
        id: true,
        creatorId: true,
        participants: {
          where: { citizenId: citizen.id },
          select: { status: true },
        },
      },
    });
    if (!call) return NextResponse.json({ error: "No tienes acceso a esta llamada grupal." }, { status: 403 });

    const action = body.action as "answer" | "reject" | "leave" | "end" | "heartbeat";
    if (action === "heartbeat") {
      if (call.creatorId !== citizen.id) {
        return NextResponse.json({ error: "Solo quien inició la llamada puede mantenerla activa." }, { status: 403 });
      }
      await prisma.groupVoiceCall.update({ where: { id: call.id }, data: { updatedAt: new Date() } });
      return NextResponse.json({ callId: call.id, status: "ACTIVE" });
    }
    if (action === "end") {
      if (call.creatorId !== citizen.id) {
        return NextResponse.json({ error: "Solo quien inició la llamada puede finalizarla para todos." }, { status: 403 });
      }
      await prisma.groupVoiceCall.updateMany({
        where: { id: call.id, status: "ACTIVE" },
        data: { status: "ENDED", endedAt: new Date() },
      });
      await prisma.groupVoiceCallSignal.deleteMany({ where: { callId: call.id } });
      return NextResponse.json({ callId: call.id, status: "ENDED" });
    }

    const expectedStatus = action === "answer" || action === "reject" ? "RINGING" : "JOINED";
    const participantStatus = action === "answer" ? "JOINED" : action === "reject" ? "DECLINED" : "LEFT";
    const updated = await prisma.groupVoiceCallParticipant.updateMany({
      where: { callId: call.id, citizenId: citizen.id, status: expectedStatus },
      data: {
        status: participantStatus,
        ...(action === "answer" ? { joinedAt: new Date() } : { leftAt: new Date() }),
      },
    });
    if (!updated.count) return NextResponse.json({ error: "La llamada ya cambió de estado." }, { status: 409 });
    await prisma.groupVoiceCall.update({ where: { id: call.id }, data: { updatedAt: new Date() } });
    return NextResponse.json({ callId: call.id, status: participantStatus });
  } catch (error) {
    console.error("No se pudo actualizar la llamada grupal:", error);
    return NextResponse.json({ error: "No se pudo actualizar la llamada grupal." }, { status: 500 });
  }
}
