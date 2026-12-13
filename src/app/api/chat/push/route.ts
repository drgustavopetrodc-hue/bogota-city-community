import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { getActiveChatCitizen } from "@/lib/chat-context";
import { prisma } from "@/lib/prisma";
import { getWebPushPublicKey } from "@/lib/web-push";

export const dynamic = "force-dynamic";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function validEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const trustedHosts = [
      "fcm.googleapis.com",
      "push.services.mozilla.com",
      "updates.push.services.mozilla.com",
      "web.push.apple.com",
      "notify.windows.com",
    ];
    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      (!url.port || url.port === "443") &&
      trustedHosts.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  return NextResponse.json({ publicKey: getWebPushPublicKey() });
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });

  const body: unknown = await request.json().catch(() => null);
  const subscription = isObject(body) && isObject(body.subscription) ? body.subscription : null;
  const keys = subscription && isObject(subscription.keys) ? subscription.keys : null;
  if (
    !subscription ||
    !keys ||
    !validEndpoint(subscription.endpoint) ||
    typeof keys.p256dh !== "string" ||
    !/^[A-Za-z0-9_-]{20,200}$/.test(keys.p256dh) ||
    typeof keys.auth !== "string" ||
    !/^[A-Za-z0-9_-]{16,100}$/.test(keys.auth)
  ) {
    return NextResponse.json({ error: "La suscripción de notificaciones no es válida." }, { status: 400 });
  }
  if (!getWebPushPublicKey()) {
    return NextResponse.json({ error: "Las notificaciones no están configuradas en el servidor." }, { status: 503 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    await prisma.pushSubscription.upsert({
      where: { endpoint: subscription.endpoint },
      create: {
        citizenId: citizen.id,
        endpoint: subscription.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
      update: {
        citizenId: citizen.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
    });
    return NextResponse.json({ subscribed: true });
  } catch (error) {
    console.error("No se pudo guardar la suscripción push:", error);
    return NextResponse.json({ error: "No se pudo activar las notificaciones." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) return NextResponse.json({ error: "Inicia sesión con Discord." }, { status: 401 });
  const body: unknown = await request.json().catch(() => null);
  const endpoint = isObject(body) ? body.endpoint : null;
  if (!validEndpoint(endpoint)) {
    return NextResponse.json({ error: "La suscripción de notificaciones no es válida." }, { status: 400 });
  }

  try {
    const citizen = await getActiveChatCitizen(discordId);
    if (!citizen) return NextResponse.json({ error: "Registra una cédula para usar WhatsApp." }, { status: 409 });
    await prisma.pushSubscription.deleteMany({ where: { endpoint, citizenId: citizen.id } });
    return NextResponse.json({ subscribed: false });
  } catch (error) {
    console.error("No se pudo desactivar la suscripción push:", error);
    return NextResponse.json({ error: "No se pudo desactivar las notificaciones." }, { status: 500 });
  }
}
