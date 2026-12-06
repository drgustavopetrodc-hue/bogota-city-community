import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { authOptions } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getServerSession(authOptions);
  const access = await getAccess(session?.user?.discordId);
  return NextResponse.json({ access });
}
