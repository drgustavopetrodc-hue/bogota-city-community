import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen, normalizeColombianPhone } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";
import { sendPushNotifications } from "@/lib/web-push";

export const dynamic = "force-dynamic";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const name = isObject(body) && typeof body.name === "string" ? body.name.trim() : "";
  const rawNumbers = isObject(body) && Array.isArray(body.phoneNumbers) ? body.phoneNumbers : null;
  if (!name || name.length > 50 || !rawNumbers || rawNumbers.length < 2 || rawNumbers.length > 23) {
    return NextResponse.json(
      { error: "Indica un nombre de hasta 50 caracteres y al menos dos números para el grupo." },
      { status: 400 },
    );
  }
  if (!rawNumbers.every((number): number is string => typeof number === "string")) {
    return NextResponse.json({ error: "Uno o más números no son válidos." }, { status: 400 });
  }

  const phoneNumbers = Array.from(new Set(
    rawNumbers.map(normalizeColombianPhone).filter((number): number is string => number !== null),
  ));
  if (phoneNumbers.length < 2) {
    return NextResponse.json({ error: "Ingresa al menos dos números colombianos distintos." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    if (phoneNumbers.includes(citizen.phoneNumber)) {
      return NextResponse.json({ error: "No incluyas tu propio número; ya serás parte del grupo." }, { status: 400 });
    }

    const phoneLines = await prisma.citizenPhone.findMany({
      where: { phoneNumber: { in: phoneNumbers } },
      select: { phoneNumber: true, citizenId: true },
    });
    if (phoneLines.length !== phoneNumbers.length) {
      return NextResponse.json({ error: "Uno o más números no pertenecen a ciudadanos registrados." }, { status: 404 });
    }

    const participantIds = [citizen.id, ...phoneLines.map((line) => line.citizenId)];
    const group = await prisma.chatGroup.create({
      data: {
        name,
        creatorId: citizen.id,
        members: { create: participantIds.map((citizenId) => ({ citizenId })) },
      },
      include: {
        members: {
          include: { citizen: { select: { id: true, nombres: true, apellidos: true } } },
        },
      },
    });

    await sendPushNotifications(
      participantIds.filter((participantId) => participantId !== citizen.id),
      { title: `Te agregaron a ${group.name}`, body: "Abre WhatsApp para ver el nuevo grupo.", url: "/" },
    );

    return NextResponse.json({
      conversation: {
        id: group.id,
        kind: "group",
        name: group.name,
        phoneNumber: null,
        members: group.members.map((member) => `${member.citizen.nombres} ${member.citizen.apellidos}`),
        lastMessage: null,
        updatedAt: group.updatedAt,
      },
    }, { status: 201 });
  } catch (error) {
    console.error("No se pudo crear el grupo:", error);
    return NextResponse.json({ error: "No se pudo crear el grupo." }, { status: 500 });
  }
}
