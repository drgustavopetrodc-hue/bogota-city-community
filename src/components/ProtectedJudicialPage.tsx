import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import JudicialWorkspace from "@/components/judicial/JudicialWorkspace";
import { getAccess } from "@/lib/access";
import { authOptions } from "@/lib/auth";

export default async function ProtectedJudicialPage() {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) redirect("/");

  const access = await getAccess(discordId);
  if (!access.fiscalia && !access.judicatura) redirect("/");

  return <JudicialWorkspace access={access} />;
}
