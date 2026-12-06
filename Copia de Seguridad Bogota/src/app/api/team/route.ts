import { NextResponse } from "next/server";

// Siempre se ejecuta en el servidor; la respuesta de Discord se cachea 1 hora.
export const dynamic = "force-dynamic";

const TEAM_IDS = [
  "1335396733152264264", // Director Kim
  "1405986938414174338", // Sebas
  "1424151377717891232", // Juan
  "1539408305930240061", // Kevin
  "908543532573282336", // Monti
];

function defaultAvatar(id: string) {
  const index = Number((BigInt(id) >> BigInt(22)) % BigInt(6));
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

async function fetchAvatar(id: string, token: string | undefined) {
  if (!token) return defaultAvatar(id);
  try {
    const response = await fetch(`https://discord.com/api/v10/users/${id}`, {
      headers: { Authorization: `Bot ${token}` },
      next: { revalidate: 3600 },
    });
    if (!response.ok) return defaultAvatar(id);
    const user = (await response.json()) as { avatar?: string | null };
    if (!user.avatar) return defaultAvatar(id);
    const ext = user.avatar.startsWith("a_") ? "gif" : "png";
    return `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.${ext}?size=128`;
  } catch {
    return defaultAvatar(id);
  }
}

export async function GET() {
  const token = process.env.DISCORD_BOT_TOKEN;
  const entries = await Promise.all(
    TEAM_IDS.map(async (id) => [id, await fetchAvatar(id, token)] as const),
  );
  return NextResponse.json({ avatars: Object.fromEntries(entries) });
}
