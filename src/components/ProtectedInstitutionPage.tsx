import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import InstitutionWorkspace from "@/components/InstitutionWorkspace";
import { getAccess, type PanelId } from "@/lib/access";
import { authOptions } from "@/lib/auth";

export default async function ProtectedInstitutionPage({ panel }: { panel: PanelId }) {
  const session = await getServerSession(authOptions);
  const discordId = session?.user?.discordId;
  if (!discordId) redirect("/");

  const access = await getAccess(discordId);
  if (!access[panel]) redirect("/");

  return <InstitutionWorkspace panel={panel} access={access} />;
}
