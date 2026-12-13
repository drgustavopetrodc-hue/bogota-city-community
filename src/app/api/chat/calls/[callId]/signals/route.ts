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

async function getAuthorizedCall(callId: string, citizenId: string) {
  return prisma.voiceCall.findFirst({
    where: {
      id: callId,
      status: { in: ["RINGING", "ACTIVE"] },
      OR: [{ callerId: citizenId }, { calleeId: citizenId }],
    },
    select: { id: true },
  });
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
    const call = await getAuthorizedCall(context.params.callId, citizen.id);
    if (!call) return NextResponse.json({ error: "No tienes acceso a esta llamada." }, { status: 403 });
    const signals = await prisma.voiceCallSignal.findMany({
      where: { callId: call.id },
      orderBy: { createdAt: "desc" },
      take: 100,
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
    console.error("No se pudo consultar la señalización de llamada:", error);
    return NextResponse.json({ error: "No se pudo consultar la llamada." }, { status: 500 });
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
  if (contentLength > 16_000) return NextResponse.json({ error: "La señal de llamada es demasiado grande." }, { status: 413 });
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || !isSignalType(body.type)) {
    return NextResponse.json({ error: "La señal de llamada no es válida." }, { status: 400 });
  }
  const type = body.type;
  if (!isSignalPayload(type, body.payload) || JSON.stringify(body.payload).length > 15_000) {
    return NextResponse.json({ error: "El contenido de la señal no es válido." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const call = await getAuthorizedCall(context.params.callId, citizen.id);
    if (!call) return NextResponse.json({ error: "No tienes acceso a esta llamada." }, { status: 403 });
    const signal = await prisma.voiceCallSignal.create({
      data: {
        callId: call.id,
        senderId: citizen.id,
        type,
        payload: JSON.stringify(body.payload),
      },
      select: { id: true, createdAt: true },
    });
    return NextResponse.json({ id: signal.id, createdAt: signal.createdAt }, { status: 201 });
  } catch (error) {
    console.error("No se pudo guardar la señal de llamada:", error);
    return NextResponse.json({ error: "No se pudo enviar la señal de llamada." }, { status: 500 });
  }
}
