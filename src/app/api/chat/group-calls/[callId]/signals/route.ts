import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

type SignalType = "OFFER" | "ANSWER" | "ICE";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isSignalType(value: unknown): value is SignalType {
  return value === "OFFER" || value === "ANSWER" || value === "ICE";
}

function isSignalPayload(type: SignalType, payload: unknown) {
  if (!isObject(payload)) return false;
  if (type === "OFFER" || type === "ANSWER") {
    return payload.type === type.toLowerCase() &&
      typeof payload.sdp === "string" &&
      payload.sdp.length > 0 &&
      payload.sdp.length <= 12_000;
  }
  return typeof payload.candidate === "string" &&
    payload.candidate.length <= 4_000 &&
    (payload.sdpMid === undefined || payload.sdpMid === null || typeof payload.sdpMid === "string") &&
    (payload.sdpMLineIndex === undefined || payload.sdpMLineIndex === null || typeof payload.sdpMLineIndex === "number");
}

export async function GET(
  _request: Request,
  context: { params: { callId: string } },
) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const participant = await prisma.groupVoiceCallParticipant.findFirst({
      where: {
        callId: context.params.callId,
        citizenId: citizen.id,
        status: "JOINED",
        call: { status: "ACTIVE" },
      },
      select: { callId: true },
    });
    if (!participant) return NextResponse.json({ error: "No tienes acceso a esta llamada grupal." }, { status: 403 });

    const signals = await prisma.groupVoiceCallSignal.findMany({
      where: { callId: participant.callId, recipientId: citizen.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 500,
    });
    return NextResponse.json({
      signals: signals.reverse().map((signal) => ({
        id: signal.id,
        senderId: signal.senderId,
        type: signal.type,
        payload: JSON.parse(signal.payload),
      })),
    });
  } catch (error) {
    console.error("No se pudo consultar la señalización de llamada grupal:", error);
    return NextResponse.json({ error: "No se pudo consultar la señalización grupal." }, { status: 500 });
  }
}

export async function POST(
  request: Request,
  context: { params: { callId: string } },
) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 16_000) {
    return NextResponse.json({ error: "La señal de llamada es demasiado grande." }, { status: 413 });
  }

  const body: unknown = await request.json().catch(() => null);
  if (
    !isObject(body) ||
    typeof body.recipientId !== "string" ||
    !isSignalType(body.type)
  ) {
    return NextResponse.json({ error: "La señal de llamada grupal no es válida." }, { status: 400 });
  }
  const type = body.type;
  if (!isSignalPayload(type, body.payload) || JSON.stringify(body.payload).length > 15_000) {
    return NextResponse.json({ error: "El contenido de la señal grupal no es válido." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    if (body.recipientId === citizen.id) {
      return NextResponse.json({ error: "No puedes enviarte una señal a ti mismo." }, { status: 400 });
    }

    const call = await prisma.groupVoiceCall.findFirst({
      where: {
        id: context.params.callId,
        status: "ACTIVE",
        AND: [
          { participants: { some: { citizenId: citizen.id, status: "JOINED" } } },
          { participants: { some: { citizenId: body.recipientId, status: "JOINED" } } },
        ],
      },
      select: { id: true },
    });
    if (!call) return NextResponse.json({ error: "No tienes acceso a este participante de la llamada." }, { status: 403 });

    const signal = await prisma.groupVoiceCallSignal.create({
      data: {
        callId: call.id,
        senderId: citizen.id,
        recipientId: body.recipientId,
        type,
        payload: JSON.stringify(body.payload),
      },
      select: { id: true, createdAt: true },
    });
    return NextResponse.json({ id: signal.id, createdAt: signal.createdAt }, { status: 201 });
  } catch (error) {
    console.error("No se pudo enviar la señalización de llamada grupal:", error);
    return NextResponse.json({ error: "No se pudo enviar la señalización grupal." }, { status: 500 });
  }
}
