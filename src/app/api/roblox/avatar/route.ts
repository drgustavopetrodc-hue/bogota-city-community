type RobloxUserResponse = {
  data?: Array<{ id?: number }>;
};

type RobloxThumbnailResponse = {
  data?: Array<{ imageUrl?: string; state?: string }>;
};

export async function GET(request: Request) {
  const username = new URL(request.url).searchParams.get("username")?.trim() ?? "";
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    return new Response("Usuario de Roblox invalido.", { status: 400 });
  }

  try {
    const userResponse = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!userResponse.ok) {
      throw new Error(`Roblox user lookup returned ${userResponse.status}`);
    }

    const userData = (await userResponse.json()) as RobloxUserResponse;
    const userId = userData.data?.[0]?.id;
    if (!userId) return new Response("No se encontro el usuario de Roblox.", { status: 404 });

    const thumbnailResponse = await fetch(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`,
      { cache: "no-store", signal: AbortSignal.timeout(8000) },
    );
    if (!thumbnailResponse.ok) {
      throw new Error(`Roblox thumbnail lookup returned ${thumbnailResponse.status}`);
    }

    const thumbnailData = (await thumbnailResponse.json()) as RobloxThumbnailResponse;
    const imageUrl = thumbnailData.data?.[0]?.imageUrl;
    if (!imageUrl) return new Response("Roblox aun no tiene la miniatura.", { status: 404 });

    const imageAddress = new URL(imageUrl);
    if (
      imageAddress.protocol !== "https:" ||
      (imageAddress.hostname !== "rbxcdn.com" &&
        !imageAddress.hostname.endsWith(".rbxcdn.com"))
    ) {
      throw new Error("Roblox returned an unexpected thumbnail host");
    }

    const imageResponse = await fetch(imageAddress, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!imageResponse.ok) {
      throw new Error(`Roblox image download returned ${imageResponse.status}`);
    }

    const contentType = imageResponse.headers.get("content-type") ?? "image/png";
    if (!contentType.startsWith("image/")) {
      throw new Error("Roblox thumbnail response was not an image");
    }

    return new Response(await imageResponse.arrayBuffer(), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    console.error("No se pudo cargar el avatar de Roblox:", error);
    return new Response("No se pudo cargar el avatar de Roblox.", { status: 502 });
  }
}
