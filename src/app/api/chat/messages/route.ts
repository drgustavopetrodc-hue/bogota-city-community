import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { ensurePhoneNumber } from "@/lib/phone-number";

export const dynamic = "force-dynamic";

async function getActiveCitizen(discordId: string) {
  const guildId = getSharedGuildId();
  if (!guildId) throw new Error("Configura DISCORD_GUILD_ID para vincular los datos ciudadanos.");
  const citizen = await prisma.$transaction((tx) => syncSharedCitizen(tx, guildId, discordId));
  if (!citizen) return null;
  await ensurePhoneNumber(citizen.id);
  return citizen;
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const conversationId = new URL(request.url).searchParams.get("conversationId");
  if (!conversationId) return NextResponse.json({ error: "Selecciona una conversación." }, { status: 400 });

  try {
    const citizen = await getActiveCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const conversation = await prisma.chatConversation.findFirst({
      where: {
        id: conversationId,
        OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }],
      },
      select: { id: true },
    });
    if (!conversation) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });

    const messages = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { sender: { select: { nombres: true, apellidos: true } } },
    });
    return NextResponse.json({
      messages: messages.reverse().map((message) => ({
        id: message.id,
        body: message.body,
        senderId: message.senderId,
        senderName: `${message.sender.nombres} ${message.sender.apellidos}`,
        createdAt: message.createdAt,
      })),
    });
  } catch (error) {
    console.error("No se pudieron cargar los mensajes:", error);
    return NextResponse.json({ error: "No se pudieron cargar los mensajes." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  if (
    typeof body !== "object" ||
    body === null ||
    !("conversationId" in body) ||
    !("body" in body) ||
    typeof body.conversationId !== "string" ||
    typeof body.body !== "string"
  ) {
    return NextResponse.json({ error: "El mensaje no es válido." }, { status: 400 });
  }
  const messageBody = body.body.trim();
  if (!messageBody || messageBody.length > 2000) {
    return NextResponse.json({ error: "El mensaje debe tener entre 1 y 2000 caracteres." }, { status: 400 });
  }

  try {
    const citizen = await getActiveCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const conversation = await prisma.chatConversation.findFirst({
      where: {
        id: body.conversationId,
        OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }],
      },
      select: { id: true },
    });
    if (!conversation) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });

    const message = await prisma.$transaction(async (tx) => {
      const created = await tx.chatMessage.create({
        data: { conversationId: conversation.id, senderId: citizen.id, body: messageBody },
      });
      await tx.chatConversation.update({
        where: { id: conversation.id },
        data: { updatedAt: created.createdAt },
      });
      return created;
    });
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    console.error("No se pudo enviar el mensaje:", error);
    return NextResponse.json({ error: "No se pudo enviar el mensaje." }, { status: 500 });
  }
}
