import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";
import { sendPushNotifications } from "@/lib/web-push";
import { sendDiscordDms } from "@/lib/discord-dm";

export const dynamic = "force-dynamic";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function getCitizen(discordId: string) {
  return getActiveChatCitizen(discordId);
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  try {
    const citizen = await getCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const expiresBefore = new Date(Date.now() - 60_000);
    const records = await prisma.voiceCall.findMany({
      where: {
        status: { in: ["RINGING", "ACTIVE"] },
        OR: [{ callerId: citizen.id }, { calleeId: citizen.id }],
      },
      orderBy: { createdAt: "desc" },
      include: {
        caller: { select: { id: true, nombres: true, apellidos: true } },
        callee: { select: { id: true, nombres: true, apellidos: true } },
      },
    });
    const calls = records.filter((call) =>
      call.status === "RINGING"
        ? call.createdAt >= expiresBefore
        : call.updatedAt >= expiresBefore,
    );
    return NextResponse.json({
      calls: calls.map((call) => {
        const peer = call.callerId === citizen.id ? call.callee : call.caller;
        return {
          id: call.id,
          conversationId: call.conversationId,
          callerId: call.callerId,
          calleeId: call.calleeId,
          role: call.callerId === citizen.id ? "caller" : "callee",
          peerName: `${peer.nombres} ${peer.apellidos}`,
          status: call.status,
          createdAt: call.createdAt,
        };
      }),
    });
  } catch (error) {
    console.error("No se pudieron consultar las llamadas:", error);
    return NextResponse.json({ error: "No se pudieron consultar las llamadas." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.conversationId !== "string") {
    return NextResponse.json({ error: "Selecciona un chat individual para llamar." }, { status: 400 });
  }

  try {
    const citizen = await getCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const conversation = await prisma.chatConversation.findFirst({
      where: {
        id: body.conversationId,
        OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }],
      },
      select: {
        id: true,
        leftCitizenId: true,
        rightCitizenId: true,
        leftCitizen: { select: { discordId: true } },
        rightCitizen: { select: { discordId: true } },
      },
    });
    if (!conversation) return NextResponse.json({ error: "No tienes acceso a este chat." }, { status: 403 });

    const peerId = conversation.leftCitizenId === citizen.id
      ? conversation.rightCitizenId
      : conversation.leftCitizenId;
    const peerDiscordId = conversation.leftCitizenId === citizen.id
      ? conversation.rightCitizen.discordId
      : conversation.leftCitizen.discordId;
    const preference = await prisma.chatDirectPreference.findUnique({
      where: { conversationId_citizenId: { conversationId: conversation.id, citizenId: peerId } },
      select: { muted: true },
    });
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 60_000);
    const participants = [citizen.id, peerId];
    await Promise.all([
      prisma.voiceCall.updateMany({
        where: {
          status: "RINGING",
          createdAt: { lt: staleBefore },
          OR: [
            { callerId: { in: participants } },
            { calleeId: { in: participants } },
          ],
        },
        data: { status: "MISSED", endedAt: now },
      }),
      prisma.voiceCall.updateMany({
        where: {
          status: "ACTIVE",
          updatedAt: { lt: staleBefore },
          OR: [
            { callerId: { in: participants } },
            { calleeId: { in: participants } },
          ],
        },
        data: { status: "ENDED", endedAt: now },
      }),
      prisma.groupVoiceCall.updateMany({
        where: { status: "ACTIVE", updatedAt: { lt: staleBefore } },
        data: { status: "ENDED", endedAt: now },
      }),
    ]);
    const call = await prisma.$transaction(async (tx) => {
      const [busyCall, busyGroupCall] = await Promise.all([
        tx.voiceCall.findFirst({
          where: {
            status: { in: ["RINGING", "ACTIVE"] },
            OR: [
              { callerId: { in: participants } },
              { calleeId: { in: participants } },
            ],
          },
          select: { id: true },
        }),
        tx.groupVoiceCall.findFirst({
          where: {
            status: "ACTIVE",
            participants: {
              some: {
                citizenId: { in: participants },
                status: { in: ["RINGING", "JOINED"] },
              },
            },
          },
          select: { id: true },
        }),
      ]);
      if (busyCall || busyGroupCall) return null;
      return tx.voiceCall.create({
        data: {
          conversationId: conversation.id,
          callerId: citizen.id,
          calleeId: peerId,
        },
      });
    });
    if (!call) return NextResponse.json({ error: "Tú o la otra persona ya están en una llamada." }, { status: 409 });
    if (!preference?.muted) await Promise.all([
      sendPushNotifications(
        [peerId],
        { title: "Llamada entrante", body: `${citizen.nombres} te está llamando.`, url: "/" },
      ),
      sendDiscordDms(
        [peerDiscordId],
        `📞 Llamada entrante de ${citizen.nombres} ${citizen.apellidos} por WhatsApp.\nAbre ${process.env.NEXTAUTH_URL ?? "/"}`,
      ),
    ]);
    return NextResponse.json({ call: { id: call.id, status: call.status } }, { status: 201 });
  } catch (error) {
    console.error("No se pudo iniciar la llamada:", error);
    return NextResponse.json({ error: "No se pudo iniciar la llamada." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.callId !== "string" || typeof body.action !== "string") {
    return NextResponse.json({ error: "La acción de llamada no es válida." }, { status: 400 });
  }
  const transitions: Record<string, { status: string; allowed: string[]; role: "caller" | "callee" | "either" }> = {
    answer: { status: "ACTIVE", allowed: ["RINGING"], role: "callee" },
    reject: { status: "DECLINED", allowed: ["RINGING"], role: "callee" },
    end: { status: "ENDED", allowed: ["RINGING", "ACTIVE"], role: "either" },
    heartbeat: { status: "ACTIVE", allowed: ["ACTIVE"], role: "either" },
  };
  const transition = transitions[body.action];
  if (!transition) return NextResponse.json({ error: "Acción de llamada desconocida." }, { status: 400 });

  try {
    const citizen = await getCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const call = await prisma.voiceCall.findUnique({
      where: { id: body.callId },
      select: { id: true, callerId: true, calleeId: true, status: true },
    });
    if (!call || (call.callerId !== citizen.id && call.calleeId !== citizen.id)) {
      return NextResponse.json({ error: "No tienes acceso a esta llamada." }, { status: 403 });
    }
    if (transition.role === "callee" && call.calleeId !== citizen.id) {
      return NextResponse.json({ error: "Solo quien recibe la llamada puede realizar esa acción." }, { status: 403 });
    }
    if (!transition.allowed.includes(call.status)) {
      return NextResponse.json({ error: "La llamada ya no está disponible." }, { status: 409 });
    }

    const updated = await prisma.voiceCall.updateMany({
      where: { id: call.id, status: { in: transition.allowed } },
      data: {
        status: transition.status,
        ...(transition.status === "ENDED" || transition.status === "DECLINED" ? { endedAt: new Date() } : {}),
      },
    });
    if (!updated.count) return NextResponse.json({ error: "La llamada ya cambió de estado." }, { status: 409 });
    if (transition.status === "ENDED" || transition.status === "DECLINED") {
      await prisma.voiceCallSignal.deleteMany({ where: { callId: call.id } });
    }
    return NextResponse.json({ callId: call.id, status: transition.status });
  } catch (error) {
    console.error("No se pudo actualizar la llamada:", error);
    return NextResponse.json({ error: "No se pudo actualizar la llamada." }, { status: 500 });
  }
}
