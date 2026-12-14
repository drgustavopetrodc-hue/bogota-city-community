import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";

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

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  try {
    const active = await getActiveChatCitizen(discordId);
    if (!active) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const citizen = await prisma.citizen.findUnique({
      where: { id: active.id },
      select: { nombres: true, apellidos: true, robloxAvatarUrl: true, whatsappName: true, whatsappDescription: true, whatsappPhoto: true },
    });
    if (!citizen) return NextResponse.json({ error: "No se encontró el perfil." }, { status: 404 });
    return NextResponse.json({
      profile: {
        name: citizen.whatsappName || `${citizen.nombres} ${citizen.apellidos}`,
        description: citizen.whatsappDescription,
        photo: citizen.whatsappPhoto || citizen.robloxAvatarUrl,
        customPhoto: citizen.whatsappPhoto,
      },
    });
  } catch (error) {
    console.error("No se pudo cargar el perfil de WhatsApp:", error);
    return NextResponse.json({ error: "No se pudo cargar el perfil de WhatsApp." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  if (
    !isObject(body) ||
    typeof body.name !== "string" ||
    typeof body.description !== "string" ||
    !validPhoto(body.photo)
  ) {
    return NextResponse.json({ error: "Los datos del perfil no son válidos." }, { status: 400 });
  }
  const name = body.name.trim();
  const description = body.description.trim();
  if (!name || name.length > 40 || description.length > 120) {
    return NextResponse.json({ error: "El nombre debe tener 1–40 caracteres y la descripción hasta 120." }, { status: 400 });
  }
  try {
    const active = await getActiveChatCitizen(discordId);
    if (!active) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    const citizen = await prisma.citizen.update({
      where: { id: active.id },
      data: { whatsappName: name, whatsappDescription: description, whatsappPhoto: body.photo },
      select: { whatsappName: true, whatsappDescription: true, whatsappPhoto: true },
    });
    return NextResponse.json({ profile: { name: citizen.whatsappName, description: citizen.whatsappDescription, photo: citizen.whatsappPhoto } });
  } catch (error) {
    console.error("No se pudo actualizar el perfil de WhatsApp:", error);
    return NextResponse.json({ error: "No se pudo actualizar el perfil de WhatsApp." }, { status: 500 });
  }
}
