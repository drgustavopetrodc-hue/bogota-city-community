import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";

function denyApi(reason: string, status: number) {
  return NextResponse.json(
    { error: reason },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function middleware(request: NextRequest) {
  if (!request.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const jwtSecret = process.env.NEXTAUTH_SECRET;
  if (!jwtSecret) {
    return denyApi("El portal no está configurado para validar el acceso.", 503);
  }

  let token: Awaited<ReturnType<typeof getToken>>;
  try {
    token = await getToken({ req: request, secret: jwtSecret });
  } catch (error) {
    console.error("No se pudo validar la sesión para el portal:", error);
    return denyApi("No se pudo validar la sesión.", 503);
  }

  const discordId = typeof token?.discordId === "string" ? token.discordId : "";
  if (!discordId) {
    return denyApi("Inicia sesión con Discord para continuar.", 401);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|acceso-denegado).*)"],
};
