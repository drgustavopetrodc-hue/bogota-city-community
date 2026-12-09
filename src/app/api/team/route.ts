import { NextResponse } from "next/server";

// Siempre se ejecuta en el servidor; la respuesta de Discord se cachea 1 hora.
export const dynamic = "force-dynamic";

const TEAM_IDS = [
  "1335396733152264264", // Director Kim
  "1405986938414174338", // Sebas
  "1424151377717891232", // Juan
  "1539408305930240061", // Kevin
  "908543532573282336", // Monti
  "1252390180812488755", // Namd
  "1445611358686023740",  // Andresitoww
];

function defaultAvatar(id: string) {
  const index = Number((BigInt(id) >> BigInt(22)) % BigInt(6));
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

function fallbackAvatar() {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#24324a"/><circle cx="64" cy="45" r="24" fill="#f3cf5b"/><path d="M17 128c3-35 20-53 47-53s44 18 47 53" fill="#f3cf5b"/></svg>';
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
}

async function fetchAvatar(id: string, token: string | undefined) {
  let avatarUrl = defaultAvatar(id);
  if (token) {
    try {
      const response = await fetch(`https://discord.com/api/v10/users/${id}`, {
        headers: { Authorization: `Bot ${token}` },
        next: { revalidate: 3600 },
      });
      if (response.ok) {
        const user = (await response.json()) as { avatar?: string | null };
        if (user.avatar) {
          const ext = user.avatar.startsWith("a_") ? "gif" : "png";
          avatarUrl = `https://cdn.discordapp.com/avatars/${id}/${user.avatar}.${ext}?size=128`;
        }
      } else {
        console.error(`Discord avatar lookup for ${id} failed with HTTP ${response.status}.`);
      }
    } catch (error) {
      console.warn(`No se pudo consultar el avatar de Discord (${id}):`, error);
    }
  }

  try {
    const response = await fetch(avatarUrl, { next: { revalidate: 3600 } });
    const contentType = response.headers.get("content-type") ?? "";
    if (response.ok && contentType.startsWith("image/")) {
      const image = Buffer.from(await response.arrayBuffer()).toString("base64");
      return `data:${contentType};base64,${image}`;
    }
  } catch (error) {
    console.warn(`No se pudo descargar el avatar de Discord (${id}):`, error);
  }

  return fallbackAvatar();
}

export async function GET() {
  const token = process.env.TOKEN || process.env.DISCORD_BOT_TOKEN;
  if (!token) {
    console.error("Team avatars are using Discord defaults: configure DISCORD_BOT_TOKEN or TOKEN.");
  }
  const entries = await Promise.all(
    TEAM_IDS.map(async (id) => [id, await fetchAvatar(id, token)] as const),
  );
  return NextResponse.json({ avatars: Object.fromEntries(entries) });
}
