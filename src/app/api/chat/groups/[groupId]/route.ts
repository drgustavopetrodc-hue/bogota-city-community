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

function validPhoto(value: unknown): value is string | null {
  return value === null || (
    typeof value === "string" &&
    value.length <= 1_500_000 &&
    /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

export async function PATCH(request: Request, { params }: { params: { groupId: string } }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (!isObject(body)) return NextResponse.json({ error: "Los datos del grupo no son válidos." }, { status: 400 });
  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const member = await prisma.chatGroupMember.findUnique({
      where: { groupId_citizenId: { groupId: params.groupId, citizenId: citizen.id } },
      select: { id: true },
    });
    if (!member) return NextResponse.json({ error: "No tienes acceso a este grupo." }, { status: 403 });

    if (typeof body.muted === "boolean") {
      await prisma.chatGroupMember.update({
        where: { groupId_citizenId: { groupId: params.groupId, citizenId: citizen.id } },
        data: { muted: body.muted },
      });
      return NextResponse.json({ muted: body.muted });
    }

    if (
      typeof body.description !== "string" ||
      body.description.trim().length > 500 ||
      !validPhoto(body.photo)
    ) {
      return NextResponse.json({ error: "La descripción debe tener hasta 500 caracteres y la foto debe ser PNG, JPEG o WebP." }, { status: 400 });
    }
    const updateData: { description: string; photo: string | null } = {
      description: body.description.trim(),
      photo: body.photo,
    };
    const group = await prisma.chatGroup.update({
      where: { id: params.groupId },
      data: updateData,
      select: { id: true },
    });
    return NextResponse.json({ groupId: group.id });
  } catch (error) {
    console.error("No se pudo actualizar el grupo:", error);
    return NextResponse.json({ error: "No se pudo actualizar el grupo." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: { groupId: string } }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const numbers = isObject(body) && Array.isArray(body.phoneNumbers) ? body.phoneNumbers : null;
  if (!numbers || !numbers.length || numbers.length > 23 || !numbers.every((number) => typeof number === "string")) {
    return NextResponse.json({ error: "Indica hasta 23 números válidos para agregar." }, { status: 400 });
  }
  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const group = await prisma.chatGroup.findFirst({
      where: { id: params.groupId, members: { some: { citizenId: citizen.id } } },
      include: { members: { select: { citizenId: true } } },
    });
    if (!group) return NextResponse.json({ error: "No tienes acceso a este grupo." }, { status: 403 });
    const requestedPhones = Array.from(new Set((numbers as string[])
      .map(normalizeColombianPhone)
      .filter((phone): phone is string => phone !== null)));
    if (!requestedPhones.length) return NextResponse.json({ error: "No se encontraron números colombianos válidos." }, { status: 400 });
    if (requestedPhones.includes(citizen.phoneNumber)) {
      return NextResponse.json({ error: "No puedes agregarte de nuevo al grupo." }, { status: 400 });
    }
    const phoneLines = await prisma.citizenPhone.findMany({
      where: { phoneNumber: { in: requestedPhones } },
      select: { citizenId: true, phoneNumber: true },
    });
    if (phoneLines.length !== requestedPhones.length) {
      return NextResponse.json({ error: "Uno o más números no pertenecen a ciudadanos registrados." }, { status: 404 });
    }
    const currentIds = new Set(group.members.map((item) => item.citizenId));
    const newIds = phoneLines.map((item) => item.citizenId).filter((id) => !currentIds.has(id));
    if (group.members.length + newIds.length > 24) {
      return NextResponse.json({ error: "El grupo admite hasta 24 participantes." }, { status: 400 });
    }
    if (!newIds.length) return NextResponse.json({ added: 0 });
    await prisma.chatGroupMember.createMany({
      data: newIds.map((citizenId) => ({ groupId: group.id, citizenId })),
    });
    await prisma.chatGroup.update({ where: { id: group.id }, data: { updatedAt: new Date() } });
    await sendPushNotifications(newIds, {
      title: `Te agregaron a ${group.name}`,
      body: "Abre WhatsApp para ver el grupo.",
      url: "/",
    });
    return NextResponse.json({ added: newIds.length });
  } catch (error) {
    console.error("No se pudieron agregar miembros al grupo:", error);
    return NextResponse.json({ error: "No se pudieron agregar miembros al grupo." }, { status: 500 });
  }
}
