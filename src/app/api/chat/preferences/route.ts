import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" || body === null ||
    typeof (body as Record<string, unknown>).conversationId !== "string" ||
    typeof (body as Record<string, unknown>).muted !== "boolean"
  ) {
    return NextResponse.json({ error: "La preferencia de notificaciones no es válida." }, { status: 400 });
  }
  const { conversationId, muted } = body as { conversationId: string; muted: boolean };
  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const conversation = await prisma.chatConversation.findFirst({
      where: { id: conversationId, OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }] },
      select: { id: true },
    });
    if (!conversation) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });
    await prisma.chatDirectPreference.upsert({
      where: { conversationId_citizenId: { conversationId, citizenId: citizen.id } },
      create: { conversationId, citizenId: citizen.id, muted },
      update: { muted },
    });
    return NextResponse.json({ muted });
  } catch (error) {
    console.error("No se pudo guardar la preferencia del chat:", error);
    return NextResponse.json({ error: "No se pudo guardar la preferencia del chat." }, { status: 500 });
  }
}
