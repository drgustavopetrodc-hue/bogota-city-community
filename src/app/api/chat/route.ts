import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getActiveChatCitizen, normalizeColombianPhone } from "@/lib/chat-context";

export const dynamic = "force-dynamic";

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

    const conversations = await prisma.chatConversation.findMany({
      where: { OR: [{ leftCitizenId: citizen.id }, { rightCitizenId: citizen.id }] },
      orderBy: { updatedAt: "desc" },
      include: {
        leftCitizen: { select: { id: true, nombres: true, apellidos: true, whatsappName: true, whatsappPhoto: true, whatsappDescription: true, phoneLine: { select: { phoneNumber: true } } } },
        rightCitizen: { select: { id: true, nombres: true, apellidos: true, whatsappName: true, whatsappPhoto: true, whatsappDescription: true, phoneLine: { select: { phoneNumber: true } } } },
        preferences: { where: { citizenId: citizen.id }, select: { muted: true } },
        messages: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });

    const groups = await prisma.chatGroup.findMany({
      where: { members: { some: { citizenId: citizen.id } } },
      orderBy: { updatedAt: "desc" },
      include: {
        members: {
          include: {
            citizen: { select: { id: true, nombres: true, apellidos: true, whatsappName: true, whatsappPhoto: true } },
          },
        },
        messages: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
    const directChats = conversations.map((conversation) => {
      const peer = conversation.leftCitizenId === citizen.id
        ? conversation.rightCitizen
        : conversation.leftCitizen;
      const message = conversation.messages[0];
      const preference = conversation.preferences[0];
      return {
        id: conversation.id,
        kind: "direct" as const,
        name: peer.whatsappName || `${peer.nombres} ${peer.apellidos}`,
        photo: peer.whatsappPhoto,
        description: peer.whatsappDescription,
        muted: preference?.muted ?? false,
        phoneNumber: peer.phoneLine?.phoneNumber ?? null,
        lastMessage: message
          ? { body: message.body, createdAt: message.createdAt, senderId: message.senderId }
          : null,
        updatedAt: conversation.updatedAt,
      };
    });
    const groupChats = groups.map((group) => {
      const message = group.messages[0];
      return {
        id: group.id,
        kind: "group" as const,
        name: group.name,
        description: group.description,
        photo: group.photo,
        muted: group.members.find((member) => member.citizenId === citizen.id)?.muted ?? false,
        phoneNumber: null,
        members: group.members.map((member) => member.citizen.whatsappName || `${member.citizen.nombres} ${member.citizen.apellidos}`),
        memberDetails: group.members.map((member) => ({
          id: member.citizen.id,
          name: member.citizen.whatsappName || `${member.citizen.nombres} ${member.citizen.apellidos}`,
          photo: member.citizen.whatsappPhoto,
        })),
        lastMessage: message
          ? { body: message.body, createdAt: message.createdAt, senderId: message.senderId }
          : null,
        updatedAt: group.updatedAt,
      };
    });

    return NextResponse.json({
      citizenId: citizen.id,
      phoneNumber: citizen.phoneNumber,
      conversations: [...directChats, ...groupChats].sort(
        (left, right) => right.updatedAt.getTime() - left.updatedAt.getTime(),
      ),
    });
  } catch (error) {
    console.error("No se pudieron cargar las conversaciones:", error);
    return NextResponse.json({ error: "No se pudieron cargar tus conversaciones." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "El número de teléfono no es válido." }, { status: 400 });
  }
  const phone = isObject(body) && typeof body.phoneNumber === "string"
    ? normalizeColombianPhone(body.phoneNumber)
    : null;
  if (!phone) {
    return NextResponse.json({ error: "Ingresa un número colombiano válido de 10 dígitos." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    if (citizen.phoneNumber === phone) {
      return NextResponse.json({ error: "No puedes iniciar una conversación contigo mismo." }, { status: 400 });
    }
    const recipientPhone = await prisma.citizenPhone.findUnique({
      where: { phoneNumber: phone },
      include: { citizen: true },
    });
    if (!recipientPhone) {
      return NextResponse.json({ error: "No encontramos una cuenta registrada con ese número." }, { status: 404 });
    }
    const recipient = recipientPhone.citizen;

    const [leftCitizenId, rightCitizenId] = [citizen.id, recipient.id].sort();
    const conversation = await prisma.chatConversation.upsert({
      where: { leftCitizenId_rightCitizenId: { leftCitizenId, rightCitizenId } },
      create: { leftCitizenId, rightCitizenId },
      update: {},
      include: {
        leftCitizen: { select: { nombres: true, apellidos: true, whatsappName: true, whatsappPhoto: true, whatsappDescription: true, phoneLine: { select: { phoneNumber: true } } } },
        rightCitizen: { select: { nombres: true, apellidos: true, whatsappName: true, whatsappPhoto: true, whatsappDescription: true, phoneLine: { select: { phoneNumber: true } } } },
      },
    });
    const peer = conversation.leftCitizenId === citizen.id
      ? conversation.rightCitizen
      : conversation.leftCitizen;
    return NextResponse.json({
      conversation: {
        id: conversation.id,
        kind: "direct",
        name: peer.whatsappName || `${peer.nombres} ${peer.apellidos}`,
        photo: peer.whatsappPhoto,
        description: peer.whatsappDescription,
        phoneNumber: peer.phoneLine?.phoneNumber ?? null,
        lastMessage: null,
        updatedAt: conversation.updatedAt,
      },
    });
  } catch (error) {
    console.error("No se pudo iniciar la conversación:", error);
    return NextResponse.json({ error: "No se pudo iniciar la conversación." }, { status: 500 });
  }
}
