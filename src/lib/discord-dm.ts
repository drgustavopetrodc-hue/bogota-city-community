const DISCORD_API = "https://discord.com/api/v10";

export type DirectMessageResult =
  | { sent: true }
  | { sent: false; reason: string };

export async function sendDiscordDm(
  token: string,
  userId: string,
  content: string,
): Promise<DirectMessageResult> {
  try {
    const channelResponse = await fetch(`${DISCORD_API}/users/@me/channels`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ recipient_id: userId }),
      cache: "no-store",
    });
    if (!channelResponse.ok) {
      console.error(`Discord DM channel creation failed with HTTP ${channelResponse.status}.`);
      return {
        sent: false,
        reason: channelResponse.status === 403
          ? "El usuario no permite mensajes directos del servidor."
          : `Discord no permitió abrir el mensaje directo (HTTP ${channelResponse.status}).`,
      };
    }

    const channel = await channelResponse.json() as { id?: string };
    if (!channel.id) {
      console.error("Discord returned a DM channel response without an ID.");
      return { sent: false, reason: "Discord no devolvió un canal de mensaje directo válido." };
    }

    const messageResponse = await fetch(`${DISCORD_API}/channels/${channel.id}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bot ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        content,
        allowed_mentions: { parse: [] },
      }),
      cache: "no-store",
    });
    if (!messageResponse.ok) {
      console.error(`Discord DM send failed with HTTP ${messageResponse.status}.`);
      return {
        sent: false,
        reason: `Discord no pudo entregar el mensaje directo (HTTP ${messageResponse.status}).`,
      };
    }

    return { sent: true };
  } catch (error) {
    console.error("No se pudo enviar el mensaje directo de Discord:", error);
    return {
      sent: false,
      reason: "No se pudo conectar con Discord para enviar el mensaje directo.",
    };
  }
}

export async function sendDiscordDms(userIds: string[], content: string): Promise<void> {
  const uniqueIds = Array.from(new Set(userIds));
  if (!uniqueIds.length) return;

  const token = process.env.TOKEN || process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    console.error("No se pudieron enviar notificaciones por Discord: configura TOKEN o DISCORD_BOT_TOKEN.");
    return;
  }

  let failedCount = 0;
  for (let index = 0; index < uniqueIds.length; index += 5) {
    const results = await Promise.all(
      uniqueIds.slice(index, index + 5).map((userId) => sendDiscordDm(token, userId, content)),
    );
    failedCount += results.filter((result) => !result.sent).length;
  }
  if (failedCount) {
    console.error(`Discord no pudo entregar ${failedCount} notificación(es) por mensaje directo.`);
  }
}
