import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { sendPushNotifications } from "@/lib/web-push";
import { sendDiscordDms } from "@/lib/discord-dm";

export const dynamic = "force-dynamic";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const conversationId = new URL(request.url).searchParams.get("conversationId");
  const kind = new URL(request.url).searchParams.get("kind") ?? "direct";
  if (!conversationId) return NextResponse.json({ error: "Selecciona una conversación." }, { status: 400 });
  if (kind !== "direct" && kind !== "group") return NextResponse.json({ error: "Tipo de chat no válido." }, { status: 400 });

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });

    const messages = kind === "group"
      ? await (async () => {
        const membership = await prisma.chatGroupMember.findUnique({
          where: { groupId_citizenId: { groupId: conversationId, citizenId: citizen.id } },
          select: { groupId: true },
        });
        if (!membership) return null;
        return prisma.chatGroupMessage.findMany({
          where: { groupId: conversationId },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { sender: { select: { nombres: true, apellidos: true, whatsappName: true } } },
        });
      })()
      : await (async () => {
        const conversation = await prisma.chatConversation.findFirst({
          where: {
            id: conversationId,
            OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }],
          },
          select: { id: true },
        });
        if (!conversation) return null;
        return prisma.chatMessage.findMany({
          where: { conversationId },
          orderBy: { createdAt: "desc" },
          take: 100,
          include: { sender: { select: { nombres: true, apellidos: true, whatsappName: true } } },
        });
      })();
    if (!messages) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });

    return NextResponse.json({
      messages: messages.reverse().map((message) => ({
        id: message.id,
        body: message.body,
        senderId: message.senderId,
        senderName: message.sender.whatsappName || `${message.sender.nombres} ${message.sender.apellidos}`,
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
  if (!isObject(body) || typeof body.conversationId !== "string" || typeof body.body !== "string") {
    return NextResponse.json({ error: "El mensaje no es válido." }, { status: 400 });
  }
  const conversationId = body.conversationId;
  const kind = typeof body.kind === "string" ? body.kind : "direct";
  if (kind !== "direct" && kind !== "group") {
    return NextResponse.json({ error: "Tipo de chat no válido." }, { status: 400 });
  }
  const messageBody = body.body.trim();
  if (!messageBody || messageBody.length > 2000) {
    return NextResponse.json({ error: "El mensaje debe tener entre 1 y 2000 caracteres." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    let message;
    let recipients: string[];
    let conversationName: string;
    if (kind === "group") {
      const membership = await prisma.chatGroupMember.findUnique({
        where: { groupId_citizenId: { groupId: conversationId, citizenId: citizen.id } },
        include: { group: { select: { name: true } } },
      });
      if (!membership) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });
      const members = await prisma.chatGroupMember.findMany({
        where: { groupId: conversationId, citizenId: { not: citizen.id }, muted: false },
        select: { citizenId: true },
      });
      message = await prisma.$transaction(async (tx) => {
        const created = await tx.chatGroupMessage.create({
          data: { groupId: conversationId, senderId: citizen.id, body: messageBody },
        });
        await tx.chatGroup.update({
          where: { id: conversationId },
          data: { updatedAt: created.createdAt },
        });
        return created;
      });
      recipients = members.map((member) => member.citizenId);
      conversationName = membership.group.name;
    } else {
      const conversation = await prisma.chatConversation.findFirst({
        where: {
          id: conversationId,
          OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }],
        },
        select: { id: true, leftCitizenId: true, rightCitizenId: true },
      });
      if (!conversation) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });
      message = await prisma.$transaction(async (tx) => {
        const created = await tx.chatMessage.create({
          data: { conversationId: conversation.id, senderId: citizen.id, body: messageBody },
        });
        await tx.chatConversation.update({
          where: { id: conversation.id },
          data: { updatedAt: created.createdAt },
        });
        return created;
      });
      const peerId = [conversation.leftCitizenId, conversation.rightCitizenId].find((id) => id !== citizen.id)!;
      const preference = await prisma.chatDirectPreference.findUnique({
        where: { conversationId_citizenId: { conversationId, citizenId: peerId } },
        select: { muted: true },
      });
      recipients = preference?.muted ? [] : [peerId];
      conversationName = "un chat";
    }

    const recipientAccounts = await prisma.citizen.findMany({
      where: { id: { in: recipients } },
      select: { discordId: true },
    });
    const senderName = `${citizen.nombres} ${citizen.apellidos}`;
    const groupDescription = kind === "group" ? ` en el grupo "${conversationName}"` : " por WhatsApp";
    await Promise.all([
      sendPushNotifications(recipients, {
        title: `Nuevo mensaje en ${conversationName}`,
        body: "Abre WhatsApp para leer tu mensaje.",
        url: "/",
      }),
      sendDiscordDms(
        recipientAccounts.map((account) => account.discordId),
        `📩 ${senderName} te envió un mensaje${groupDescription}.\nAbre WhatsApp en ${process.env.NEXTAUTH_URL ?? "/"}`,
      ),
    ]);
    return NextResponse.json({ message }, { status: 201 });
  } catch (error) {
    console.error("No se pudo enviar el mensaje:", error);
    return NextResponse.json({ error: "No se pudo enviar el mensaje." }, { status: 500 });
  }
}

async function updateMessage(request: Request, action: "edit" | "delete") {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body) || typeof body.messageId !== "string" || (body.kind !== "group" && body.kind !== "direct")) {
    return NextResponse.json({ error: "El mensaje no es válido." }, { status: 400 });
  }
  const messageBody = action === "edit" && typeof body.body === "string" ? body.body.trim() : "";
  if (action === "edit" && (!messageBody || messageBody.length > 2000)) {
    return NextResponse.json({ error: "El mensaje debe tener entre 1 y 2000 caracteres." }, { status: 400 });
  }
  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    if (body.kind === "group") {
      const message = await prisma.chatGroupMessage.findUnique({
        where: { id: body.messageId },
        select: { id: true, senderId: true, groupId: true },
      });
      if (!message || message.senderId !== citizen.id) {
        return NextResponse.json({ error: "Solo puedes modificar tus propios mensajes." }, { status: 403 });
      }
      const membership = await prisma.chatGroupMember.findUnique({
        where: { groupId_citizenId: { groupId: message.groupId, citizenId: citizen.id } },
        select: { id: true },
      });
      if (!membership) return NextResponse.json({ error: "No tienes acceso a este grupo." }, { status: 403 });
      if (action === "delete") await prisma.chatGroupMessage.delete({ where: { id: message.id } });
      else await prisma.chatGroupMessage.update({ where: { id: message.id }, data: { body: messageBody } });
    } else {
      const message = await prisma.chatMessage.findUnique({
        where: { id: body.messageId },
        select: { id: true, senderId: true, conversationId: true },
      });
      if (!message || message.senderId !== citizen.id) {
        return NextResponse.json({ error: "Solo puedes modificar tus propios mensajes." }, { status: 403 });
      }
      const conversation = await prisma.chatConversation.findFirst({
        where: { id: message.conversationId, OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }] },
        select: { id: true },
      });
      if (!conversation) return NextResponse.json({ error: "No tienes acceso a esta conversación." }, { status: 403 });
      if (action === "delete") await prisma.chatMessage.delete({ where: { id: message.id } });
      else await prisma.chatMessage.update({ where: { id: message.id }, data: { body: messageBody } });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(`No se pudo ${action === "edit" ? "editar" : "eliminar"} el mensaje:`, error);
    return NextResponse.json({ error: `No se pudo ${action === "edit" ? "editar" : "eliminar"} el mensaje.` }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const body: unknown = await request.clone().json().catch(() => null);
  if (!isObject(body) || body.action !== "edit") {
    return NextResponse.json({ error: "Acción de mensaje no válida." }, { status: 400 });
  }
  return updateMessage(request, "edit");
}

export async function DELETE(request: Request) {
  return updateMessage(request, "delete");
}
