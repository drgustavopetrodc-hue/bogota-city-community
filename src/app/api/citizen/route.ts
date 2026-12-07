import { Prisma } from "@/generated/prisma/client";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSharedGuildId, syncSharedCitizen } from "@/lib/shared-citizen";
import { hasActiveSanction } from "@/lib/access";
import { listSanctions } from "@/lib/sanctions";

const placeholderAvatar =
  "https://placehold.co/150x150/0f172a/f59e0b?text=SIN+FOTO";
const bloodTypes = ["O+", "O-", "A+", "A-", "B+", "B-", "AB+", "AB-"];

type CitizenInput = {
  nuip: string;
  robloxUsername: string;
  nombres: string;
  apellidos: string;
  fechaNacimiento: string;
  lugarNacimiento: string;
  estatura: string;
  rh: string;
  sexo: string;
  expedicion: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readInput(value: unknown): CitizenInput | null {
  if (!isRecord(value)) return null;

  const fields = [
    "nuip",
    "robloxUsername",
    "nombres",
    "apellidos",
    "fechaNacimiento",
    "lugarNacimiento",
    "estatura",
    "rh",
    "sexo",
    "expedicion",
  ] as const;

  if (fields.some((field) => typeof value[field] !== "string")) return null;

  return Object.fromEntries(
    fields.map((field) => [field, (value[field] as string).trim()]),
  ) as CitizenInput;
}

function validateInput(input: CitizenInput): string | null {
  const nuipDigits = input.nuip.replace(/[.\s-]/g, "");
  if (!/^\d{6,12}$/.test(nuipDigits)) {
    return "El NUIP debe contener entre 6 y 12 digitos.";
  }
  if (!/^[\d.\s-]+$/.test(input.nuip)) return "El NUIP tiene un formato invalido.";
  if (input.robloxUsername.length < 3 || input.robloxUsername.length > 20) {
    return "Ingresa un usuario de Roblox valido.";
  }
  if (!input.nombres || input.nombres.length > 80) return "Ingresa nombres validos.";
  if (!input.apellidos || input.apellidos.length > 80) {
    return "Ingresa apellidos validos.";
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.fechaNacimiento) ||
      Number.isNaN(Date.parse(`${input.fechaNacimiento}T00:00:00`))) {
    return "Ingresa una fecha de nacimiento valida.";
  }
  if (!input.lugarNacimiento || input.lugarNacimiento.length > 100) {
    return "Ingresa un lugar de nacimiento valido.";
  }
  const height = Number(input.estatura.replace(",", "."));
  if (!Number.isFinite(height) || height < 0.5 || height > 2.5) {
    return "La estatura debe estar entre 0,5 y 2,5 metros.";
  }
  if (!bloodTypes.includes(input.rh)) return "Selecciona un grupo sanguineo valido.";
  if (!["M", "F"].includes(input.sexo)) return "Selecciona un sexo valido.";
  if (!input.expedicion || input.expedicion.length > 100) {
    return "Ingresa un lugar y fecha de expedicion validos.";
  }
  return null;
}

type RobloxAvatar = { userId: string | null; url: string };

async function fetchRobloxAvatar(username: string): Promise<RobloxAvatar> {
  try {
    const userResponse = await fetch(
      "https://users.roblox.com/v1/usernames/users",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          usernames: [username],
          excludeBannedUsers: true,
        }),
        cache: "no-store",
      },
    );
    if (!userResponse.ok) throw new Error(`Roblox user lookup returned ${userResponse.status}`);

    const userData = (await userResponse.json()) as {
      data?: Array<{ id?: number }>;
    };
    const userId = userData.data?.[0]?.id;
    if (!userId) return { userId: null, url: placeholderAvatar };

    const thumbnailResponse = await fetch(
      `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${userId}&size=150x150&format=Png&isCircular=false`,
      { cache: "no-store" },
    );
    if (!thumbnailResponse.ok) {
      throw new Error(`Roblox avatar lookup returned ${thumbnailResponse.status}`);
    }

    const thumbnailData = (await thumbnailResponse.json()) as {
      data?: Array<{ imageUrl?: string }>;
    };
    return {
      userId: String(userId),
      url: thumbnailData.data?.[0]?.imageUrl ?? placeholderAvatar,
    };
  } catch (error) {
    console.warn("No se pudo obtener el avatar de Roblox:", error);
    return { userId: null, url: placeholderAvatar };
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json({ error: "No autenticado." }, { status: 401 });
  }

  const guildId = await getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular los datos del bot." },
      { status: 503 },
    );
  }

  try {
    let citizen = await prisma.$transaction((tx) =>
      syncSharedCitizen(tx, guildId, discordId),
    );
    if (citizen?.robloxAvatarUrl === placeholderAvatar) {
      const avatar = await fetchRobloxAvatar(citizen.robloxUsername);
      if (avatar.userId && avatar.url !== placeholderAvatar) {
        await prisma.$transaction([
          prisma.citizen.update({
            where: { id: citizen.id },
            data: { robloxAvatarUrl: avatar.url },
          }),
          prisma.$executeRaw(Prisma.sql`UPDATE cedulas
            SET roblox_id = ${avatar.userId}
            WHERE guild = ${guildId} AND user = ${discordId}
              AND (roblox_id IS NULL OR roblox_id = '')`),
        ]);
        citizen = { ...citizen, robloxAvatarUrl: avatar.url };
      }
    }
    const sanciones = await listSanctions(guildId, discordId);
    return NextResponse.json({ citizen, sanciones });
  } catch (error) {
    console.error("No se pudo consultar el ciudadano:", error);
    return NextResponse.json(
      { error: "No se pudo consultar el registro ciudadano." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) {
    return NextResponse.json(
      { error: "Debes iniciar sesion con Discord." },
      { status: 401 },
    );
  }
  if (await hasActiveSanction(discordId)) {
    return NextResponse.json(
      { error: "Tu acceso al portal está suspendido por una sanción vigente." },
      { status: 403 },
    );
  }

  let input: CitizenInput | null;
  try {
    input = readInput(await request.json());
  } catch {
    return NextResponse.json({ error: "El formulario no es valido." }, { status: 400 });
  }
  if (!input) {
    return NextResponse.json({ error: "Completa todos los campos." }, { status: 400 });
  }

  const validationError = validateInput(input);
  if (validationError) {
    return NextResponse.json({ error: validationError }, { status: 400 });
  }

  const nuip = input.nuip.replace(/[.\s-]/g, "");
  const avatar = await fetchRobloxAvatar(input.robloxUsername);
  const guildId = await getSharedGuildId();
  if (!guildId) {
    return NextResponse.json(
      { error: "Configura DISCORD_GUILD_ID para vincular los datos del bot." },
      { status: 503 },
    );
  }

  try {
    const alreadyLinked = await prisma.$transaction((tx) =>
      syncSharedCitizen(tx, guildId, discordId),
    );
    if (alreadyLinked) {
      return NextResponse.json(
        { error: "Ya tienes una cedula vinculada al bot. Recarga tus datos." },
        { status: 409 },
      );
    }

    const citizen = await prisma.$transaction(async (tx) => {
      const accounts = await tx.$queryRaw<Array<{ cash: number; bank: number }>>(
        Prisma.sql`SELECT cash, bank FROM eco
          WHERE guild = ${guildId} AND user = ${discordId} LIMIT 1`,
      );
      const account = accounts[0] ?? null;
      const cash = account?.cash ?? 850_000;
      const bank = account?.bank ?? 4_250_000;
      const nombres = input.nombres.toLocaleUpperCase("es-CO");
      const apellidos = input.apellidos.toLocaleUpperCase("es-CO");
      const citizen = await tx.citizen.create({
        data: {
          discordId,
          discordTag: session.user.discordTag ?? session.user.name ?? "Ciudadano",
          robloxUsername: input.robloxUsername,
          robloxAvatarUrl: avatar.url,
          nuip,
          nombres,
          apellidos,
          fechaNacimiento: input.fechaNacimiento,
          lugarNacimiento: input.lugarNacimiento.toLocaleUpperCase("es-CO"),
          estatura: input.estatura.replace(",", "."),
          rh: input.rh,
          sexo: input.sexo,
          expedicion: input.expedicion.toLocaleUpperCase("es-CO"),
          efectivo: cash,
          banco: bank,
          transacciones: account
            ? undefined
            : {
                create: {
                  tipo: "ABONO",
                  monto: 4_250_000,
                  detalle: "Apertura de cuenta - bono ciudadano inicial",
                },
              },
        },
        include: { transacciones: true },
      });

      if (!account) {
        await tx.$executeRaw(Prisma.sql`INSERT INTO eco (guild, user, cash, bank)
          VALUES (${guildId}, ${discordId}, ${cash}, ${bank})`);
      }
      const now = Date.now();
      await tx.$executeRaw(Prisma.sql`INSERT INTO cedulas
        (guild, user, nombres, apellidos, nacimiento, lugar_nac, roblox_user, roblox_id,
         sexo, rh, estatura, nuip, expedida, expira, ciudad_exp)
        VALUES (${guildId}, ${discordId}, ${nombres}, ${apellidos}, ${input.fechaNacimiento},
         ${input.lugarNacimiento.toLocaleUpperCase("es-CO")}, ${input.robloxUsername},
         ${avatar.userId}, ${input.sexo}, ${input.rh}, ${input.estatura.replace(",", ".")},
         ${nuip.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}, ${BigInt(now)},
         ${BigInt(now + 10 * 365 * 24 * 60 * 60 * 1000)},
         ${input.expedicion.toLocaleUpperCase("es-CO")})`);
      return citizen;
    });
    return NextResponse.json({ citizen }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { error: "El NUIP o la cuenta de Discord ya esta registrado." },
        { status: 409 },
      );
    }
    console.error("No se pudo registrar el ciudadano:", error);
    return NextResponse.json(
      { error: "No se pudo completar el registro. Intenta de nuevo." },
      { status: 500 },
    );
  }
}