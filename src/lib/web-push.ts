import { sendNotification, setVapidDetails } from "web-push";
import { prisma } from "@/lib/prisma";

export type PushNotice = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export function getWebPushConfig() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  return { publicKey, privateKey, subject };
}

function configureWebPush() {
  const config = getWebPushConfig();
  if (!config) return null;
  try {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
    return config;
  } catch (error) {
    console.error("La configuración VAPID no es válida:", error);
    return null;
  }
}

export function getWebPushPublicKey() {
  return configureWebPush()?.publicKey ?? null;
}

export async function sendPushNotifications(citizenIds: string[], notice: PushNotice) {
  const uniqueIds = Array.from(new Set(citizenIds));
  if (!uniqueIds.length) return;

  let subscriptions: Awaited<ReturnType<typeof prisma.pushSubscription.findMany>>;
  try {
    subscriptions = await prisma.pushSubscription.findMany({
      where: { citizenId: { in: uniqueIds } },
    });
  } catch (error) {
    console.error("No se pudieron consultar las suscripciones push:", error);
    return;
  }
  if (!subscriptions.length) return;

  const config = configureWebPush();
  if (!config) {
    console.error("Hay suscripciones push guardadas, pero VAPID no está configurado correctamente.");
    return;
  }

  const payload = JSON.stringify(notice);
  await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        payload,
        { TTL: 60 },
      );
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "statusCode" in error
          ? error.statusCode
          : null;
      if (statusCode === 404 || statusCode === 410) {
        try {
          await prisma.pushSubscription.deleteMany({
            where: { endpoint: subscription.endpoint, citizenId: subscription.citizenId },
          });
        } catch (cleanupError) {
          console.error("No se pudo eliminar una suscripción push vencida:", cleanupError);
        }
        return;
      }
      console.error("No se pudo enviar una notificación push:", error);
    }
  }));
}
