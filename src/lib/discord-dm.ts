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
