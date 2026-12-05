import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
rnasync function fetchRobloxAvatar(username: string): Promise {
  try {
    const userRes = await fetch("https://users.roblox.com/v1/usernames/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [username], excludeBannedUsers: true }),
    });
    const userData = await userRes.json();
    const userId = userData?.data?.[0]?.id;
    if (!userId) return "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";
    const thumbRes = await fetch(rn      "https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=" + userId + "&size=150x150&format=Png&isCircular=false"
    );
    const thumbData = await thumbRes.json();
    return thumbData?.data?.[0]?.imageUrl || "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";
  } catch {
    return "https://placehold.co/150x150/0f172a/f59e0b?text=ROBLOX";
  }
}
rnexport async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = (session?.user as any)?.discordId;
  if (!discordId) return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  const citizen = await prisma.citizen.findUnique({
    where: { discordId },
    include: { transacciones: { orderBy: { createdAt: "desc" }, take: 25 } },
  });
  return NextResponse.json({ citizen });
}
rnexport async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const discordId = (session?.user as any)?.discordId;
  const discordTag = (session?.user as any)?.discordTag || "Ciudadano";
  if (!discordId) return NextResponse.json({ error: "Debes iniciar sesion con Discord." }, { status: 401 });
  const existente = await prisma.citizen.findUnique({ where: { discordId } });
  if (existente) {
    return NextResponse.json({ error: "Tu cuenta de Discord ya posee una Cedula registrada." }, { status: 409 });
  }
  const body = await req.json();
  const nuip = String(body.nuip || "").trim();
  const nuipOcupado = await prisma.citizen.findUnique({ where: { nuip } });
  if (nuipOcupado) {
    return NextResponse.json({ error: "Ese NUIP ya pertenece a otro ciudadano." }, { status: 409 });
  }
  const avatarUrl = await fetchRobloxAvatar(body.robloxUsername || "");
  const citizen = await prisma.citizen.create({
    data: {
      discordId,
      discordTag,
      robloxUsername: body.robloxUsername || "SinVincular",
      robloxAvatarUrl: avatarUrl,
      nuip,
      nombres: String(body.nombres).toUpperCase().trim(),
      apellidos: String(body.apellidos).toUpperCase().trim(),
      fechaNacimiento: body.fechaNacimiento,
      lugarNacimiento: String(body.lugarNacimiento).toUpperCase().trim(),
      estatura: String(body.estatura).trim(),
      rh: body.rh,
      sexo: body.sexo,
      expedicion: String(body.expedicion).toUpperCase().trim(),
      transacciones: {
        create: { tipo: "ABONO", monto: 4250000, detalle: "Apertura de Cuenta - Bono Ciudadano Inicial" },
      },
    },
    include: { transacciones: true },
  });
  return NextResponse.json({ citizen });
}